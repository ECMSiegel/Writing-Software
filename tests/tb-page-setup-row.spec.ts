import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

// 0.8.0: Page setup and the Page view button left the format bar. Document setup, Insert and the View menu have
// every row they had.
for (const width of [850, 1440, 2560])
  test(`the format bar and More hold no Page setup and no Page view button at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await create(page, `Setup removed ${width}`);
    const bar = page.getByRole("toolbar", { name: "Formatting" });
    const gone = page.getByRole("button", { name: /^(Page setup|Page view)$/ });
    await expect(gone).toHaveCount(0);
    const more = bar.getByRole("button", { name: "More formatting", exact: true });
    if (await more.isVisible()) {
      await more.click();
      await expect(page.getByRole("dialog", { name: "More formatting" })).toBeVisible();
      await expect(gone).toHaveCount(0);
    }
  });
