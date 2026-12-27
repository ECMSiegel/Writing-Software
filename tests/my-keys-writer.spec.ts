import { test, expect } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";
import { editorCaughtUp } from "./editor-sync";
import { showTuckedSidebar } from "./helpers/settings";

test("a rebound formatting key swallows the old key", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.shortcuts", JSON.stringify({ bold: { key: "g", meta: true, shift: true } }));
  });
  const editor = await openProjectWithEntry(page, "Old key swallowed");
  // The keys act on the editor's own selection: press them only once it has read the page's (CI-3s1).
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.selectText("opening paragraph");
  await editorCaughtUp(editor);
  expect(await editor.evaluate((el: any) => el.editor.state.selection.empty)).toBe(false);
  await page.keyboard.press("Meta+b");
  await expect(editor.locator("strong")).toHaveCount(0);
  await page.keyboard.press("Meta+Shift+g");
  await expect(editor.locator("strong")).toContainText("opening paragraph");
});

test("Shift+Cmd+X strikes, Shift+Cmd+M moves to Fragments, Option+Cmd+M comments", async ({ page }) => {
  const editor = await openProjectWithEntry(page, "Docs keys");
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.selectText("opening paragraph");
  await editorCaughtUp(editor);
  await page.keyboard.press("Meta+Shift+s");
  await expect(editor.locator("s")).toHaveCount(0);
  await page.keyboard.press("Meta+Shift+x");
  await expect(editor.locator("s")).toContainText("opening paragraph");
  await page.keyboard.press("Alt+Meta+m");
  await expect(page.getByLabel("Comment", { exact: true })).toBeVisible();
  await page.locator(".comment-layer").getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByLabel("Comment", { exact: true })).toHaveCount(0);
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Comments$/ }).click();
  await editor.focus();
  await editorCaughtUp(editor);
  await page.keyboard.press("Meta+Shift+m");
  await expect(editor).not.toContainText("opening paragraph");
  await expect(page.locator('[data-group="fragments"] .entry-row')).toHaveCount(1);
  // The fragment's own editor strikes with the same key, and no longer with the old one.
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await page.locator('.fragment-aside button[aria-expanded="false"]').first().click();
  const fragment = page.getByRole("textbox", { name: /^Fragment text:/ });
  await fragment.click();
  await fragment.press("Meta+a");
  await fragment.press("Meta+Shift+x"); // the words came here struck
  await expect(fragment.locator("s")).toHaveCount(0);
  await fragment.press("Meta+Shift+s");
  await expect(fragment.locator("s")).toHaveCount(0);
  await fragment.press("Meta+Shift+x");
  await expect(fragment.locator("s")).toContainText("opening paragraph");
});

test("Cmd+B given to a command of the whole app runs that command and leaves the words as they are", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.shortcuts", JSON.stringify({
    snapshot: { key: "b", meta: true }, bold: { key: "j", meta: true, shift: true },
  })));
  const editor = await openProjectWithEntry(page, "Bold key given away");
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.selectText("opening paragraph");
  await editorCaughtUp(editor);
  await page.keyboard.press("Meta+b");
  const dialog = page.getByRole("dialog", { name: "Take snapshot" });
  await expect(dialog).toBeVisible();
  await expect(editor.locator("strong")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  // The same in a fragment's own small editor.
  await editorCaughtUp(editor);
  await page.keyboard.press("Meta+Shift+m");
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await page.locator('.fragment-aside button[aria-expanded="false"]').first().click();
  const fragment = page.locator(".fragment-aside .fragment-text");
  await fragment.click();
  await fragment.press("ControlOrMeta+a");
  await editorCaughtUp(fragment);
  await page.keyboard.press("Meta+b");
  await expect(dialog).toBeVisible();
  await expect(fragment.locator("strong")).toHaveCount(0);
});

test("Shift+Cmd+X given to another command no longer strikes, and a fragment follows the writer's own key", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.shortcuts", JSON.stringify({
    snapshot: { key: "x", meta: true, shift: true }, strikethrough: { key: "j", meta: true, shift: true },
  })));
  const editor = await openProjectWithEntry(page, "Own strike key");
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.selectText("opening paragraph");
  await editorCaughtUp(editor);
  await page.keyboard.press("Meta+Shift+x");
  await expect(page.getByRole("dialog", { name: "Take snapshot" })).toBeVisible();
  await expect(editor.locator("s")).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await editorCaughtUp(editor);
  await page.keyboard.press("Meta+Shift+m");
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await page.locator('.fragment-aside button[aria-expanded="false"]').first().click();
  const fragment = page.getByRole("textbox", { name: /^Fragment text:/ });
  await fragment.click();
  await fragment.press("Meta+a");
  await fragment.press("Meta+Shift+j");
  await expect(fragment.locator("s")).toContainText("opening paragraph");
  await fragment.press("Meta+Shift+x");
  await expect(page.getByRole("dialog", { name: "Take snapshot" })).toBeVisible();
  await expect(fragment.locator("s")).toHaveCount(1);
});
