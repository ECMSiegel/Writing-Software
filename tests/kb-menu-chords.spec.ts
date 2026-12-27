import { test, expect, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";

// KB-4: a shortcut with Cmd, Ctrl or Alt (here Cmd+Shift+L, switch light or dark) works while a menu is open.
// Typing a letter in an open menu still jumps to the option that starts with it; a chord does not.

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme ?? "");
const highlighted = (page: Page) =>
  page.locator('[role="listbox"] [role="option"].is-highlighted').textContent();

/** Opens a dropdown from its trigger with the keyboard, then presses the chord with the menu open. */
async function chordInMenu(page: Page, trigger: ReturnType<Page["getByRole"]>, listName: string) {
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: listName, exact: true })).toBeVisible();
  const before = await theme(page);
  const row = await highlighted(page);
  await page.keyboard.press("ControlOrMeta+Shift+L");
  await expect.poll(() => theme(page)).not.toBe(before);
  expect(await highlighted(page)).toBe(row);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("Cmd+Shift+L switches the appearance with the font family menu open and does not move its highlight", async ({ page }) => {
  await create(page, "Chord font menu");
  await setPageView(page, false);
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill("Some words.");
  await chordInMenu(page, page.getByRole("button", { name: "Font family", exact: true }), "Font family");
});
