import { expect, test, type Locator, type Page } from "@playwright/test";
import { tabKey } from "./helpers/tab";

// PJ-11: Search, Sort, New folder and Settings on the Projects page show the shared tip on keyboard focus.

const controls = [
  { label: "Search projects", find: (page: Page) => page.getByRole("button", { name: "Search projects", exact: true }) },
  { label: "Sort projects", find: (page: Page) => page.getByRole("button", { name: "Sort projects", exact: true }) },
  { label: "New folder", find: (page: Page) => page.getByRole("button", { name: "New folder", exact: true }) },
  { label: "Settings", find: (page: Page) => page.getByRole("button", { name: "Settings", exact: true }) },
];

async function tabTo(page: Page, target: Locator) {
  await page.mouse.move(5, 5);
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey(page));
  }
  throw new Error("Tab never reached the control");
}

const tip = (page: Page) => page.getByRole("tooltip");

for (const size of [{ width: 1240, height: 840 }]) {
  test(`${size.width} x ${size.height}: each toolbar control shows its tip on keyboard focus and on pointer rest`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    await expect(page.getByRole("main", { name: "Projects" })).toBeVisible();
    for (const control of controls) {
      const button = control.find(page);
      await expect(button).not.toHaveAttribute("title", /.+/);
      await tabTo(page, button);
      await expect(tip(page)).toHaveText(control.label);
      const id = await tip(page).getAttribute("id");
      await expect(button).toHaveAttribute("aria-describedby", new RegExp(id!));
      const box = (await tip(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      await page.keyboard.press("Escape");
      await expect(tip(page)).toHaveCount(0);
      await expect(button).toBeFocused();
      await expect(button).not.toHaveAttribute("aria-describedby", /.+/);
      // Pointer rest shows it too.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.mouse.move(5, 5);
      const at = (await button.boundingBox())!;
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.waitForTimeout(700);
      await expect(tip(page)).toHaveText(control.label);
      await page.mouse.move(5, 5);
      await expect(tip(page)).toHaveCount(0);
    }
  });
}

test("pictures: each tip on keyboard focus, 2560 x 1415 and 1240 x 840, light and dark", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  for (const size of [
    { width: 2560, height: 1415 },
    { width: 1240, height: 840 },
  ]) {
    await page.setViewportSize(size);
    await page.goto("/");
    await expect(page.getByRole("main", { name: "Projects" })).toBeVisible();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const control of controls) {
        const button = control.find(page);
        await tabTo(page, button);
        await expect(tip(page)).toHaveText(control.label);
        const at = (await button.boundingBox())!;
        await page.screenshot({
          path: testInfo.outputPath(`pj11-${control.label.replace(/ /g, "-")}-${size.width}x${size.height}-${scheme}.png`),
          clip: { x: Math.max(0, at.x - 220), y: Math.max(0, at.y - 20), width: Math.min(440, size.width - Math.max(0, at.x - 220)), height: 100 },
        });
        await page.keyboard.press("Escape");
      }
    }
  }
});
