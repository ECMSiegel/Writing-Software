import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { create } from "./pages-helpers";
import { closeSettings, openSettings, openList } from "./helpers/settings";

// WS-2: on a window wider than the formatting bar, the top bar, the formatting bar, the Find rows and the
// footer share one band centred over the page, as wide as the formatting bar with every group (W5, W6).
// Page view, one pane, sidebar docked.

const WIDE = { width: 2560, height: 1415 };
const TITLE_60 = "A project title that is exactly sixty characters long, padded";
const QUERY_60 = "sixty characters of query text that the find row has to hold";

/** The band and its neighbours, in window px. The last group's right is its margin-box right: the end group
 * is `.flush-end` (a negative end margin puts its icon ink, not its box, on the band's edge). */
async function measure(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element) => el.getBoundingClientRect();
    const bar = document.querySelector(".writer > .format-bar")!;
    const groups = [...bar.querySelectorAll(":scope > .toolbar-group")];
    const last = groups[groups.length - 1];
    const end = bar.querySelector(":scope > .toolbar-group.is-end")!;
    const style = getComputedStyle(bar);
    const paper = box(document.querySelector(".editor-paper")!);
    const top = document.querySelector(".topbar")!;
    // The top bar's icons, not their slots: the icon is what stands on the band's edge (K3).
    const topControls = [...top.querySelectorAll("button > svg")].map(box).filter((b) => b.width > 0);
    const footer = document.querySelector('.pane-footer[data-side="single"]')!;
    const foot = [...footer.children].map(box).filter((b) => b.width > 0);
    const b = box(bar);
    return {
      groupLeft: box(groups[0]).left,
      groupRight: box(last).right + parseFloat(getComputedStyle(last).marginRight),
      bandLeft: b.left + parseFloat(style.paddingLeft),
      bandRight: b.right - parseFloat(style.paddingRight),
      // Room the bar gives away: the auto margin before the end group. With the band as wide as the groups it is
      // the 2 px guard plus the end group's flush margin; a full-width bar leaves the whole spare width here.
      slack: box(end).left - box(end.previousElementSibling!).right,
      more: bar.querySelectorAll('[aria-label="More formatting"]').length,
      overflow: bar.scrollWidth - bar.clientWidth,
      paperCentre: (paper.left + paper.right) / 2,
      topLeft: box(top.querySelector(":scope > div:first-child > button")!).left,
      topRight: Math.max(...topControls.map((c) => c.right)),
      footLeft: Math.min(...foot.map((c) => c.left)),
      footRight: Math.max(...foot.map((c) => c.right)),
      paddings: [".topbar", ".writer > .format-bar", ".pane-footer"].flatMap((s) =>
        [...document.querySelectorAll(s)].map((el) => [getComputedStyle(el).paddingLeft, getComputedStyle(el).paddingRight])),
    };
  });
}

async function start(page: Page, title = "Work column", size = WIDE) {
  await page.setViewportSize(size);
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await create(page, title);
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill(`Some words. ${QUERY_60}. More words.`);
  await expect(page.locator(".writer > .format-bar")).toBeVisible();
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);
  if (size === WIDE) await expect.poll(async () => (await measure(page)).slack).toBeLessThanOrEqual(12);
}

const near = (a: number, b: number, tol: number, what: string) => expect(Math.abs(a - b), `${what}: ${a} vs ${b}`).toBeLessThanOrEqual(tol);

function expectBand(m: Awaited<ReturnType<typeof measure>>) {
  expect(m.more, "no More formatting").toBe(0);
  expect(m.overflow, "the bar's groups fit inside it").toBeLessThanOrEqual(0);
  expect(m.slack, "the band is as wide as the groups (no spare room before the end group)").toBeLessThanOrEqual(12);
  near((m.groupLeft + m.groupRight) / 2, m.paperCentre, 2, "band centre vs paper centre");
}

