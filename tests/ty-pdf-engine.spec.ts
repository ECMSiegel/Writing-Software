import { test, expect, type Page } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 800 } });

async function openExport(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Engine row");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  await page.locator(".export-menu-button").click();
  const menu = page.getByRole("menu", { name: "Export" });
  await expect(menu).toBeVisible();
  await menu.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  return menu;
}

// TY-14: the Export popover has a PDF engine row (Classic by default, Typst greyed out outside the Mac app),
// it is the same setting as Settings > Writing > Export, and a plain PDF export still downloads.
test("the Export popover has a PDF engine row, the same setting as Settings", async ({ page }, testInfo) => {
  const menu = await openExport(page);
  const rows = menu.locator(".export-controls .row");
  await expect(rows.last().locator(".row-label")).toHaveText("PDF engine");
  const choose = rows.last().getByRole("button", { name: "PDF engine" });
  await expect(choose).toHaveText("Classic");
  await choose.click();
  const typst = page.getByRole("option", { name: "Typst -- needs the Mac app", exact: true });
  await expect(typst).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(choose, "Escape closed only the dropdown").toBeFocused();
  await expect(menu, "the popover is still open").toBeVisible();
  await expect(choose).toHaveText("Classic");

  // Same column as Line spacing: the engine box starts where the Line spacing box starts and is as wide.
  const spacingBox = (await menu.getByRole("button", { name: "Line spacing" }).boundingBox())!;
  const engineBox = (await choose.boundingBox())!;
  expect(Math.abs(engineBox.x - spacingBox.x), "left edge lines up with Line spacing").toBeLessThanOrEqual(1);
  expect(Math.abs(engineBox.width - spacingBox.width), "same width as Line spacing").toBeLessThanOrEqual(1);

  // Rest pictures: nothing focused, pointer away.
  await page.mouse.move(0, 0);
  await menu.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(200);
    await menu.screenshot({ path: testInfo.outputPath(`ty14-export-popover-rest-${scheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: "light" });

  // Keyboard: Tab from the row above (Section headings since RD-1, 0.7.0) reaches the engine dropdown, and Shift+Tab goes back.
  const above = menu.getByLabel("Section headings", { exact: true });
  await above.focus();
  await page.keyboard.press("Tab");
  await expect(choose, "Tab from Section headings lands on PDF engine").toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(above, "Shift+Tab goes back to Section headings").toBeFocused();
  await page.keyboard.press("Tab");
  await expect(choose).toBeFocused();
  // Arrow Down opens the list; arrow keys skip the greyed-out Typst, so Arrow Down then Enter keeps Classic.
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "Classic", exact: true })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Classic", exact: true })).toBeHidden();
  await expect(choose).toHaveText("Classic");
  // Escape closes only the dropdown.
  await expect(choose).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "Classic", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option", { name: "Classic", exact: true })).toBeHidden();
  await expect(choose, "Escape closed only the dropdown").toBeFocused();
  await expect(menu, "the popover is still open").toBeVisible();

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(200);
    await menu.screenshot({ path: testInfo.outputPath(`ty14-export-popover-${scheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: "light" });

  // Default path: choosing nothing, PDF still downloads.
  const download = page.waitForEvent("download");
  await menu.getByRole("menuitem", { name: "PDF", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);

  // Same value in Settings > Writing > Export.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await expect(page.locator('[data-setting="export.pdfEngine"]').getByRole("button", { name: "PDF engine" })).toHaveText("Classic");
});
