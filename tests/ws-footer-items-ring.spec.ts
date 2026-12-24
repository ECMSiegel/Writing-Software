import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings, openList } from "./helpers/settings";

// WS-25 (0.7.0): in Settings > Writing > Footer, a row moved by Option+Up/Down keeps the keyboard ring on its checkbox,
// as a moved row of the Customise-toolbar list does (KB-1's focusByKey).

test("a Footer items row moved by Option+Up keeps focus with its keyboard ring", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.emulateMedia({ colorScheme: "light" });
  await create(page, "Footer ring");
  const settings = await openSettings(page, "Writing");
  await openList(page, "footer.items");
  const chosen = settings.locator("[data-footer-item]").filter({ has: page.locator("input:checked") });
  expect(await chosen.count(), "at least two footer items are chosen by default").toBeGreaterThanOrEqual(2);
  const id = (await chosen.nth(1).getAttribute("data-footer-item"))!;
  const input = settings.locator(`[data-footer-item="${id}"] input`);
  await input.focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(chosen.first()).toHaveAttribute("data-footer-item", id);
  await expect(input).toBeFocused();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await input.evaluate((el) => el.matches(":focus-visible")), "the moved row's checkbox shows the keyboard ring").toBe(true);
  // And back down, the same.
  await page.keyboard.press("Alt+ArrowDown");
  await expect(chosen.nth(1)).toHaveAttribute("data-footer-item", id);
  await expect(input).toBeFocused();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await input.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
});
