import { expect, test, type Page } from "@playwright/test";
import { create, togglePageView } from "./pages-helpers";

// MN-10 (ledger MN-b, MN-e): the Mac menu shows check marks beside Page view and Focus mode. The browser preview has
// no Mac menu, so this spec checks what makes the marks follow: every change of Page view or Focus mode, whichever way
// it was made, sends the in-page event "personal-word:menu-refresh" that asks the menu to rebuild. The marks
// themselves are in the menu model (src/actions/menuModel.test.ts, "The View menu's check marks (MN-10)").

const REFRESH = "personal-word:menu-refresh";
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const paged = (page: Page) => page.locator(".editor-viewport.is-paged");

/** Starts counting the refresh events from now. */
async function listen(page: Page) {
  await page.evaluate((name) => {
    const w = window as unknown as { mnRefreshes: number };
    w.mnRefreshes = 0;
    document.addEventListener(name, () => { w.mnRefreshes += 1; });
  }, REFRESH);
}
const refreshes = (page: Page) => page.evaluate(() => (window as unknown as { mnRefreshes: number }).mnRefreshes);
async function reset(page: Page) {
  await page.evaluate(() => { (window as unknown as { mnRefreshes: number }).mnRefreshes = 0; });
}

test("MN-10: Page view from the command palette, there and back, asks the menu to rebuild each time", async ({ page }) => {
  await create(page, "Menu refresh");
  await expect(editor(page)).toBeVisible();
  const before = await paged(page).count();
  await listen(page);
  await togglePageView(page);
  await expect(paged(page)).toHaveCount(1 - before);
  await expect.poll(() => refreshes(page)).toBeGreaterThan(0);
  await reset(page);
  await togglePageView(page);
  await expect(paged(page)).toHaveCount(before);
  await expect.poll(() => refreshes(page)).toBeGreaterThan(0);
});

test("MN-10: Page view chosen from the (preview) menu and Focus mode by its key both ask the menu to rebuild", async ({ page }) => {
  await create(page, "Menu refresh keys");
  await expect(editor(page)).toBeVisible();
  const before = await paged(page).count();
  await listen(page);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "view.pageView" })));
  await expect(paged(page)).toHaveCount(1 - before);
  await expect.poll(() => refreshes(page)).toBeGreaterThan(0);
  await reset(page);
  // Focus mode on and off by its key (Shift+Cmd+F), from the text.
  await editor(page).click();
  await editor(page).press("ControlOrMeta+Shift+F");
  await expect(page.locator(".writer[data-focus-toolbar]")).toHaveCount(1);
  await expect.poll(() => refreshes(page)).toBeGreaterThan(0);
  await reset(page);
  await editor(page).press("ControlOrMeta+Shift+F");
  await expect(page.locator(".writer[data-focus-toolbar]")).toHaveCount(0);
  await expect.poll(() => refreshes(page)).toBeGreaterThan(0);
});

test("MN-10 reach: the command palette row \"Go to formatting bar\" moves focus into the bar", async ({ page }) => {
  await create(page, "Go to bar");
  await editor(page).click();
  await page.keyboard.press("Meta+Shift+p");
  const search = page.getByRole("combobox", { name: "Search commands" });
  await expect(search).toBeFocused();
  await search.fill("Go to formatting bar");
  const row = page.getByRole("dialog", { name: "Command palette" }).getByRole("option").filter({ hasText: "Go to formatting bar" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("⌥⌘T");
  await page.keyboard.press("Enter");
  await expect(page.locator(".format-bar :focus")).toHaveCount(1);
});
