import { test, expect, type Locator, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { closeSettings, openSettings, showTuckedSidebar } from "./helpers/settings";

// SB-8: a cut section, fragment or source name in the sidebar shows whole in the shared tip (OverflowTip with
// rowFocus): at once by keyboard focus on the row (arrows move focus without opening), after a pause by pointer;
// a name that is not cut shows none.
test.use({ viewport: { width: 1240, height: 840 } });

const LONG1 = "A long section title about the committee's first report on housing";
const LONG2 = "A long section title about the committee's second report on transport";
const FRAG = "A long fragment name about the committee's third report on schools";
const SRC = "A long source title about the committee's fourth report on health";
const MS = '.sidebar-group[data-group="manuscript"]';
const FR = '.sidebar-group[data-group="fragments"]';
const RS = '.sidebar-group[data-group="research"]';

const tip = (page: Page) => page.getByRole("tooltip");
const row = (page: Page, group: string, title: string) => page.locator(`${group} .entry-main`).filter({ hasText: title });

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await setPageView(page, false);
}

async function add(page: Page, group: string, button: string, title: string) {
  await showTuckedSidebar(page);
  await page.locator(`${group} .group-heading`).hover();
  await page.getByRole("button", { name: button, exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function addSource(page: Page, title: string) {
  const items = [{
    id: "s0", type: "book", title, author: [{ family: "Committee", given: "A." }], publisher: "Press",
    "publisher-place": "Place", issued: { "date-parts": [[2001]] },
  }];
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "one.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(1);
  await page.getByRole("button", { name: "Close research", exact: true }).click();
}

/** Sections Long 1, Long 2, Notes (open), a long fragment and a long source. */
async function seed(page: Page, title: string) {
  await create(page, title);
  await add(page, MS, "New section", LONG1);
  await add(page, MS, "New section", LONG2);
  await add(page, MS, "New section", "Notes");
  await add(page, FR, "New fragment", FRAG);
  await addSource(page, SRC);
  await showTuckedSidebar(page);
  await row(page, MS, "Notes").click();
  await expect(page.locator(`${MS} .entry-row[data-open] .entry-main`)).toHaveText(/^Notes/);
}

const cut = (loc: Locator) => loc.locator("span").first().evaluate((el) => el.scrollWidth > el.clientWidth);
const title = (page: Page) => page.getByRole("button", { name: "Rename section" });
const sourceRow = (page: Page) => page.locator(`${RS} .entry-main`).filter({ hasText: /long source title/ });

test("(a) arrowing onto a cut section row shows its whole name at once, without opening it", async ({ page }) => {
  await seed(page, "Row tip keys");
  expect(await cut(row(page, MS, LONG1))).toBe(true);
  const before = await title(page).innerText();
  await page.getByPlaceholder("Find in project").focus();
  await page.keyboard.press("Tab");
  await expect(row(page, MS, "Notes")).toBeFocused();
  await expect(tip(page)).toHaveCount(0);
  await page.keyboard.press("ArrowUp");
  await expect(row(page, MS, LONG2)).toBeFocused();
  await expect(tip(page)).toHaveText(LONG2);
  const id = await tip(page).getAttribute("id");
  expect(await row(page, MS, LONG2).getAttribute("aria-describedby")).toContain(id!);
  // Nothing opened.
  await expect(page.locator(`${MS} .entry-row[data-open] .entry-main`)).toHaveText(/^Notes/);
  expect(await title(page).innerText()).toBe(before);
  await page.keyboard.press("ArrowUp");
  await expect(row(page, MS, LONG1)).toBeFocused();
  await expect(tip(page)).toHaveCount(1);
  await expect(tip(page)).toHaveText(LONG1);
});

test("(b) resting the pointer on a cut section row shows the whole name after a pause, not before", async ({ page }) => {
  await seed(page, "Row tip pointer");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await row(page, MS, LONG1).hover();
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveCount(0);
  await expect(tip(page)).toHaveText(LONG1, { timeout: 3000 });
});

test("(c) a short row shows no tip by hover or by focus", async ({ page }) => {
  await seed(page, "Row tip short");
  expect(await cut(row(page, MS, "Notes"))).toBe(false);
  await row(page, MS, "Notes").hover();
  await page.waitForTimeout(900);
  await expect(tip(page)).toHaveCount(0);
  await page.getByPlaceholder("Find in project").focus();
  await page.keyboard.press("Tab");
  await expect(row(page, MS, "Notes")).toBeFocused();
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveCount(0);
});

test("(d) a name that fits at rest but is cut once the hover or focus padding is added shows a tip", async ({ page }) => {
  await create(page, "Row tip edge");
  await add(page, MS, "New section", "Notes");
  const notes = row(page, MS, "Notes");
  const span = notes.locator("span").first();
  await page.mouse.move(900, 700);
  const rest = await span.evaluate((el) => el.clientWidth);
  await notes.hover();
  const hover = await span.evaluate((el) => el.clientWidth);
  expect(hover, "hover narrows the label").toBeLessThan(rest);
  // A title whose natural width sits between the two.
  const edge = await span.evaluate((el, [lo, hi]) => {
    const c = document.createElement("canvas").getContext("2d")!;
    c.font = getComputedStyle(el).font;
    let s = "";
    while (c.measureText(s + "n").width < hi - 1) s += "n";
    while (c.measureText(s + "i").width < hi - 1) s += "i";
    return { s, w: c.measureText(s).width, lo, hi };
  }, [hover, rest]);
  expect(edge.w).toBeGreaterThan(hover + 1);
  await add(page, MS, "New section", edge.s);
  const edgeRow = row(page, MS, edge.s);
  await page.mouse.move(900, 700);
  await expect.poll(() => cut(edgeRow)).toBe(false);
  await page.getByPlaceholder("Find in project").focus();
  await page.keyboard.press("Tab");
  for (let i = 0; i < 6 && !(await edgeRow.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("ArrowDown");
  await expect(edgeRow).toBeFocused();
  expect(await cut(edgeRow)).toBe(true);
  await expect(tip(page)).toHaveText(edge.s);
});

test("(e) Escape hides the tip, focus stays, nothing opens; a second Escape does what it does today", async ({ page }) => {
  await seed(page, "Row tip escape");
  const picked = () => page.locator(`${MS} .entry-main[aria-selected="true"]`).count();
  // Today (no tip on the row): one Escape on a focused row clears the picked rows (useClearPicksOnEscape).
  await row(page, MS, "Notes").focus();
  await page.keyboard.press("Shift+Enter");
  expect(await picked()).toBe(1);
  await page.keyboard.press("Escape");
  await expect.poll(picked).toBe(0);
  // With the tip: the first Escape only hides the tip; the second clears the picks as above.
  await page.keyboard.press("Shift+Enter");
  expect(await picked()).toBe(1);
  await page.keyboard.press("ArrowUp");
  await expect(row(page, MS, LONG2)).toBeFocused();
  await expect(tip(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(tip(page)).toHaveCount(0);
  await expect(row(page, MS, LONG2)).toBeFocused();
  expect(await picked(), "the first Escape did not clear the picks").toBe(1);
  await expect(page.locator(`${MS} .entry-row[data-open] .entry-main`)).toHaveText(/^Notes/);
  await expect(title(page)).toHaveText("Notes");
  await page.keyboard.press("Escape");
  await expect.poll(picked, "the second Escape clears the picks").toBe(0);
  await expect(row(page, MS, LONG2)).toBeFocused();
});

test("(f) a tip shows only while the title span is cut", async ({ page }) => {
  await seed(page, "Row tip invariant");
  await page.getByPlaceholder("Find in project").focus();
  await page.keyboard.press("Tab");
  for (const key of ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowDown"]) {
    await page.keyboard.press(key);
    const focused = page.locator(`${MS} .entry-main:focus`);
    if ((await focused.count()) === 0) continue;
    const isCut = await cut(focused);
    await page.waitForTimeout(300);
    expect(await tip(page).count(), `tip iff cut (${await focused.innerText()})`).toBe(isCut ? 1 : 0);
  }
});

test("(g) a cut fragment row behaves as (a) and (b)", async ({ page }) => {
  await seed(page, "Row tip fragment");
  expect(await cut(row(page, FR, FRAG))).toBe(true);
  await row(page, FR, FRAG).focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await expect(row(page, FR, FRAG)).toBeFocused();
  await expect(tip(page)).toHaveText(FRAG);
  await expect(page.locator(`${MS} .entry-row[data-open] .entry-main`)).toHaveText(/^Notes/);
  await page.keyboard.press("Escape");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await row(page, FR, FRAG).hover();
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveCount(0);
  await expect(tip(page)).toHaveText(FRAG, { timeout: 3000 });
});

test("(g2) a cut source row in the sidebar behaves as (a) and (b)", async ({ page }) => {
  await seed(page, "Row tip source");
  await showTuckedSidebar(page);
  const src = sourceRow(page);
  const text = (await src.locator("span").first().innerText()).trim();
  expect(await cut(src)).toBe(true);
  await src.focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await expect(src).toBeFocused();
  await expect(tip(page)).toHaveText(text);
  await page.keyboard.press("Escape");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await src.hover();
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveCount(0);
  await expect(tip(page)).toHaveText(text, { timeout: 3000 });
});

test("(h) after the tip hides, the list scroll, the focused row and the open section are as before", async ({ page }) => {
  await seed(page, "Row tip return");
  const list = page.locator(".sidebar-groups");
  await page.getByPlaceholder("Find in project").focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowUp");
  await expect(tip(page)).toHaveCount(1);
  const top = await list.evaluate((el) => el.scrollTop);
  await page.keyboard.press("Escape");
  await expect(tip(page)).toHaveCount(0);
  expect(await list.evaluate((el) => el.scrollTop)).toBe(top);
  await expect(row(page, MS, LONG2)).toBeFocused();
  await expect(page.locator(`${MS} .entry-row[data-open] .entry-main`)).toHaveText(/^Notes/);
});

// Pictures for the reviewer: "Can you read the whole name, and tell the two long names apart?"
const LOOKS = [["light", "Plain"], ["light", "Color"], ["dark", "Plain"], ["dark", "Color"]] as const;
test("pictures: the second long row reached by Down, and with the pointer resting on it", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  await seed(page, "Row tip pictures");
  for (const [scheme, palette] of LOOKS) {
    await page.emulateMedia({ colorScheme: scheme });
    const dialog = await openSettings(page, "Appearance");
    await dialog.getByRole("radio", { name: palette, exact: true }).or(dialog.getByRole("button", { name: palette, exact: true })).first().click();
    await closeSettings(page);
    await showTuckedSidebar(page);
    await page.getByPlaceholder("Find in project").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Home");
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
    await expect(row(page, MS, LONG2)).toBeFocused();
    await expect(tip(page)).toHaveText(LONG2);
    await page.screenshot({ path: testInfo.outputPath(`tip-${scheme}-${palette}-keys.png`) });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.move(900, 700);
    await row(page, MS, LONG2).hover();
    await expect(tip(page)).toHaveText(LONG2, { timeout: 3000 });
    await page.screenshot({ path: testInfo.outputPath(`tip-${scheme}-${palette}-pointer.png`) });
  }
});
