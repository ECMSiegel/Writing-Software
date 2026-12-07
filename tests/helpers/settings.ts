import { expect, type Page } from "@playwright/test";

/** Settings is one dialog, over the Projects page and over a project. Opens it from the visible Settings button. */
export async function openSettings(page: Page, tab?: string) {
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
  if (tab) await dialog.getByRole("tab", { name: tab, exact: true }).click();
  return dialog;
}

/** Closes it with the X and waits until it is gone. */
export async function closeSettings(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
