import { test, expect, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { closeSettings, openSettings as openSettingsDialog } from "./helpers/settings";
import { backTabKey } from "./helpers/tab";

// MY69 (T458): tall Settings rows follow the multi-line rule, label and reach mark sit on the first
// control line, Shift+Tab reaches Reset, and the New projects row wraps at 800 px.

async function openSettings(page: Page, title: string) {
  await create(page, title);
  await openSettingsDialog(page);
}
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true }).click();

test("Shift+Tab from the next row reaches a row's Reset", async ({ page }) => {
  await openSettings(page, "Reverse tab");
  await tab(page, "Appearance");
  await page.getByLabel("Reveal sidebar on hover").uncheck(); // the row now differs from its default: Reset is enabled
  await page.mouse.move(0, 0); // the pointer is not over the row any more: only the keyboard can reach Reset
  await page.getByLabel("Floating sidebar and research").focus();
  await page.keyboard.press(backTabKey(page));
  const reset = page.locator('[data-setting="sidebar.hover"] button.settings-reset');
  await expect(reset).toBeFocused();
  await expect(reset).toBeVisible();
});

test("in tall rows the label and the first control line share a top edge; a tick list stands under its name", async ({ page }) => {
  await openSettings(page, "Top aligned");
  await tab(page, "Writing");
  const rules = page.locator('[data-setting="prose.rules"]');
  const [name, reset, first] = await Promise.all([rules.locator(".settings-label"), rules.locator(".settings-reset"), rules.getByRole("listitem").first()].map(async (el) => (await el.boundingBox())!));
  expect(Math.abs(reset.y + reset.height / 2 - name.y - name.height / 2), "Reset stays on the name's line").toBeLessThanOrEqual(1);
  expect(first.y, "the list stands under the name").toBeGreaterThanOrEqual(name.y + name.height - 1);
  await tab(page, "Storage");
  const tops = await page.locator('[data-setting="backup.folder"]').evaluate((row) => {
    const top = (el: Element | null) => el?.getBoundingClientRect().top ?? NaN;
    const control = [...row.children].find((c) => !c.classList.contains("settings-label") && !c.classList.contains("row-trail"))!;
    return { row: row.getBoundingClientRect().height, label: top(row.querySelector(":scope > .settings-label")), line: top(control.firstElementChild ?? control) };
  });
  expect(tops.row, "backup.folder is a tall row").toBeGreaterThan(40);
  expect(Math.abs(tops.label - tops.line), "backup.folder: label vs first control line").toBeLessThanOrEqual(1);
});

test("at 800 px the New projects button wraps its words inside the column", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openSettings(page, "Narrow row");
  await tab(page, "General");
  const button = page.getByRole("button", { name: /Use this project/ });
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  const panel = (await page.getByRole("tabpanel").boundingBox())!;
  expect(box.width, "not squeezed into a narrow column").toBeGreaterThanOrEqual(150);
  // Its text sits on at most two lines: count the distinct line tops of the text.
  const lines = await button.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(lines, "the text is at most two lines").toBeLessThanOrEqual(2);
  expect(box.x + box.width, "inside the panel, not cut off").toBeLessThanOrEqual(panel.x + panel.width + 1);
  expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "text fits its button").toBe(true);
});

test("at 800 px the Backups buttons stay one line high", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openSettings(page, "Narrow backups");
  await tab(page, "Storage");
  // "Choose..." is the quiet text button, lower than a boxed one, so the yardstick is the control height.
  const oneLine = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--control-height")));
  for (const name of ["Back up now", "Show in Finder"]) {
    const box = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
    expect(box.height, `${name} is one line high`).toBeLessThanOrEqual(oneLine + 1);
  }
});

test("at 800 px each Rules label is one line high", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openSettings(page, "Narrow rules");
  await tab(page, "Writing");
  const labels = page.locator('[data-setting="prose.rules"] label');
  const count = await labels.count();
  expect(count, "every Rules checkbox is there").toBe(7);
  for (let i = 0; i < count; i++) {
    const box = (await labels.nth(i).boundingBox())!;
    // The label fills its 32 px tick row; a second line of words would make it taller.
    expect(box.height, `Rules label ${i + 1} is one line high`).toBeLessThanOrEqual(33);
  }
});