test("(a)-(c) at 2560 the top bar, the formatting bar and the footer share one band centred over the page", async ({ page }, testInfo) => {
  // Opened at 1240 (the band is off there), then widened, so the Decision 17 check spans the band appearing.
  await start(page, "Work column", { width: 1240, height: 840 });
  const before = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !k.startsWith("folio.preview.project") && !k.startsWith("folio.recovery")).sort()));
  await page.setViewportSize(WIDE);
  await expect.poll(async () => (await measure(page)).slack).toBeLessThanOrEqual(12);
  const m = await measure(page);
  console.log("WS-2 measure 2560", JSON.stringify(m));
  expectBand(m);
  near(m.topLeft, m.groupLeft, 2, "top bar first ink vs first group left");
  near(m.footLeft, m.groupLeft, 2, "footer first text vs first group left");
  near(m.topRight, m.groupRight, 2, "top bar last control vs last group right");
  near(m.footRight, m.groupRight, 2, "footer last text vs last group right");
  // Decision 17: measuring the band writes no preference.
  const after = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !k.startsWith("folio.preview.project") && !k.startsWith("folio.recovery")).sort()));
  expect(after).toBe(before);
  await page.screenshot({ path: testInfo.outputPath("band-2560-light.png") });
});

test("(d) at 1240 x 840 and in split view at 2560 every bar keeps the 24 px edge", async ({ page }) => {
  await start(page);
  await page.setViewportSize({ width: 1240, height: 840 });
  await expect.poll(async () => (await measure(page)).paddings.flat().every((p) => p === "24px")).toBe(true);
  await page.setViewportSize(WIDE);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Two");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const row = (t: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + t) });
  await row("Opening").click();
  await row("Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const paddings = await page.evaluate(() => [".topbar", ".format-bar", ".pane-footer"].flatMap((s) =>
    [...document.querySelectorAll(s)].map((el) => [getComputedStyle(el).paddingLeft, getComputedStyle(el).paddingRight])));
  expect(paddings.length).toBeGreaterThanOrEqual(4);
  expect(paddings.flat().every((p) => p === "24px"), JSON.stringify(paddings)).toBe(true);
  // Back to one pane (Decision 21): the band returns.
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  await expect.poll(async () => { const m = await measure(page); return Math.abs((m.groupLeft + m.groupRight) / 2 - m.paperCentre) <= 2 && m.bandLeft > 600; }).toBe(true);
});

test("(e) hiding a toolbar group narrows the band and still shows no More", async ({ page }) => {
  await start(page);
  const wide = await measure(page);
  await openSettings(page);
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await openList(page, "toolbar.order");
  const customise = page.getByRole("region", { name: "Customise toolbar" });
  await customise.getByText("Marks", { exact: true }).scrollIntoViewIfNeeded();
  await customise.locator("[data-toolbar-setting-group]").filter({ has: page.getByText("Marks", { exact: true }) }).getByRole("checkbox").uncheck();
  await page.keyboard.press("Escape");
  await closeSettings(page);
  await expect.poll(async () => (await measure(page)).groupRight - (await measure(page)).groupLeft).toBeLessThan(wide.groupRight - wide.groupLeft - 10);
  expectBand(await measure(page));
});

test("(f) Find and Replace rows take the band; the page does not move when they open and close", async ({ page }, testInfo) => {
  await start(page);
  // The Find key, read from its action definition (src/actions/defs/find.ts).
  const defs = readFileSync("src/actions/defs/find.ts", "utf8");
  const chord = /id: "edit\.find",[\s\S]*?defaultChord: \{ key: "(\w)", meta: true \}/.exec(defs)!;
  const paper0 = (await measure(page)).paperCentre;
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
  await page.keyboard.press(`ControlOrMeta+${chord[1]}`);
  const find = page.getByRole("textbox", { name: "Find", exact: true });
  await expect(find).toBeFocused();
  await find.fill(QUERY_60);
  await expect(page.locator(".find-count")).toHaveText("1 of 1");
  near((await measure(page)).paperCentre, paper0, 0.5, "paper centre after Find opens");
  await page.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Replace with" })).toBeVisible();
  await find.focus();
  await expect(find).toBeFocused();
  const m = await measure(page);
  expectBand(m);
  near(m.paperCentre, paper0, 0.5, "paper centre after Replace opens");
  const rows = await page.locator(".find-bar > .bar").evaluateAll((els) => els.map((row) => {
    const kids = [...row.children].map((c) => c.getBoundingClientRect()).filter((b) => b.width > 0);
    return { left: Math.min(...kids.map((k) => k.left)), right: Math.max(...kids.map((k) => k.right)) };
  }));
  expect(rows).toHaveLength(2);
  for (const r of rows) {
    near(r.left, m.groupLeft, 2, "find row first control vs band");
    near(r.right, m.bandRight, 2, "find row last control vs band");
  }
  await page.screenshot({ path: testInfo.outputPath("find-replace-2560-light.png") });
  await find.press("Escape");
  await expect(find).toHaveCount(0);
  near((await measure(page)).paperCentre, paper0, 0.5, "paper centre after Find closes");
});

