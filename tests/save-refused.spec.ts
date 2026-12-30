import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

// W7: the Mac's file commands refuse a write with plain text, not an Error. Every place says that reason.
const REFUSAL = "Permission denied (os error 13)";

test("a file that cannot be written says why", async ({ page }) => {
  await create(page, "Refused");
  await page.evaluate((refusal) => {
    HTMLAnchorElement.prototype.click = () => { throw refusal; };
  }, REFUSAL);

  const exportAs = async (format: string) => {
    await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("menuitem", { name: format }).click();
  };
  await exportAs("Plain text");
  await expect.soft(page.locator(".error-banner > span")).toHaveText(REFUSAL);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Dismiss error" }).click();
  // The complete project file says so in a notice: the writer can go on.
  await exportAs("Complete project (.pwproject)");
  await expect.soft(page.locator(".notice")).toContainText(`A copy could not be made: ${REFUSAL}`);

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "General", exact: true }).click();
  await page.getByRole("button", { name: "Copy settings to a file...", exact: true }).click();
  await expect.soft(page.getByText(`That did not work: ${REFUSAL}.`, { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  await page.getByRole("button", { name: "Save key set..." }).click();
  await expect.soft(page.getByText(`Could not save the key set: ${REFUSAL}.`, { exact: true })).toBeVisible();
});