// Every visible Settings row on the open tab: its height, the left and top edges of its label, its control and its
// trail (the reach mark's 32 px line), whether its control is a stack or list, and whether it runs outside its box.
// "Stack or list" is the same deliberate-structure test as tests/layout-invariants.spec.ts T6 (kept in step with it):
// a column flex box, a one-column grid, a list element or role="list".
function measureRows(page: Page) {
  return page.locator(".project-settings .settings-field").evaluateAll((els) => {
    const panel = document.querySelector(".settings-page .tabs-panel")!.getBoundingClientRect();
    return els.filter((e) => e.getClientRects().length).map((e) => {
      const r = e.getBoundingClientRect();
      const labelEl = e.querySelector(":scope > .settings-label");
      const controlEl = e.querySelector(":scope > :not(.settings-label)");
      const trailEl = e.querySelector(":scope > .row-trail");
      const box = (el: Element | null) => el?.getBoundingClientRect() ?? null;
      const [label, control, trail] = [box(labelEl), box(controlEl), box(trailEl)];
      // A run of buttons that wraps inside its column (Updates) has its name on the run's first line.
      const firstLine = controlEl?.matches(".cluster:not(.row-trail)") ? box(controlEl.firstElementChild) : control;
      const cs = controlEl ? getComputedStyle(controlEl) : null;
      const column = !!cs && cs.display.includes("flex") && cs.flexDirection === "column";
      const oneColumnGrid = !!cs && cs.display.includes("grid") && cs.gridTemplateColumns.trim().split(/\s+/).length === 1;
      const isList = !!controlEl && (controlEl.tagName === "UL" || controlEl.tagName === "OL" || controlEl.getAttribute("role") === "list");
      const hasMark = !!trailEl?.querySelector(".settings-reach");
      return {
        name: labelEl?.textContent ?? `(no label) ${e.textContent?.slice(0, 20)}`,
        stackOrList: column || oneColumnGrid || isList,
        // A row of buttons in the controls column (ST-4: Shortcuts' Save/Load and Reset all) has an empty label cell.
        labelEmpty: !!labelEl && !labelEl.textContent?.trim(),
        h: Math.round(r.height * 10) / 10,
        labelX: label?.left ?? NaN, controlX: control?.left ?? NaN, markX: hasMark ? trail!.left : null,
        // The label's own text box (not its wrapper, which may be stretched to a control height) and the control's
        // vertical centres, relative to the row's top.
        labelTextMid: (() => {
          if (!labelEl) return NaN;
          const range = document.createRange();
          range.selectNodeContents(labelEl);
          const t = range.getBoundingClientRect();
          return t.top + t.height / 2 - r.top;
        })(),
        controlMid: firstLine ? firstLine.top + firstLine.height / 2 - r.top : NaN,
        markMid: hasMark ? (() => {
          const range = document.createRange();
          range.selectNodeContents(trailEl!.querySelector(".settings-reach")!);
          const t = range.getBoundingClientRect();
          return t.top + t.height / 2 - r.top;
        })() : null,
        overflow: e.scrollWidth - e.clientWidth,
        // The control's own contents (and a dropdown button's text) must not spill past the control's box.
        controlSpill: Math.max(0, ...[controlEl, controlEl?.querySelector(".dropdown-button")].filter((x): x is Element => !!x).map((x) => x.scrollWidth - x.clientWidth)),
        controlIntoMark: control && trail && hasMark ? control.right - trail.left : null,
        controlRight: control ? control.right - r.right : NaN,
        trailRight: trail ? trail.right - r.right : null,
        rowRight: r.right - panel.right,
      };
    });
  });
}
async function settingsTabs(page: Page) {
  return (await page.getByRole("tablist", { name: "Settings tabs" }).getByRole("tab").allTextContents()).map((t) => t.trim());
}

