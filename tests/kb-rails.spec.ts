import { test, expect, type Locator, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { closeSettings, openSettings, showTuckedSidebar } from "./helpers/settings";

// KB-15: every line rail is one Tab stop. Up and Down move between its lines, Home and End go to the ends,
// Enter opens the line's item, and Tab or Shift+Tab leave the rail from whichever line was last focused.
test.use({ viewport: { width: 1280, height: 800 } });

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await setPageView(page, false);
}

async function addSection(page: Page, title: string) {
  await showTuckedSidebar(page);
  await page.locator('.sidebar-group[data-group="manuscript"] .group-heading').hover();
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function addSources(page: Page, count: number) {
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`, type: "book", title: `Source number ${i + 1}`,
    author: [{ family: `Author${i + 1}`, given: "A." }], publisher: "Press", "publisher-place": "Place",
    issued: { "date-parts": [[2000 + i]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "few.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(count);
}

const activeIn = (rail: Locator) => rail.evaluate((r) => r.contains(document.activeElement));
const lineIndex = (rail: Locator) =>
  rail.evaluate((r) => Array.from(r.querySelectorAll(".spy-line")).indexOf(document.activeElement as Element));
const stops = (rail: Locator) =>
  rail.locator(".spy-line").evaluateAll((els) => els.filter((e) => (e as HTMLElement).tabIndex === 0).length);

/** The rail's whole keyboard story, from a line already focused by Tab. */
async function walk(page: Page, rail: Locator, count: number) {
  await expect(rail.locator(".spy-line")).toHaveCount(count);
  expect(await stops(rail)).toBe(1);
  await page.keyboard.press("Home");
  expect(await lineIndex(rail)).toBe(0);
  await page.keyboard.press("ArrowDown");
  expect(await lineIndex(rail)).toBe(1);
  await page.keyboard.press("ArrowDown");
  expect(await lineIndex(rail)).toBe(2);
  await page.keyboard.press("ArrowUp");
  expect(await lineIndex(rail)).toBe(1);
  await page.keyboard.press("End");
  expect(await lineIndex(rail)).toBe(count - 1);
  await page.keyboard.press("ArrowDown");
  expect(await lineIndex(rail)).toBe(count - 1);
  await page.keyboard.press("Home");
  expect(await lineIndex(rail)).toBe(0);
  await page.keyboard.press("ArrowDown");
  const rested = await lineIndex(rail);
  expect(rested).toBe(1);
  expect(await stops(rail)).toBe(1);
  // Tab leaves the rail forward, and Shift+Tab from there comes back to the line last focused.
  await page.keyboard.press("Tab");
  expect(await activeIn(rail)).toBe(false);
  await page.keyboard.press("Shift+Tab");
  expect(await lineIndex(rail)).toBe(rested);
  // Shift+Tab leaves it backward, and Tab comes back to the same line.
  await page.keyboard.press("Shift+Tab");
  expect(await activeIn(rail)).toBe(false);
  await page.keyboard.press("Tab");
  expect(await lineIndex(rail)).toBe(rested);
}

/** Tab (or Shift+Tab) from `start` until a line of `rail` has focus; fails if it takes more than 40 presses. */
async function tabToRail(page: Page, rail: Locator, start: Locator, key = "Tab") {
  await start.focus();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press(key);
    if (await activeIn(rail)) return;
  }
  throw new Error("Tab never reached the rail");
}

test("Manuscript rail: one Tab stop, arrows, Home and End, Enter opens the line's item", async ({ page }) => {
  await create(page, "Rail keys");
  for (const t of ["Alpha part", "Beta part", "Gamma part", "Delta part"]) await addSection(page, t);
  await showTuckedSidebar(page);
  const rail = page.locator('.sidebar-group[data-group="manuscript"] .spy-rail');
  await expect(rail.locator(".spy-line")).toHaveCount(5);
  await tabToRail(page, rail, page.locator('.sidebar-group[data-group="manuscript"] .entry-main').first());
  // Tab went through the whole rail once: it is a single stop however many lines it has.
  await walk(page, rail, 5);
  // Enter on a line opens its section: the line turns active.
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(rail.locator(".spy-line").nth(3)).toHaveAttribute("data-state", "active");
});

test("Research rail: one Tab stop, arrows, Home and End, Enter opens the source", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 380 });
  await create(page, "Research rail keys");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await addSources(page, 3);
  const rail = page.locator(".research-rail .spy-rail");
  await expect(rail.locator(".spy-line")).toHaveCount(3);
  await tabToRail(page, rail, page.locator("button.source-toggle.row").first(), "Shift+Tab");
  await expect(rail.locator(".spy-line")).toHaveCount(3);
  expect(await stops(rail)).toBe(1);
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  expect(await lineIndex(rail)).toBe(1);
  await page.keyboard.press("End");
  expect(await lineIndex(rail)).toBe(2);
  await page.keyboard.press("ArrowDown");
  expect(await lineIndex(rail)).toBe(2);
  await page.keyboard.press("Home");
  expect(await lineIndex(rail)).toBe(0);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  expect(await activeIn(rail)).toBe(false);
  await page.keyboard.press("Shift+Tab");
  expect(await lineIndex(rail)).toBe(1);
  await page.keyboard.press("Shift+Tab");
  expect(await activeIn(rail)).toBe(false);
  await page.keyboard.press("Tab");
  expect(await lineIndex(rail)).toBe(1);
  await page.keyboard.press("Enter");
  await expect(page.locator("button.source-toggle.row").nth(1)).toHaveAttribute("aria-expanded", "true");
});

// Pictures for the reviewer: the Manuscript rail with a keyboard-focused line, light and dark, Plain and Color
// (Color with Reduce Motion), at the three window sizes. Question: is the focused line magnified and the rail otherwise at rest?
const SIZES = [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }, { width: 862, height: 682 }];
for (const size of SIZES) {
  test(`pictures: a rail with a keyboard-focused line at ${size.width} x ${size.height}`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    await page.setViewportSize(size);
    await create(page, "Rail pictures");
    for (const t of ["Alpha part", "Beta part", "Gamma part", "Delta part"]) await addSection(page, t);
    const rail = page.locator('.sidebar-group[data-group="manuscript"] .spy-rail');
    for (const scheme of ["light", "dark"] as const) {
      for (const palette of ["Plain", "Color"]) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: palette === "Color" ? "reduce" : "no-preference" });
        const dialog = await openSettings(page, "Appearance");
        await dialog.getByRole("radio", { name: palette, exact: true }).or(dialog.getByRole("button", { name: palette, exact: true })).first().click();
        await closeSettings(page);
        await showTuckedSidebar(page);
        await tabToRail(page, rail, page.locator('.sidebar-group[data-group="manuscript"] .entry-main').first());
        await page.keyboard.press("Home");
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("ArrowDown");
        expect(await lineIndex(rail)).toBe(2);
        await page.screenshot({ path: testInfo.outputPath(`rail-${size.width}x${size.height}-${scheme}-${palette}.png`) });
      }
    }
  });
}
