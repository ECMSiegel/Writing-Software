import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";
import { tabKey, backTabKey } from "./helpers/tab";

// MY69 (T458): tall Settings rows follow the multi-line rule, label and reach mark sit on the first
// control line, Shift+Tab reaches Reset, and the New projects row wraps at 800 px.

async function openSettings(page: Page, title: string) {
  await create(page, title);
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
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

test("in tall rows the label, the reach mark and the first control line share a top edge; a tick list stands under its name", async ({ page }) => {
  await openSettings(page, "Top aligned");
  await tab(page, "Writing");
  const rules = page.locator('[data-setting="prose.rules"]');
  const [name, reset, first] = await Promise.all([rules.locator(".settings-label"), rules.locator(".settings-reset"), rules.getByRole("listitem").first()].map(async (el) => (await el.boundingBox())!));
  expect(Math.abs(reset.y + reset.height / 2 - name.y - name.height / 2), "Reset stays on the name's line").toBeLessThanOrEqual(1);
  expect(first.y, "the list stands under the name").toBeGreaterThanOrEqual(name.y + name.height - 1);
  const checks: [string, string][] = [["Storage", "backup.folder"]];
  for (const [name, id] of checks) {
    await tab(page, name);
    const tops = await page.locator(`[data-setting="${id}"]`).evaluate((row) => {
      const top = (el: Element | null) => el?.getBoundingClientRect().top ?? NaN;
      const control = [...row.children].find((c) => !c.classList.contains("settings-label") && !c.classList.contains("row-trail"))!;
      return { row: row.getBoundingClientRect().height, label: top(row.querySelector(":scope > .settings-label")), reach: top(row.querySelector(".settings-reach")), line: top(control.firstElementChild ?? control) };
    });
    expect(tops.row, `${id} is a tall row`).toBeGreaterThan(40);
    expect(Math.abs(tops.label - tops.line), `${id}: label vs first control line`).toBeLessThanOrEqual(1);
    if (!Number.isNaN(tops.reach)) expect(Math.abs(tops.reach - tops.line) <= 9, `${id}: reach mark starts within its 32 px line`).toBe(true);
  }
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

test("at 800 px the New projects row shows no reach mark", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openSettings(page, "Narrow mark");
  await tab(page, "General");
  const row = page.locator('[data-setting="newProject.defaults"]');
  await row.scrollIntoViewIfNeeded();
  const tops = await row.evaluate((el) => {
    // The top of each text's own line box, so a centred 32 px row does not count against the mark.
    const textTop = (node: Element | null) => {
      if (!node) return NaN;
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect().top;
    };
    return { label: textTop(el.querySelector(":scope > .settings-label")), reach: textTop(el.querySelector(".settings-reach")) };
  });
  expect(tops.reach, "an app-wide row shows no reach mark").toBeNaN();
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
        labelTop: label?.top ?? NaN, controlTop: control?.top ?? NaN, markTop: hasMark ? trail!.top : null,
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
for (const width of [2560, 1440, 800])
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
  expect(fields.length, "Ignored words fields and Page header text were found").toBeGreaterThanOrEqual(3);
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

// Scratch probe for review: every row's height and the left edges of label, control and mark at 1440, 1000 and 800 px,
// written as JSON to the file named by MY_PROBE, so a before and an after run can be compared.
test("probe: Settings row geometry at 1440, 1000 and 800 px", async ({ page }) => {
  test.skip(!process.env.MY_PROBE, "set MY_PROBE=<file> to write the geometry");
  const out: Record<string, unknown> = {};
  for (const width of [1440, 1000, 800]) {
    await page.setViewportSize({ width, height: 900 });
    await openSettings(page, `Probe ${width}`);
    for (const name of await settingsTabs(page)) {
      await tab(page, name);
      out[`${width} ${name}`] = (await measureRows(page)).map((r) => [r.name, r.stackOrList, r.h, r.labelX, r.controlX, r.markX, Math.round(r.labelTextMid * 10) / 10]);
    }
  }
  (await import("node:fs")).writeFileSync(process.env.MY_PROBE!, JSON.stringify(out, null, 1));
});

const SHOTS = process.env.MY_SHOTS ? "notes" : "";
test("full-page Settings screenshots: every tab at 800 px, General, Page, Shortcuts and Goals at 1440 px, light and dark", async ({ page }, testInfo) => {
  test.skip(!SHOTS, "set MY_SHOTS=1 to save the screenshots");
  for (const [width, prefix, only] of [[800, "narrow", null], [1440, "wide", ["General", "Writing", "Shortcuts", "Goals"]]] as const)
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 900 });
      await openSettings(page, `Shots ${scheme}`);
      for (const name of await settingsTabs(page)) {
        if (only && !(only as readonly string[]).includes(name)) continue;
        await page.setViewportSize({ width, height: 900 });
        await tab(page, name);
        // The tab panel scrolls on its own: grow the window until the whole panel shows.
        const extra = await page.locator(".settings-page .tabs-panel").evaluate((el) => el.scrollHeight - el.clientHeight);
        if (extra > 0) await page.setViewportSize({ width, height: 900 + extra });
        await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/my69-${prefix}-${name.toLowerCase().replace(/\s+/g, "-")}-${scheme}.png`) });
      }
      await page.goto("/");
    }
});


test("Settings tab screenshots at 1440 and 800, light and dark", async ({ page }, testInfo) => {
  test.skip(!SHOTS, "set MY_SHOTS=1 to save the screenshots");
  for (const width of [1440, 800] as const)
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 1000 });
      await openSettings(page, `Shots ${scheme} ${width}`);
      for (const name of ["General", "Writing", "Storage"]) {
        await tab(page, name);
        await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/my69-${name.toLowerCase()}-${scheme}-${width}.png`) });
      }
      await page.goto("/");
    }
});