test("(g) the Saved and Export popovers open beside their triggers in the band, whole, and Escape moves nothing", async ({ page }, testInfo) => {
  await start(page, TITLE_60);
  const paper0 = (await measure(page)).paperCentre;
  const check = async (trigger: ReturnType<Page["locator"]>, pop: ReturnType<Page["locator"]>, name: string) => {
    await trigger.click();
    await expect(pop).toBeVisible();
    await page.waitForTimeout(300);
    const t = (await trigger.boundingBox())!;
    const p = (await pop.boundingBox())!;
    expect(p.x, `${name} left inside`).toBeGreaterThanOrEqual(0);
    expect(p.y, `${name} top inside`).toBeGreaterThanOrEqual(0);
    expect(p.x + p.width, `${name} right inside`).toBeLessThanOrEqual(WIDE.width);
    expect(p.y + p.height, `${name} bottom inside`).toBeLessThanOrEqual(WIDE.height);
    expect(Math.min(Math.abs(p.x - t.x), Math.abs(p.x + p.width - (t.x + t.width))), `${name} starts at its trigger's edge`).toBeLessThanOrEqual(2);
    const cut = await pop.evaluate((root) => [...root.querySelectorAll("*")]
      .filter((el) => el.children.length === 0 && (el.textContent ?? "").trim() && getComputedStyle(el).display !== "inline")
      .filter((el) => el.scrollWidth > el.clientWidth + 1 && !(el.textContent ?? "").includes("…"))
      .map((el) => el.textContent));
    expect(cut, `${name}: values cut with no ellipsis`).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`${name}-2560-light.png`) });
    await page.keyboard.press("Escape");
    await expect(pop).toHaveCount(0);
    near((await measure(page)).paperCentre, paper0, 0.5, `paper centre after ${name} closes`);
  };
  // The popover keeps the place it opened at, and the mark narrows from "Unsaved edits" to "Saved": wait for the save first.
  await expect(page.locator(".topbar .save-status")).toHaveText("Saved");
  await check(page.locator(".topbar .save-status"), page.getByRole("dialog", { name: "Storage health" }), "saved");
  await check(page.locator(".topbar").getByRole("button", { name: "Export", exact: true }), page.getByRole("menu", { name: "Export" }), "export");
});

test("(h) hovering the first icon of each group moves neither the band nor the paper", async ({ page }) => {
  await start(page);
  const m0 = await measure(page);
  const count = await page.locator(".writer > .format-bar > .toolbar-group").count();
  for (let i = 0; i < count; i++) {
    const first = page.locator(".writer > .format-bar > .toolbar-group").nth(i).locator("button").first();
    if (!(await first.count())) continue;
    await first.hover();
    await page.waitForTimeout(150);
    const m = await measure(page);
    expect(m.more, `group ${i}: no More`).toBe(0);
    near(m.bandLeft, m0.bandLeft, 0.5, `group ${i}: band left`);
    near(m.bandRight, m0.bandRight, 0.5, `group ${i}: band right`);
    near(m.paperCentre, m0.paperCentre, 0.5, `group ${i}: paper centre`);
  }
});

