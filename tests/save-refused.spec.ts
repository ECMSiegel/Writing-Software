import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

// W7: the Mac's file commands refuse a write with plain text, not an Error. The words shown for it stay as they were.
const REFUSAL = "Permission denied (os error 13)";

test("a file that cannot be written says so in the same words as before", async ({ page }) => {
  await create(page, "Refused");
  await page.evaluate((refusal) => {
    HTMLAnchorElement.prototype.click = () => { throw refusal; };
  }, REFUSAL);

  for (const format of ["Plain text", "Complete project (.json)"]) {
    await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("menuitem", { name: format }).click();
    await expect.soft(page.locator(".error-banner > span")).toHaveText(REFUSAL);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Dismiss error" }).click();
  }

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "General", exact: true }).click();
  await page.getByRole("button", { name: "Save..." }).click();
  await expect.soft(page.getByText("That did not work.", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  await page.getByRole("button", { name: "Save key set..." }).click();
  await expect.soft(page.getByText("Could not save the key set.", { exact: true })).toBeVisible();
});
