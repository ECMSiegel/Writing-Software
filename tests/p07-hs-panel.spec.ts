import { expect, test } from "@playwright/test";

// HS-5: the panel's "Take snapshot" button is quiet: no fill, and it starts at the heading's left edge.
test("Take snapshot in the Snapshots panel is a plain button at the heading's left edge", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Quiet snapshot button");
  await page.getByRole("button", { name: "Save", exact: true }).click();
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

test("pictures: the Snapshots panel, light and dark, 2560 x 1415", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Quiet snapshot button");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions").getByRole("button", { name: "Take snapshot", exact: true })).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`hs5-panel-2560x1415-${scheme}.png`) });
  }
});
