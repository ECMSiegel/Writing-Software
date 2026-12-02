import { test, expect } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";

test("a rebound formatting key swallows the old key", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.shortcuts", JSON.stringify({ bold: { key: "g", meta: true, shift: true } }));
  });
  const editor = await openProjectWithEntry(page, "Old key swallowed");
  await editor.selectText("opening paragraph");
  await page.keyboard.press("Meta+b");
  await expect(editor.locator("strong")).toHaveCount(0);
  await page.keyboard.press("Meta+Shift+g");
  await expect(editor.locator("strong")).toContainText("opening paragraph");
});