test("at 800 px every row with a single-line control is one line, inside the panel, on every tab", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openSettings(page, "Narrow one line");
  const tabs = await settingsTabs(page);
  expect(tabs.length, "the per-project tabs show too").toBeGreaterThanOrEqual(6);
  const bad: string[] = [];
  let checked = 0;
  for (const name of tabs) {
    await tab(page, name);
    for (const row of await measureRows(page)) {
      if (row.stackOrList) continue;
      checked++;
      // One line: the label's text, the control and the mark's text share a vertical centre (a bare label is
      // shorter than its control, so top edges are not the test).
      const mids = [...(row.labelEmpty ? [] : [row.labelTextMid]), row.controlMid, ...(row.markMid === null ? [] : [row.markMid])];
      const problems = [
        Math.abs(row.h - 32) > 1 && `height ${row.h}`,
        !(Math.max(...mids) - Math.min(...mids) <= 1) && `centres label ${row.labelTextMid} control ${row.controlMid} mark ${row.markMid}`,
        row.overflow > 1 && `runs ${row.overflow} px past its row`,
        row.controlSpill > 1 && `control contents spill ${row.controlSpill} px`,
        row.controlIntoMark !== null && row.controlIntoMark > 1 && `control runs ${row.controlIntoMark} px into the mark`,
        row.controlRight > 1 && `control ends ${row.controlRight} px past the row`,
        row.trailRight !== null && row.trailRight > 1 && `mark/Reset end ${row.trailRight} px past the row`,
        row.rowRight > 1 && `row ends ${row.rowRight} px past the panel`,
      ].filter(Boolean);
      if (problems.length) bad.push(`${name} / ${row.name}: ${problems.join("; ")}`);
    }
  }
  expect(checked, "single-line rows were measured").toBeGreaterThanOrEqual(15);
  expect(bad, "single-line rows at 800 px").toEqual([]);
});

// 2560 px: Settings has two columns there.
for (const width of [2560, 1440])
  test(`at ${width} px the label text of every single-line row is centred on its control, on every tab`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openSettings(page, `Centred ${width}`);
    const bad: string[] = [];
    let checked = 0;
    for (const name of await settingsTabs(page)) {
      await tab(page, name);
      for (const row of await measureRows(page)) {
        if (row.stackOrList || row.labelEmpty) continue;
        checked++;
        if (!(Math.abs(row.labelTextMid - row.controlMid) <= 1)) bad.push(`${name} / ${row.name}: label text centre ${row.labelTextMid.toFixed(1)}, control centre ${row.controlMid.toFixed(1)}`);
      }
    }
    expect(checked, "single-line rows were measured").toBeGreaterThanOrEqual(15);
    expect(bad, "label text and control share a vertical centre").toEqual([]);
  });

test("the Export popover's checkboxes are normal checkboxes, not stretched bars", async ({ page }) => {
  await create(page, "Export box");
  await page.locator(".export-menu-button").click();
  for (const name of ["Contents", "Bibliography"]) {
    const size = (await page.getByRole("menu", { name: "Export" }).getByRole("checkbox", { name }).boundingBox())!;
    expect(size.width, `${name} width`).toBeLessThanOrEqual(20);
    expect(size.height, `${name} height`).toBeLessThanOrEqual(20);
  }
});

test("every text field in Settings has the same field look, on every tab", async ({ page }) => {
  await openSettings(page, "Field look");
  const looks: Record<string, string[]> = {};
  for (const name of await settingsTabs(page)) {
    await tab(page, name);
    const found = await page.locator('.project-settings .settings-field > input:is([type="text"], :not([type]))').evaluateAll((els) =>
      els.filter((e) => e.getClientRects().length).map((e) => {
        const cs = getComputedStyle(e);
        const look = ["Top", "Right", "Bottom", "Left"].map((side) => `${cs.getPropertyValue(`border-${side.toLowerCase()}-width`)} ${cs.getPropertyValue(`border-${side.toLowerCase()}-style`)} ${cs.getPropertyValue(`border-${side.toLowerCase()}-color`)}`).join(", ");
        return [e.getAttribute("aria-label") ?? "(no label)", `${look}; radius ${cs.borderRadius}; background ${cs.backgroundColor}; padding ${cs.paddingLeft} ${cs.paddingRight}`];
      }));
    for (const [label, look] of found) (looks[look] ??= []).push(`${name} / ${label}`);
  }
  const fields = Object.values(looks).flat();
  expect(fields.length, "both Ignored words fields were found").toBeGreaterThanOrEqual(2);
  expect(looks, "one look for every text field").toEqual({ [Object.keys(looks)[0]]: fields });
});

