import { test, expect } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";
import { editorCaughtUp } from "./editor-sync";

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
