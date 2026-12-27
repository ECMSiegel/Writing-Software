import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { openSettings } from "./helpers/settings";
import { create } from "./pages-helpers";

// AR6: no command reaches the page behind Settings or another dialog, from a key or from the Mac's menu bar: one guard in
// actions/core.ts. The browser preview stands in for the menu bar: the event runs the same handler a menu click does.
test.use({ viewport: { width: 1600, height: 900 } });

const WORDS = "alpha beta gamma";
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
const menu = (page: Page, id: string) =>
  page.evaluate((detail) => void window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail })), id);
const inDialog = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('[aria-modal="true"]'));
const html = (page: Page) => editorOf(page).evaluate((el) => (el as unknown as { editor: { getHTML(): string } }).editor.getHTML());

/** The words typed, "beta" selected, the writing with the keyboard. */
async function start(page: Page) {
  await create(page, "Behind a dialog");
  const editor = editorOf(page);
  await editor.click();
  await page.keyboard.type(WORDS);
  await editorCaughtUp(editor);
  await editor.evaluate((el) => (el as unknown as { editor: { commands: { setTextSelection(r: { from: number; to: number }): void } } }).editor.commands.setTextSelection({ from: 7, to: 11 }));
  await editorCaughtUp(editor);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  return editor;
}

const FROM_MENU = ["insertTable", "insertPageBreak", "bold", "heading1", "keepAsFragment", "commentOnSelection", "edit.find", "focusToolbar",
  "focusMode", "findInProject", "commandPalette", "newSection", "snapshot", "exportDocument", "documentSetup", "toggleSidebar", "go:research"];
const KEYS = ["Meta+z", "Meta+Shift+p", "Meta+k", "Meta+Shift+n", "Meta+Alt+s", "Meta+Shift+e", "Meta+\\", "Alt+Shift+Meta+m"];

test("behind Settings no command changes the writing, takes the keyboard or opens anything", async ({ page, browserName }) => {
  const editor = await start(page);
  const before = await html(page);
  await page.keyboard.press("Meta+,");
  if (!(await page.getByRole("dialog", { name: "Settings" }).isVisible())) await menu(page, "openSettings");
  const settings = page.getByRole("dialog", { name: "Settings" });
  const search = settings.getByRole("searchbox").first();
  await expect(search).toBeFocused();
  // Undo from the menu bar asks the browser to undo in the search field. Only the Mac app (WebKit) has that menu; Chromium
  // does not announce such a step, so nothing could refuse it there.
  const fromMenu = browserName === "webkit" ? [...FROM_MENU, "edit.undo"] : FROM_MENU;
  for (const [way, id] of [...fromMenu.map((id) => ["menu", id]), ...KEYS.map((key) => ["key", key])]) {
    await (way === "menu" ? menu(page, id) : page.keyboard.press(id));
    await page.waitForTimeout(120);
    expect.soft(await inDialog(page), `${id}: the keyboard stays in Settings`).toBe(true);
    await expect.soft(page.getByRole("dialog"), `${id}: nothing opens`).toHaveCount(1);
    expect.soft(await html(page), `${id}: the writing`).toBe(before);
    await expect.soft(page.locator(".sidebar-shell"), `${id}: the sidebar`).toHaveClass(/is-pinned/);
    await expect.soft(page.locator(".find-bar, .research-aside, .setup-panel, .writer[data-focus-toolbar]"), id).toHaveCount(0);
  }
  // Closed again: the same word is still selected, with the keyboard.
  await page.keyboard.press("Escape");
  if (await settings.isVisible()) await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);
  await expect(editor).toBeFocused();
  await page.keyboard.type("two");
  await expect(editor).toHaveText("alpha two gamma");
});

test("over Settings light or dark, the zoom and Settings itself go on working, and keep the keyboard there", async ({ page }) => {
  await start(page);
  const settings = await openSettings(page);
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const zoom = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).pageLayout?.zoom ?? 100;
  });
  const [light, size] = [await theme(), await zoom()];
  await page.keyboard.press("Meta+Shift+l");
  await expect.poll(theme).not.toBe(light);
  await menu(page, "zoomIn");
  await expect.poll(zoom).toBeGreaterThan(size);
  await menu(page, "openSettings");
  await expect(settings).toHaveCount(1);
  expect(await inDialog(page)).toBe(true);
});

test("behind another dialog the palette and the search stay shut, and its half-typed words stay", async ({ page }) => {
  await start(page);
  await menu(page, "edit.replaceInProject");
  const dialog = page.getByRole("dialog", { name: "Replace in project" });
  const find = dialog.getByLabel("Find", { exact: true });
  await expect(find).toBeFocused();
  await page.keyboard.type("al");
  await page.keyboard.press("Meta+Shift+p");
  await page.waitForTimeout(120);
  await expect.soft(palette(page)).toHaveCount(0);
  await expect.soft(find).toBeFocused();
  await page.keyboard.type("pha");
  await expect(find).toHaveValue("alpha");
  await expect(dialog).toContainText("1 match in the project");
  await expect(editorOf(page)).toHaveText(WORDS);
});

test("Settings opened from the palette's own box shuts the palette, and closing Settings gives the writing back its word", async ({ page }) => {
  const editor = await start(page);
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await menu(page, "openSettings");
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings).toBeVisible();
  await expect(palette(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);
  await expect(editor).toBeFocused();
  await page.keyboard.type("two");
  await expect(editor).toHaveText("alpha two gamma");
});
