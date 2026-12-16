import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// TB-4: Bold, Italic, Underline and Strikethrough (the marks group) fold into More last, after Zoom, Paragraph
// style, Font and Size (owner default D9). At 862 x 682 the bar has folded some groups; Bold is not one of them.

for (const scheme of ["light", "dark"] as const) {
  test(`TB-4: Bold is on the bar, not in More, at 862 x 682 (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 862, height: 682 });
    await create(page, "Fold order");
    const bar = page.getByRole("toolbar", { name: "Formatting" });
    // The bar has settled when More exists: something has folded.
    const more = bar.getByRole("button", { name: "More formatting", exact: true });
    await expect(more).toBeVisible();
    for (const name of [/^Bold/, /^Italic/, /^Underline/, /^Strikethrough/]) {
      const button = bar.getByRole("button", { name }).first();
      await expect(button, String(name)).toBeVisible();
      expect(await button.evaluate((el) => !el.closest('[role="dialog"]')), `${name} is on the bar`).toBe(true);
    }
    await page.screenshot({ path: testInfo.outputPath(`fold-order-862-${scheme}.png`) });
  });
}

test("TB-4: at 2560 x 1415 nothing folds and the marks are on the bar", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "Fold order wide");
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  await expect(bar.getByRole("button", { name: /^Bold/ }).first()).toBeVisible();
  await expect(bar.getByRole("button", { name: "More formatting", exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("fold-order-2560.png") });
});

// WS-17: below about 996 px the workspace fit tucks the sidebar (WS-1), which gives the bar the whole window, and a
// window resize tucks it again. "Toggle sidebar" brings it back docked for the session (W3), so the bar is as narrow
// as these widths had it.
async function dockTuckedSidebar(page: Page) {
  await expect(page.locator(".sidebar-shell.is-overlay:not(.is-revealed)")).toHaveCount(1);
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);
}

// Marks are the last group to fold: at 520 px (a bar 250 px wide) Bold is in More; at 600 px it is still on the bar.
test("TB-4: at 520 x 800 Bold has folded into More, at 600 x 800 it is still on the bar", async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 800 });
  await create(page, "Fold last");
  await dockTuckedSidebar(page);
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  await expect(bar.getByRole("button", { name: /^Bold/ })).toHaveCount(1);
  await page.setViewportSize({ width: 520, height: 800 });
  await dockTuckedSidebar(page);
  await expect(bar.getByRole("button", { name: /^Bold/ })).toHaveCount(0);
  await bar.getByRole("button", { name: "More formatting", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "More formatting" }).getByRole("button", { name: /^Bold/ })).toBeVisible();
});
