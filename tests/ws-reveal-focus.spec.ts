import { test, expect, type Page } from "@playwright/test";
import { create, settle } from "./pages-helpers";

// WS-27 (0.7.0, from WS-19 #5447): showing the tucked or unpinned sidebar by keyboard ("Show sidebar", Enter)
// moves focus into it (its pin button), so Escape can dismiss it.

const focusInSidebar = (page: Page) => page.evaluate(() => !!document.activeElement?.closest(".sidebar"));

test("Show sidebar by keyboard moves focus into the sidebar (unpinned at 1600 x 900)", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await create(page, "WS-27 reveal");
  await settle(page);
  // The pointer rests over the page, never over the sidebar's strip (a hover would reveal it).
  await page.mouse.move(1000, 400);
  await page.getByRole("button", { name: "Toggle sidebar" }).focus();
  await page.keyboard.press("Enter");
  await settle(page);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await expect(page.locator(".sidebar-shell")).not.toHaveClass(/is-revealed/);
  await page.getByRole("button", { name: "Show sidebar" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".sidebar")).toBeVisible();
  await expect.poll(() => focusInSidebar(page), { timeout: 2000 }).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator(".sidebar")).toBeHidden();
});