// FP32 (notes 2, 3, 7, 12, 14): scope mark on per-project rows only, the reset notice, the setup block as rows,
// the words box as wide as its row, the caret group on Appearance with small colour swatches.
test("only a per-project row shows a mark, and it reads This project", async ({ page }) => {
  await openSettings(page, "Scope marks");
  await tab(page, "Writing");
  const panel = page.getByRole("tabpanel");
  const marks = await panel.locator(".settings-reach").allTextContents();
  expect(marks.length, "per-project rows on Writing show a mark").toBeGreaterThanOrEqual(10);
  expect([...new Set(marks)]).toEqual(["This project"]);
  await expect(panel.locator('[data-setting="page.toc"] .settings-reach')).toHaveText("This project");
  await expect(panel.locator('[data-setting="focus.hideToolbar"] .settings-reach')).toHaveCount(0);
  await tab(page, "Appearance");
  await expect(page.getByRole("tabpanel").locator('[data-setting="sidebar.hover"] .settings-reach')).toHaveCount(0);
});

test("after Reset everything the notice reads Every setting is back to its default. with Undo", async ({ page }) => {
  await openSettings(page, "Reset notice");
  await page.getByRole("button", { name: "Reset everything", exact: true }).click();
  await page.getByRole("dialog", { name: "Reset everything to defaults?" }).getByRole("button", { name: "Reset everything", exact: true }).click();
  const note = page.getByRole("status").filter({ hasText: "Every setting is back to its default." });
  await expect(note).toHaveText(/^Every setting is back to its default\.[\s\S]*Undo$/);
  await expect(note.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
});

for (const width of [900, 1280, 1600]) {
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
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByRole("heading", { name: "Caret and selection", exact: true })).toBeVisible();
  await tab(page, "Writing");
  await expect(page.getByRole("tabpanel").getByRole("heading", { name: "Caret and selection", exact: true })).toHaveCount(0);
  await tab(page, "Appearance");
  const group = page.getByRole("tabpanel").locator(".settings-section", { has: page.getByRole("heading", { name: "Caret and selection", exact: true }) });
  await group.getByRole("button", { name: "Caret colour", exact: true }).click();
  await page.getByRole("option", { name: "Custom" }).click();
  const swatch = group.getByRole("button", { name: "Caret colour custom colour" });
  const s = (await swatch.boundingBox())!;
  const checkbox = (await group.getByRole("checkbox").first().boundingBox())!;
  expect(s.width, "swatch is not a large block").toBeLessThanOrEqual(Math.max(24, checkbox.width * 2));
});

