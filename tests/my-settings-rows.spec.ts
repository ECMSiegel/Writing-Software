import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY69 (T458): tall Settings rows follow the multi-line rule, label and reach mark sit on the first
// control line, Shift+Tab reaches Reset, and the New projects row wraps at 800 px.

async function openSettings(page: Page, title: string) {
  await create(page, title);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
}
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true }).click();

test("Shift+Tab from the next row reaches a row's Reset", async ({ page }) => {
  await openSettings(page, "Reverse tab");
  await tab(page, "Sidebar");
  await page.getByLabel("Reveal sidebar on hover").uncheck(); // the row now differs from its default: Reset is enabled
  await page.mouse.move(0, 0); // the pointer is not over the row any more: only the keyboard can reach Reset
  await page.getByLabel("Floating sidebar and research").focus();
  await page.keyboard.press("Shift+Tab");
  const reset = page.locator('[data-setting="sidebar.hover"] button.settings-reset');
  await expect(reset).toBeFocused();
  await expect(reset).toBeVisible();
});

test("in tall rows the label, the reach mark and the first control line share a top edge", async ({ page }) => {
  await openSettings(page, "Top aligned");
  const checks: [string, string][] = [["Writing", "prose.rules"], ["Storage", "backup.folder"], ["General", "newProject.defaults"]];
  for (const [name, id] of checks) {
    await tab(page, name);
    const tops = await page.locator(`[data-setting="${id}"]`).evaluate((row) => {
      const top = (el: Element | null) => el?.getBoundingClientRect().top ?? NaN;
      const control = [...row.children].find((c) => !c.classList.contains("settings-label") && !c.classList.contains("row-trail"))!;
      return { row: row.getBoundingClientRect().height, label: top(row.querySelector(":scope > .settings-label")), reach: top(row.querySelector(".settings-reach")), line: top(control.firstElementChild ?? control) };
    });
    expect(tops.row, `${id} is a tall row`).toBeGreaterThan(40);
    expect(Math.abs(tops.label - tops.line), `${id}: label vs first control line`).toBeLessThanOrEqual(1);
    expect(Math.abs(tops.reach - tops.line) <= 9, `${id}: reach mark starts within its 32 px line`).toBe(true);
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

test("at 800 px a stacked control goes on its own line under the label, at the label's left edge", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openSettings(page, "Narrow stack");
  const checks: [string, string][] = [["Writing", "prose.rules"], ["Storage", "backup.folder"], ["General", "newProject.defaults"]];
  for (const [name, id] of checks) {
    await tab(page, name);
    const pos = await page.locator(`[data-setting="${id}"]`).evaluate((row) => {
      const label = row.querySelector(":scope > .settings-label")!.getBoundingClientRect();
      const control = row.querySelector(":scope > .stack")!.getBoundingClientRect();
      return { labelLeft: label.left, labelBottom: label.bottom, controlLeft: control.left, controlTop: control.top };
    });
    expect(Math.abs(pos.controlLeft - pos.labelLeft), `${id}: control starts at the label's left edge`).toBeLessThanOrEqual(1);
    expect(pos.controlTop, `${id}: control sits below the label line`).toBeGreaterThanOrEqual(pos.labelBottom - 1);
  }
});

test("at 800 px the Backups buttons stay one line high", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openSettings(page, "Narrow backups");
  await tab(page, "Storage");
  const oneLine = (await page.getByRole("button", { name: "Choose...", exact: true }).boundingBox())!;
  for (const name of ["Back up now", "Show in Finder"]) {
    const box = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
    expect(box.height, `${name} is one line high, like Choose...`).toBeLessThanOrEqual(oneLine.height + 1);
  }
});

test("at 800 px each Rules label is one line high", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openSettings(page, "Narrow rules");
  await tab(page, "Writing");
  const labels = page.locator('[data-setting="prose.rules"] label.settings-check');
  const count = await labels.count();
  expect(count, "every Rules checkbox is there").toBe(7);
  for (let i = 0; i < count; i++) {
    const box = (await labels.nth(i).boundingBox())!;
    expect(box.height, `Rules label ${i + 1} is one line high`).toBeLessThanOrEqual(28);
  }
});