test("(i) switching the interface font to Futura re-measures the band", async ({ page }) => {
  await start(page);
  const system = await measure(page);
  await openSettings(page);
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByLabel("Interface font", { exact: true }).click();
  await page.getByRole("option", { name: "Futura", exact: true }).click();
  await closeSettings(page);
  await expect.poll(async () => (await page.locator(".writer > .format-bar").evaluate((el) => getComputedStyle(el).fontFamily))).toMatch(/^Futura/);
  await page.waitForTimeout(300);
  const futura = await measure(page);
  console.log("WS-2 band System", system.bandRight - system.bandLeft, "slack", system.slack, "Futura", futura.bandRight - futura.bandLeft, "slack", futura.slack);
  expectBand(futura);
});

test("(j) Focus mode with Hide the toolbar: the top bar and footer keep the band and the page stays", async ({ page }) => {
  await start(page);
  const m0 = await measure(page);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.press("ControlOrMeta+Shift+F");
  await expect(page.locator(".writer > .format-bar[data-focus-hidden]")).toHaveCount(1);
  await page.waitForTimeout(400);
  const hidden = await measure(page);
  near(hidden.topLeft, m0.topLeft, 1, "top bar left while hidden");
  near(hidden.topRight, m0.topRight, 1, "top bar right while hidden");
  near(hidden.footLeft, m0.footLeft, 1, "footer left while hidden");
  near(hidden.footRight, m0.footRight, 1, "footer right while hidden");
  near(hidden.paperCentre, m0.paperCentre, 1, "paper centre while hidden");
  await page.keyboard.press("ControlOrMeta+Alt+t");
  await expect(page.locator(".writer > .format-bar[data-toolbar-revealed]")).toHaveCount(1);
  const shown = await measure(page);
  near(shown.paperCentre, m0.paperCentre, 1, "paper centre with the bar shown");
  near(shown.bandLeft, m0.bandLeft, 1, "band left with the bar shown");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  const after = await measure(page);
  near(after.paperCentre, m0.paperCentre, 1, "paper centre after Escape");
  near(after.topLeft, m0.topLeft, 1, "top bar left after Escape");
});

// SHOTS (Decision 8): 2560 x 1415 first, then 1240 x 840, 862 x 682 and 850 x 600; light and dark, Plain and Color.
for (const palette of ["plain", "color"] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`SHOTS ${palette} ${scheme}: the band at rest, hovered, focused, with Find and the popovers; full width when narrow`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.addInitScript((p) => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: p })), palette);
      await start(page, TITLE_60);
      const shot = async (name: string) => page.screenshot({ path: testInfo.outputPath(`${name}-${palette}-${scheme}.png`) });
      // "Do the top bar, the formatting bar and the footer start and end at the same x, over the page?"
      await shot("2560-rest");
      // "Has anything moved?" (an icon hovered; then keyboard focus in the bar)
      await page.locator(".writer > .format-bar .toolbar-icon").nth(2).hover();
      await page.waitForTimeout(200);
      await shot("2560-hover");
      await page.mouse.move(5, 700);
      await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
      await page.keyboard.press("ControlOrMeta+Alt+t");
      await expect(page.locator(".writer > .format-bar :focus")).toHaveCount(1);
      await shot("2560-focus");
      await page.keyboard.press("Escape");
      // "Are the find rows in the same band, and is the page where it was?"
      await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
      await page.keyboard.press("ControlOrMeta+f");
      await page.getByRole("textbox", { name: "Find", exact: true }).fill(QUERY_60);
      await page.getByRole("button", { name: "Replace", exact: true }).click();
      await shot("2560-find-replace");
      await page.getByRole("textbox", { name: "Find", exact: true }).press("Escape");
      // "Is each popover beside its trigger and whole?"
      await page.locator(".topbar .save-status").click();
      await expect(page.getByRole("dialog", { name: "Storage health" })).toBeVisible();
      await shot("2560-saved-popover");
      await page.keyboard.press("Escape");
      await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
      await expect(page.getByRole("menu", { name: "Export" })).toBeVisible();
      await page.waitForTimeout(300);
      await shot("2560-export-popover");
      await page.keyboard.press("Escape");
      // "Are the bars full width?"
      for (const vp of [{ width: 1240, height: 840 }, { width: 862, height: 682 }, { width: 850, height: 600 }]) {
        await page.setViewportSize(vp);
        await page.waitForTimeout(400);
        await shot(`${vp.width}x${vp.height}-rest`);
      }
    });
  }
}
