import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

// HS-5: the panel's "Take snapshot" button is quiet: no fill, and it starts at the heading's left edge.
test("Take snapshot in the Snapshots panel is a plain button at the heading's left edge", async ({ page }) => {
  await create(page, "Quiet snapshot button");
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  const panel = page.locator(".versions");
  const button = panel.getByRole("button", { name: "Take snapshot", exact: true });
  await expect(button).toBeVisible();
  const bg = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(["rgba(0, 0, 0, 0)", "transparent"]).toContain(bg);
  const heading = await panel.locator(".panel-title").boundingBox();
  const box = await button.boundingBox();
  expect(Math.abs(box!.x - heading!.x)).toBeLessThanOrEqual(1);
});