// FP32 pictures (Decision 11): each changed block scrolled into view at 900, 1280 and 1600, light and dark. Saved
// with testInfo.outputPath, or into FP32_SHOTS (a folder) when it is set, with each row's label and control widths.
for (const width of [900, 1280, 1600])
  test(`FP32 pictures at ${width}: My setup, the words box, Caret and selection, the This project marks`, async ({ page }, testInfo) => {
    const dir = process.env.FP32_SHOTS;
    const out = (name: string) => (dir ? `${dir}/${name}` : testInfo.outputPath(name));
    await page.setViewportSize({ width, height: 800 });
    await openSettings(page, `Pictures ${width}`);
    const panel = page.getByRole("tabpanel");
    const section = (heading: string) => panel.locator(".settings-section", { has: page.getByRole("heading", { name: heading, exact: true }) });
    // Set up once: 60 characters in Ignored words, Caret colour on Custom.
    await tab(page, "Writing");
    await panel.getByRole("textbox", { name: "Ignored words and phrases" }).fill("abcdefghij".repeat(6));
    await tab(page, "Appearance");
    await section("Caret and selection").getByRole("button", { name: "Caret colour", exact: true }).click();
    await page.getByRole("option", { name: "Custom" }).click();
    const widths: Record<string, [string, number, number][]> = {};
    for (const name of ["General", "Writing", "Appearance"]) {
      await tab(page, name);
      widths[name] = await panel.locator(".settings-field").evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => {
        const w = (el: Element | null) => Math.round((el?.getBoundingClientRect().width ?? NaN) * 10) / 10;
        return [e.querySelector(":scope > .settings-label")?.textContent ?? "", w(e.querySelector(":scope > .settings-label")), w(e.querySelector(":scope > :not(.settings-label)"))];
      }));
    }
    (await import("node:fs")).writeFileSync(out(`fp32-widths-${width}.json`), JSON.stringify(widths, null, 1));
    const shoot = async (tabName: string, target: () => Promise<void>, file: string) => {
      await tab(page, tabName);
      await target();
      await page.mouse.move(0, 0);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.waitForTimeout(200); // the look's extras follow the system change on a timer
        await page.screenshot({ path: out(`fp32-${file}-${width}-${scheme}.png`) });
      }
      await page.emulateMedia({ colorScheme: "light" });
    };
    await shoot("General", () => section("My setup").evaluate((el) => el.scrollIntoView({ block: "center" })), "my-setup");
    await shoot("Writing", () => panel.locator('[data-setting="prose.ignore"]').evaluate((el) => el.scrollIntoView({ block: "center" })), "words-box");
    await shoot("Appearance", () => section("Caret and selection").evaluate((el) => el.scrollIntoView({ block: "center" })), "caret");
    // The first place on Writing where a row with "This project" sits next to a row with no mark.
    await shoot("Writing", () => panel.locator("[data-setting]").evaluateAll((rows) => {
      const marked = rows.map((r) => !!r.querySelector(".settings-reach"));
      const i = marked.findIndex((m, k) => k > 0 && m !== marked[k - 1]);
      rows[Math.max(i, 0)].scrollIntoView({ block: "center" });
    }), "scope-marks");
  });

