import { expect, test } from "@playwright/test";
import { DAMAGED, projectWithPdf } from "./helpers/pdf";

// PD-7: a damaged PDF says the file is the problem; a blocked reader still says the reader did not start.

const DAMAGED_LINE = "This PDF could not be read, so its text tools are off. The file may be damaged.";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("a damaged file says the file is the problem, not the reader", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const open = await projectWithPdf(page, "Damaged file", "damaged.pdf", DAMAGED);
  await open.click();
  const line = page.locator(".pdf-pane-loading");
  await expect(line).toHaveText(DAMAGED_LINE, { timeout: 15000 });
  await expect(line).not.toContainText("PDF reader");
  await expect(page.locator("iframe.pdf-pane-frame")).toBeAttached();
  expect(errors).toEqual([]);
});
