import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// KB-14: the Saved mark opens the storage health popover from the keyboard, and Escape returns focus to Saved.
async function tabUntilFocused(page: Page, locator: ReturnType<Page["locator"]>, limit = 40) {
  for (let i = 0; i < limit; i++) {
    if (await locator.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
}

test("Shift+Tab from Snapshot to Saved, Enter opens Storage health, Tab reaches Show in Finder, Escape returns focus to Saved", async ({ page }) => {
  await create(page, "Saved popover");
  const mark = page.locator(".save-status");
  await page.getByRole("button", { name: "Snapshot", exact: true }).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(mark).toBeFocused();
  await page.keyboard.press("Enter");
  const popover = page.getByRole("dialog", { name: "Storage health" });
  await expect(popover).toBeVisible();
  await tabUntilFocused(page, popover.getByRole("button", { name: "Show in Finder", exact: true }));
  await expect(popover.getByRole("button", { name: "Show in Finder", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
  await expect(mark).toBeFocused();
});
