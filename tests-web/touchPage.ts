import { expect, type Locator, type Page } from "@playwright/test";
import { create } from "../tests/pages-helpers";

// What the touch specs of T1 share.
/** The 11-inch iPad Pro (4th generation), which is the one it will be used on: lying, and upright. */
export const IPAD = { width: 1194, height: 834 };
export const UPRIGHT = { width: 834, height: 1194 };
export const isWebKit = (page: Page) => page.context().browser()!.browserType().name() === "webkit";
export const menu = (page: Page) => page.locator(".context-menu:not([data-state=closing])");
export const item = (page: Page, name: string | RegExp) => menu(page).getByRole("menuitem", { name });
export const row = (page: Page, title: string) => page.locator(".entry-row", { hasText: title });
export const sections = (page: Page) => page.locator('[data-group="manuscript"] .entry-main').allTextContents();
export const shown = (page: Page) => page.locator('[data-group="manuscript"] .entry-row.selected .entry-main').textContent();
export async function middle(where: Locator, dx = 0) {
  const box = (await where.boundingBox())!;
  return [box.x + box.width / 2 + dx, box.y + box.height / 2] as const;
}

/** Upright the sidebar has no room beside a page, so its button lays it over the page until something else is pressed. */
async function showSidebar(page: Page) {
  if (page.viewportSize()!.width >= 996) return;
  if (!(await page.locator(".sidebar-shell.is-revealed").count())) await page.getByRole("button", { name: "Toggle sidebar", exact: true }).tap();
  await expect(page.locator(".sidebar-shell.is-overlay.is-revealed .sidebar")).toBeVisible();
}

/** A project with the sections Opening, One, Two and so on; the last is open. */
export async function withSections(page: Page, titles: string[]) {
  await create(page, "Tides");
  for (const title of titles) {
    await showSidebar(page);
    await page.locator('[data-group="manuscript"] .group-heading').hover();
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(row(page, title)).toBeVisible();
  }
  await page.mouse.move(700, 600);
  await showSidebar(page);
}
/** Counts every `contextmenu` that reaches the page's own handlers, and every menu that opens. */
export const countMenus = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { asks: number; menus: number };
  w.asks = w.menus = 0;
  document.addEventListener("contextmenu", () => { w.asks++; }, true);
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) if (n instanceof Element && n.matches(".context-menu")) w.menus++;
  }).observe(document.body, { childList: true, subtree: true });
});
export const counted = (page: Page) => page.evaluate(() => {
  const { asks, menus } = window as unknown as { asks: number; menus: number };
  return { asks, menus };
});