// AP-8: the Citation style row (project reach, Chicago by default) sits among the page and note rows,
// chooses between Chicago and APA 7, and choosing Chicago again removes the stored key.
test("the Citation style row switches a project to APA 7 and back, and saves only research.citationStyle", async ({ page }, testInfo) => {
  await openSettings(page, "Citation style");
  await tab(page, "Writing");
  const row = page.locator('[data-setting="research.citationStyle"]');
  const choose = row.getByRole("button", { name: "Citation style" });
  await row.scrollIntoViewIfNeeded();
  await expect(choose).toHaveText("Chicago");
  await expect(row.locator(".settings-reach")).toHaveText("This project");
  const ids = await page.locator('[data-setting^="page."], [data-setting="research.citationStyle"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-setting")));
  expect(ids.indexOf("research.citationStyle"), "after the page number rows, before Note placement").toBeGreaterThan(ids.indexOf("page.frontMatterEnd"));
  expect(ids.indexOf("research.citationStyle")).toBeLessThan(ids.indexOf("page.notes"));

  const stored = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
    const project = key ? JSON.parse(localStorage.getItem(key) ?? "{}") : {};
    return { style: project.research?.citationStyle, template: project.templateId, notes: project.documentSettings?.notes };
  });
  const shoot = async (name: string) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(200);
      await row.screenshot({ path: testInfo.outputPath(`ap8-${name}-${scheme}.png`) });
    }
    await page.emulateMedia({ colorScheme: "light" });
  };
  const before = await stored();
  expect(before.style).toBeUndefined();
  await shoot("chicago");

  await choose.click();
  await page.getByRole("option", { name: "APA 7", exact: true }).click();
  await expect(choose).toHaveText("APA 7");
  await expect.poll(stored).toMatchObject({ style: "apa" });
  expect(await stored(), "only the style key changed").toEqual({ ...before, style: "apa" });
  await shoot("apa");

  await choose.click();
  await page.getByRole("option", { name: "Chicago", exact: true }).click();
  await expect(choose).toHaveText("Chicago");
  await expect.poll(stored).toMatchObject({ style: undefined });
});

// AP-8 pictures: the Citation style row in place under "Page numbers and notes", with the rows above and
// below it, in both palettes, light and dark, at 900, 1280 and 1600, at rest, under the pointer and with
// keyboard focus reached by Tab; once more under Reduce Motion.
test("AP-8 pictures: the Citation style row in place in every look", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await openSettings(page, "Citation style pictures");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  const panel = page.getByRole("tabpanel");
  const heading = panel.getByRole("heading", { name: "Page numbers and notes", exact: true });
  const row = page.locator('[data-setting="research.citationStyle"]');
  const choose = row.getByRole("button", { name: "Citation style" });
  const shot = (name: string) => dialog.screenshot({ path: testInfo.outputPath(`ap8-row-${name}.png`) });
  const place = async () => {
    await heading.evaluate((el) => el.scrollIntoView({ block: "start" }));
    await expect(heading).toBeInViewport();
    await expect(row).toBeInViewport({ ratio: 1 });
  };
  for (const palette of ["Plain", "Color"] as const) {
    await tab(page, "Appearance");
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await tab(page, "Writing");
    for (const width of [900, 1280, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.waitForTimeout(200); // the look's extras follow the system change on a timer
        await place();
        const name = `${palette.toLowerCase()}-${width}-${scheme}`;
        await page.mouse.move(0, 0);
        await shot(`${name}-rest`);
        await choose.hover();
        await shot(`${name}-hover`);
        await page.mouse.move(0, 0);
        // Focus the control before the dropdown, then Tab onto it.
        await choose.evaluate((el) => {
          const all = [...el.closest('[role="tabpanel"]')!.querySelectorAll<HTMLElement>("button, input, select, textarea, [tabindex]")]
            .filter((e) => e.tabIndex >= 0 && !(e as HTMLButtonElement).disabled && e.getClientRects().length);
          all[all.indexOf(el) - 1].focus();
        });
        await page.keyboard.press(tabKey(page));
        await expect(choose).toBeFocused();
        expect(await choose.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
        await place();
        await shot(`${name}-focus`);
        await choose.blur();
      }
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.waitForTimeout(200);
  await place();
  await choose.hover();
  await shot("color-1280-light-hover-reduced-motion");
});

// TY-13: the PDF engine row sits on Writing and reads Classic by default. In the browser preview Typst needs the
// Mac app, so its option is greyed out and cannot be chosen; light and dark pictures of the row.
test("the PDF engine row reads Classic, and Typst is greyed out outside the Mac app", async ({ page }, testInfo) => {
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
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(200);
    await row.screenshot({ path: testInfo.outputPath(`ty13-pdf-engine-${scheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: "light" });
});
