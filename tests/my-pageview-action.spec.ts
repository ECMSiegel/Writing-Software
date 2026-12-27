import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

test.use({ viewport: { width: 1280, height: 800 } });

test("Page view shows in Settings > Shortcuts with no key", async ({ page }) => {
  await create(page, "Page view shortcuts");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  await page.getByRole("region", { name: "Shortcuts" }).getByRole("button", { name: "View", exact: true }).click();
  const row = page.getByRole("region", { name: "Shortcuts" }).locator('[data-shortcut="view.pageView"]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Page view");
  await expect(row.locator(".shortcut-chord")).not.toHaveText(/[⌘⌥⌃⇧]/);
});
