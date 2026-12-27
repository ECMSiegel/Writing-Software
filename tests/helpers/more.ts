import { expect, type Locator, type Page } from "@playwright/test";
import { tabKey } from "./tab";

/** Every animation (More's opening, a row's drop-in) has finished, so boxes are where they rest. */
export const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0);

/** The element's box lies inside the outer element's visible box (1 px slack), so neither edge is cut. */
export const inside = async (inner: Locator, outer: Locator) => {
  const a = (await inner.boundingBox())!;
  const b = (await outer.boundingBox())!;
  return a.y >= b.y - 1 && a.y + a.height <= b.y + b.height + 1 && a.x >= b.x - 1 && a.x + a.width <= b.x + b.width + 1;
};

/** Tab from More's own frame to the row with this name, as a keyboard user does (More has no arrow keys between rows). */
export async function tabTo(page: Page, row: Locator) {
  for (let i = 0; i < 60 && !(await row.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press(tabKey(page));
  await expect(row).toBeFocused();
}
