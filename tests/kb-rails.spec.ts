import { test, expect, type Locator, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";
import { addSection } from "./helpers/sidebar";
import { addSources, openResearch } from "./helpers/research";

// KB-15: every line rail is one Tab stop. Up and Down move between its lines, Home and End go to the ends,
// Enter opens the line's item, and Tab or Shift+Tab leave the rail from whichever line was last focused.
test.use({ viewport: { width: 1280, height: 800 } });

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
  await setPageView(page, false);
  for (const t of ["Alpha part", "Beta part", "Gamma part", "Delta part"]) await addSection(page, t);
  await showTuckedSidebar(page);
  const rail = page.locator('.sidebar-group[data-group="manuscript"] .spy-rail');
  await expect(rail.locator(".spy-line")).toHaveCount(5);
  await tabToRail(page, rail, page.locator('.sidebar-group[data-group="manuscript"] .entry-main').first());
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
  await setPageView(page, false);
  await openResearch(page);
  await addSources(page, 3);
  const rail = page.locator(".research-rail .spy-rail");
  await expect(rail.locator(".spy-line")).toHaveCount(3);
  await tabToRail(page, rail, page.locator("button.source-toggle.row").first(), "Shift+Tab");
  await walk(page, rail, 3);
  await page.keyboard.press("Enter");
  await expect(page.locator("button.source-toggle.row").nth(1)).toHaveAttribute("aria-expanded", "true");
});