test("at 800 px the New projects reach mark starts on the label's line", async ({ page }) => {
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
  expect(Math.abs(tops.reach - tops.label), "reach mark and label share a top edge").toBeLessThanOrEqual(1);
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
      const cs = controlEl ? getComputedStyle(controlEl) : null;
      const column = !!cs && cs.display.includes("flex") && cs.flexDirection === "column";
      const oneColumnGrid = !!cs && cs.display.includes("grid") && cs.gridTemplateColumns.trim().split(/\s+/).length === 1;
      const isList = !!controlEl && (controlEl.tagName === "UL" || controlEl.tagName === "OL" || controlEl.getAttribute("role") === "list");
      const hasMark = !!trailEl?.querySelector(".settings-reach");
      return {
        name: labelEl?.textContent ?? `(no label) ${e.textContent?.slice(0, 20)}`,
        stackOrList: column || oneColumnGrid || isList,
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
        controlMid: control ? control.top + control.height / 2 - r.top : NaN,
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
      const mids = [row.labelTextMid, row.controlMid, ...(row.markMid === null ? [] : [row.markMid])];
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

for (const width of [1440, 800])
  test(`at ${width} px the label text of every single-line row is centred on its control, on every tab`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openSettings(page, `Centred ${width}`);
    const bad: string[] = [];
    let checked = 0;
    for (const name of await settingsTabs(page)) {
      await tab(page, name);
      for (const row of await measureRows(page)) {
        if (row.stackOrList) continue;
        checked++;
        if (!(Math.abs(row.labelTextMid - row.controlMid) <= 1)) bad.push(`${name} / ${row.name}: label text centre ${row.labelTextMid.toFixed(1)}, control centre ${row.controlMid.toFixed(1)}`);
      }
    }
    expect(checked, "single-line rows were measured").toBeGreaterThanOrEqual(15);
    expect(bad, "label text and control share a vertical centre").toEqual([]);
  });

test("Link margins on Page is a normal checkbox, not a stretched bar", async ({ page }) => {
  await openSettings(page, "Link margins box");
  await tab(page, "Page");
  const box = page.locator(".research-panel").getByLabel("Link margins");
  await box.scrollIntoViewIfNeeded();
  const size = (await box.boundingBox())!;
  expect(size.width, "checkbox width").toBeLessThanOrEqual(20);
  expect(size.height, "checkbox height").toBeLessThanOrEqual(20);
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
  const gaps = await page.locator("section.shortcuts-settings").evaluate((section) => {
    const box = (el: Element | null) => el!.getBoundingClientRect();
    const filter = section.querySelector(".shortcut-filter")!;
    const range = document.createRange();
    range.selectNodeContents(filter.firstChild!);
    const filterText = range.getBoundingClientRect();
    const input = box(filter.querySelector("input"));
    const buttons = [...section.querySelector(":scope > .cluster")!.querySelectorAll("button")].map((b) => b.getBoundingClientRect());
    const group = section.querySelector(".shortcut-group")!;
    return {
      titleToFilter: box(filter).top - box(section.querySelector("h2")).bottom,
      filterTextToField: input.top - filterText.bottom,
      fieldToButtons: buttons[0].top - input.bottom,
      betweenButtons: buttons[1].left - buttons[0].right,
      buttonsToGroup: box(group).top - buttons[0].bottom,
      headingToList: box(group.querySelector("ul")).top - box(group.querySelector("h3")).bottom,
    };
  });
  const { filterTextToField, ...rest } = gaps;
  expect(Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, Math.round(v)]))).toEqual({
    titleToFilter: 16, fieldToButtons: 16, betweenButtons: 12, buttonsToGroup: 16, headingToList: 8,
  });
  // The text's own glyph box sits inside its line box by the half-leading, so the 8 px gap reads as 8 to 11 here.
  expect(filterTextToField, "filter label text to its field").toBeGreaterThanOrEqual(8);
  expect(filterTextToField, "filter label text to its field").toBeLessThanOrEqual(11);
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
  for (const [width, prefix, only] of [[800, "narrow", null], [1440, "wide", ["General", "Page", "Shortcuts", "Goals"]]] as const)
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
      for (const name of ["General", "Writing", "Page", "Storage"]) {
        await tab(page, name);
        await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/my69-${name.toLowerCase()}-${scheme}-${width}.png`) });
      }
      await page.goto("/");
    }
});
