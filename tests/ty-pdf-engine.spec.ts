import { test, expect, type Page } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 800 } });

async function openExport(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Engine row");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  await page.locator(".export-menu-button").click();
  const menu = page.getByRole("menu", { name: "Export" });
  await expect(menu).toBeVisible();
  await menu.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  return menu;
}

// TY-14, changed by I1 (0.8.0): the engine is chosen in Settings only. The Export popover has no row for it, a plain
// PDF export still downloads, and the Settings row reads Classic with Typst greyed out outside the Mac app.
test("the PDF engine is chosen in Settings only; PDF still downloads from Export", async ({ page }) => {
  const menu = await openExport(page);
  await expect(menu.getByLabel("PDF engine")).toHaveCount(0);
  await expect(menu.getByText("PDF engine")).toHaveCount(0);

  // Default path: choosing nothing, PDF still downloads.
  const download = page.waitForEvent("download");
  await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);

  // The engine row, in Settings > Writing > Export.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const choose = page.locator('[data-setting="export.pdfEngine"]').getByRole("button", { name: "PDF engine" });
  await expect(choose).toHaveText("Classic");
  await choose.click();
  await expect(page.getByRole("option", { name: "Typst -- needs the Mac app", exact: true })).toHaveAttribute("aria-disabled", "true");
});
