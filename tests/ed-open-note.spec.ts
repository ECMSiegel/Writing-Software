import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";

// ED-16: "Open note at caret" opens the note of the footnote number next to the caret.

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1800, height: 1000 });
  await create(page, "Open note project");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page.getByLabel("Footnote 1 text").fill("Open note words");
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  return editor;
}
const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });

test("the palette's Open note at caret opens the note of the number next to the caret", async ({ page }) => {
  const editor = await setUp(page);
  await editor.click();
  await page.keyboard.press("Meta+ArrowDown");
  await expect(page.locator(".research-panel")).toHaveCount(0);
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.keyboard.type("Open note at caret");
  await expect(palette(page).getByRole("option").first()).toContainText("Open note at caret");
  await page.keyboard.press("Enter");
  // The same result as a click on the number: Research opens on that note.
  await expect(page.locator(".research-panel")).toBeVisible();
});

test("away from a footnote number the action is not offered", async ({ page }) => {
  const editor = await setUp(page);
  // Focus first and let ProseMirror's post-focus timer pass: it would put the old caret back over the new one (CI-3s1).
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.click();
  await page.keyboard.press("Meta+ArrowUp");
  // ED-16b: the browser moves the caret at once, but the editor reads it only on the next
  // selectionchange, which can come after the palette has taken focus; the editor then still
  // holds the caret beside the number. Wait until the editor itself has the caret at the start.
  await expect.poll(() => editor.evaluate((el: any) => el.editor.state.selection.from as number)).toBe(1);
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.keyboard.type("Open note at caret");
  await expect(palette(page).getByRole("option").filter({ hasText: "Open note at caret" })).toHaveCount(0);
});
