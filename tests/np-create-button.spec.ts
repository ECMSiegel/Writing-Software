import { test, expect } from "@playwright/test";

// The new-project dialog's button says "Create"; every other name dialog keeps "Save".

test("the new-project dialog's button says Create, with Cancel to its left", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const create = dialog.getByRole("button", { name: "Create", exact: true });
  await expect(create).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
  const cancelBox = await cancel.boundingBox();
  const createBox = await create.boundingBox();
  expect(cancelBox && createBox && cancelBox.x + cancelBox.width <= createBox.x).toBe(true);
});