test("the Shortcuts header is spaced by the layout primitives", async ({ page }) => {
  await openSettings(page, "Shortcuts header");
  await tab(page, "Shortcuts");
  // Groups start closed (FP33a): open the first so its list can be measured.
  await page.locator('.shortcut-group h3 button[aria-expanded="false"]').first().click();
  // ST-4: no heading of its own; the filter row, the Save/Load row and the Reset all row are settings rows.
  const gaps = await page.locator("section.shortcuts-settings").evaluate((section) => {
    const box = (el: Element | null) => el!.getBoundingClientRect();
    const rows = [...section.querySelectorAll(":scope > .settings-field, :scope > .stack > .settings-field")];
    const filterRow = rows[0];
    const buttonRow = rows[1];
    const resetRow = rows[rows.length - 1];
    const input = box(filterRow.querySelector("input"));
    const buttons = [...buttonRow.querySelectorAll("button")].map((b) => b.getBoundingClientRect());
    const groups = section.querySelectorAll(".shortcut-group");
    const group = groups[0];
    const reset = box(resetRow.querySelector("button"));
    return {
      rows: rows.length,
      filterToButtons: box(buttonRow).top - box(filterRow).bottom,
      betweenButtons: buttons[1].left - buttons[0].right,
      buttonsToGroup: box(group).top - box(buttonRow).bottom,
      headingToList: box(group.querySelector("ul")).top - box(group.querySelector("h3")).bottom,
      lastGroupToReset: box(resetRow).top - box(groups[groups.length - 1]).bottom,
      fieldToSave: buttons[0].left - input.left,
      fieldToReset: reset.left - input.left,
    };
  });
  expect(Object.fromEntries(Object.entries(gaps).map(([k, v]) => [k, Math.round(v)]))).toEqual({
    rows: 3, filterToButtons: 12, betweenButtons: 12, buttonsToGroup: 16, headingToList: 8, lastGroupToReset: 16, fieldToSave: 0, fieldToReset: 0,
  });
});

// At 800 px the field shrinks to about 100 px, and no useful placeholder fits there (see notes MY69, Repair 4).
test("at 1000 px the ignore-list placeholders fit their fields", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await openSettings(page, "Placeholders");
  await tab(page, "Writing");
  const fits = await page.locator(".project-settings .settings-field > input[placeholder]").evaluateAll((els) => els.map((e) => {
    const input = e as HTMLInputElement;
    const cs = getComputedStyle(input);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const room = input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return [input.getAttribute("aria-label"), Math.round(ctx.measureText(input.placeholder).width), Math.round(room)];
  }));
  expect(fits.length, "both ignore lists").toBeGreaterThanOrEqual(2);
  for (const [label, text, room] of fits) expect(text as number, `${label}: placeholder ${text} px in ${room} px`).toBeLessThanOrEqual(room as number);
});

// FP32 (notes 2, 3, 7, 12, 14): scope mark on per-project rows only, the reset notice, the setup block as rows,
// the words box as wide as its row, the caret group on Appearance with small colour swatches.
test("only a per-project row shows a mark, and it reads This project", async ({ page }) => {
  await openSettings(page, "Scope marks");
  await tab(page, "Writing");
  const panel = page.getByRole("tabpanel");
  const marks = await panel.locator(".settings-reach").allTextContents();
  expect(marks.length, "per-project rows on Writing show a mark").toBeGreaterThanOrEqual(1);
  expect([...new Set(marks)]).toEqual(["This project"]);
  await expect(panel.locator('[data-setting="prose.projectIgnore"] .settings-reach')).toHaveText("This project");
  await expect(panel.locator('[data-setting="focus.hideToolbar"] .settings-reach')).toHaveCount(0);
  await tab(page, "Appearance");
  await expect(page.getByRole("tabpanel").locator('[data-setting="sidebar.hover"] .settings-reach')).toHaveCount(0);
});

