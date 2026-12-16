import { expect, test, type Page } from "@playwright/test";

const PROJECT_ID = "aacc0001-0000-4000-8000-000000000001";

async function chooseColumnMenuItem(page: Page, label: string) {
  const menu = page.getByRole("menu", { name: "Columns" });
  const rows = await menu.locator('[role="menuitem"], [role="menuitemcheckbox"]').allTextContents();
  const index = rows.findIndex((text) => text.trim() === label);
  if (index < 0) throw new Error(`Column menu item not found: ${label}`);
  await menu.press("Home");
  for (let i = 0; i < index; i++) await menu.press("ArrowDown");
  await menu.press("Enter");
}

test("Added and Status columns keep a readable gap and aligned Status values", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.goto("/");
  await page.evaluate((id) => {
    localStorage.setItem(`folio.preview.project.${id}`, JSON.stringify({
      id,
      title: "Added Status alignment",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      revision: 1,
      order: [],
      entries: [],
    }));
    localStorage.setItem("folio.preview.library", JSON.stringify({ version: 1, folders: [], placement: {}, order: {} }));
  }, PROJECT_ID);
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(1);

  await page.locator(".outline-heading.col-name").getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Add column…");
  const dialog = page.getByRole("dialog", { name: "Add column" });
  await dialog.getByRole("textbox", { name: "Column name" }).fill("Status");
  await dialog.getByRole("button", { name: "Column type", exact: true }).click();
  await page.getByRole("option", { name: "Choice", exact: true }).click();
  await dialog.getByLabel("Column choices").fill("Draft\nDone");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Status for Added Status alignment", exact: true }).click();
  await page.getByRole("option", { name: "Draft", exact: true }).click();

  const addedHeader = page.locator(".outline-heading.col-added .outline-sort-label");
  const statusHeader = page.locator('.outline-heading[data-prop] .outline-sort-label');
  const addedCell = page.locator(".project-row .outline-cell.col-added").first();
  // The inset is padding inside the cell, so a value's own control (the Status dropdown) is what starts one step in.
  const statusCell = page.locator('.project-row .outline-cell[data-prop] > *').first();
  const [addedHeaderBox, statusHeaderBox, addedCellBox, statusCellBox] = await Promise.all([
    addedHeader.boundingBox(), statusHeader.boundingBox(), addedCell.boundingBox(), statusCell.boundingBox(),
  ]);
  expect(addedHeaderBox).not.toBeNull();
  expect(statusHeaderBox).not.toBeNull();
  expect(addedCellBox).not.toBeNull();
  expect(statusCellBox).not.toBeNull();
  expect(statusHeaderBox!.x - (addedHeaderBox!.x + addedHeaderBox!.width)).toBeGreaterThanOrEqual(20);
  expect(statusCellBox!.x - (addedCellBox!.x + addedCellBox!.width)).toBeGreaterThanOrEqual(20);
  expect(Math.abs(statusHeaderBox!.x - statusCellBox!.x)).toBeLessThanOrEqual(1);

  // SHOTS: the header row and the row with a Status value. Question: is there clear space between Added and Status, and do
  // the Status label and its value start on one edge?
  for (const [width, height] of [[2560, 1415], [1240, 840]]) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height });
      await page.mouse.move(5, 5);
      await page.waitForTimeout(250);
      await page.screenshot({ path: testInfo.outputPath(`added-status-${scheme}-${width}x${height}.png`) });
    }
  }
});
