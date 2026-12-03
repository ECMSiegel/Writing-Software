import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

// MY60f-a (T497): Command+= and Command+- change the editor zoom with no setting changed first.
test("Command+= zooms the editor in and Command+- zooms it out", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await create(page, "Zoom keys");
  const zoom = page.getByRole("button", { name: "Editor zoom", exact: true });
  await expect(zoom).toHaveText("100%");
  await page.locator(".ProseMirror").first().click();
  await page.keyboard.press("Meta+=");
  await expect(zoom).toHaveText("125%");
  await page.keyboard.press("Meta+-");
  await expect(zoom).toHaveText("100%");
  await page.keyboard.press("Meta+-");
  await expect(zoom).toHaveText("75%");
});