for (const width of [900, 1600]) {
  test(`the setup block is Setup and New projects rows with one-line buttons at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openSettings(page, `Setup rows ${width}`);
    const panel = page.getByRole("tabpanel");
    const setup = panel.locator('[data-setting="setup.file"]');
    const fresh = panel.locator('[data-setting="newProject.defaults"]');
    await expect(setup.locator(".settings-label")).toHaveText("Setup");
    await expect(fresh.locator(".settings-label")).toHaveText("New projects");
    const buttons = [
      setup.getByRole("button", { name: "Save...", exact: true }),
      setup.getByRole("button", { name: "Load...", exact: true }),
      fresh.getByRole("button", { name: "Use this project's settings", exact: true }),
      fresh.getByRole("button", { name: "Clear", exact: true }),
    ];
    const boxes = [];
    for (const b of buttons) {
      await expect(b).toBeVisible();
      const box = (await b.boundingBox())!;
      expect(box.height, "one line tall").toBeLessThanOrEqual(36);
      boxes.push(box);
    }
    expect(Math.abs(boxes[0].y - boxes[1].y), "Save and Load share a row").toBeLessThanOrEqual(2);
    // Clear is a quiet text button (J5), lower than the boxed one beside it: their middles tell the row.
    expect(Math.abs(boxes[2].y + boxes[2].height / 2 - boxes[3].y - boxes[3].height / 2), "Use this project's settings and Clear share a row").toBeLessThanOrEqual(2);
  });
}

test("the Ignored words box is as wide as its row and shows 60 typed characters whole", async ({ page }) => {
  await openSettings(page, "Words box");
  await tab(page, "Writing");
  const row = page.locator('[data-setting="prose.ignore"]');
  const box = row.getByRole("textbox", { name: "Ignored words and phrases" });
  await box.fill("abcdefghij".repeat(6));
  const m = await box.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, right: el.getBoundingClientRect().right, rowRight: el.closest("[data-setting]")!.getBoundingClientRect().right }));
  expect(m.scroll, JSON.stringify(m)).toBeLessThanOrEqual(m.client);
  // The right edge meets the row's, less the room the (faded) Reset button keeps at the end.
  expect(m.rowRight - m.right, JSON.stringify(m)).toBeLessThanOrEqual(80);
});

test("Caret and selection is a group on Appearance with small colour swatches", async ({ page }) => {
  await openSettings(page, "Caret group");
  await tab(page, "Appearance");
  await tab(page, "Appearance");
  const group = page.getByRole("tabpanel").locator(".settings-section", { has: page.getByRole("heading", { name: "Caret and selection", exact: true }) });
  await group.getByRole("button", { name: "Caret colour", exact: true }).click();
  await page.getByRole("option", { name: "Custom" }).click();
  const swatch = group.getByRole("button", { name: "Caret colour custom colour" });
  const s = (await swatch.boundingBox())!;
  const checkbox = (await group.getByRole("checkbox").first().boundingBox())!;
  expect(s.width, "swatch is not a large block").toBeLessThanOrEqual(Math.max(24, checkbox.width * 2));
});

// TY-13: the PDF engine row sits on Writing and reads Classic by default. In the browser preview Typst needs the
// Mac app, so its option is greyed out and cannot be chosen; light and dark pictures of the row.
test("the PDF engine row reads Classic, and Typst is greyed out outside the Mac app", async ({ page }) => {
  await openSettings(page, "PDF engine");
  await tab(page, "Writing");
  const row = page.locator('[data-setting="export.pdfEngine"]');
  const choose = row.getByRole("button", { name: "PDF engine" });
  await row.scrollIntoViewIfNeeded();
  await expect(choose).toHaveText("Classic");
  await choose.click();
  const typst = page.getByRole("option", { name: "Typst -- needs the Mac app", exact: true });
  await expect(typst).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(choose).toHaveText("Classic");
});

test("Escape takes back a typed number or the Shortcuts filter first, and closes Settings on the next", async ({ page }) => {
  await openSettings(page, "Escape in a box");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  // The Escape with which an input method drops its suggestion: neither the box nor the window takes it.
  const composing = (box: Locator) => box.evaluate((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true, cancelable: true })));

  await tab(page, "Writing");
  const number = dialog.locator('[data-setting="prose.longSentence"]').getByRole("spinbutton");
  const kept = await number.inputValue();
  await number.click();
  await number.fill("99");
  await composing(number);
  await expect(number).toHaveValue("99");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(number).toHaveValue(kept);
  await expect(number).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await openSettingsDialog(page, "Writing");
  await expect(number).toHaveValue(kept);
  await tab(page, "Shortcuts");
  const filter = dialog.getByRole("searchbox", { name: "Filter shortcuts" });
  await filter.fill("bold");
  await composing(filter);
  await expect(filter).toHaveValue("bold");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(filter).toHaveValue("");
  await expect(filter).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("Floating sidebar chosen while the store was full stays on when the sidebar writes after there is room", async ({ page }) => {
  await openSettings(page, "Full, then room");
  const full = (on: boolean) => page.evaluate((on) => { (window as unknown as { full: boolean }).full = on; }, on);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if ((window as unknown as { full: boolean }).full && key === "folio.workspace.sidebar") throw new DOMException("full", "QuotaExceededError");
      set.call(this, key, value);
    };
  });
  await full(true);
  await tab(page, "Appearance");
  const floating = page.getByLabel("Floating sidebar and research");
  await floating.check();
  await full(false);
  await closeSettings(page);
  await page.locator(".sidebar-pin").click();
  await openSettingsDialog(page, "Appearance");
  await expect(floating).toBeChecked();
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}"));
  expect(await stored()).toMatchObject({ floating: true, pinned: false });
});
