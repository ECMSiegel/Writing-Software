import { test, expect, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { insertAction } from "./helpers/toolbarMenus";
import { png } from "./helpers/png";
import { create } from "./pages-helpers";

// ED-14: Enter on a selected picture moves the cursor into its caption box; Escape comes back with the picture still selected.

test.setTimeout(120_000);

/** Types a line and puts a picture after it. */
async function insertPicture(page: Page) {
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Before the picture.");
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  // A 400x200 two-tone PNG, big enough that the corner handles do not cover its middle.
  await (await chooser).setFiles({ name: "figure.png", mimeType: "image/png", buffer: png(400, 200, (x) => (x < 200 ? [70, 110, 160] : [200, 150, 80])) });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await expect(alt).toBeVisible();
  await alt.fill("A dot");
  await alt.press("Enter");
  const figure = editor.locator("figure.doc-image");
  await expect(figure.locator("img")).toBeVisible();
  // The insert gives the editor focus back on the next frame: wait for it, or that late focus can pull the cursor out of
  // the caption box and the typing would replace the selected picture.
  await editorCaughtUp(editor);
  return { editor, figure };
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("Enter on a selected picture focuses its caption; Escape returns with the picture still selected", async ({ page }) => {
  await create(page, "Caption keys");
  const { editor, figure } = await insertPicture(page);
  const caption = figure.locator("input.doc-image-caption");
  const paragraphs = () => editor.locator(":scope > p").count();

  // Select the picture by clicking it.
  await figure.locator("img").click();
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  const before = await paragraphs();

  await page.keyboard.press("Enter");
  await expect(caption).toBeFocused();
  expect(await paragraphs()).toBe(before);
  await page.keyboard.type("Figure 1");
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  await expect(caption).toHaveValue("Figure 1");
  // In WebKit the editor has the focus at once, and Tiptap's focus() comes once more on the next frame: an Enter before
  // that frame had the box's focus taken back.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

  // Enter again goes back to the box.
  await page.keyboard.press("Enter");
  await expect(caption).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(editor).toBeFocused();

  // Enter in a text paragraph still makes a new paragraph.
  await editor.locator("p").first().click();
  // Enter must act on the click's caret, not on the picture still selected: wait until the editor has read the click.
  await editorCaughtUp(editor);
  expect(await editor.evaluate((el: any) => el.editor.state.selection.$head.parent.type.name)).toBe("paragraph");
  const textParagraphs = await paragraphs();
  await page.keyboard.press("Enter");
  expect(await paragraphs()).toBe(textParagraphs + 1);
});

test("an input method's own Enter and Escape stay in the caption box and in the box for the alt text", async ({ page }) => {
  await create(page, "Composed caption");
  const { figure } = await insertPicture(page);
  const composing = (box: Locator) => box.evaluate((el) => {
    for (const init of [{ key: "Enter", isComposing: true }, { key: "Enter", keyCode: 229 }, { key: "Escape", isComposing: true }])
      el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  });
  const caption = figure.locator("input.doc-image-caption");
  await caption.click();
  await caption.fill("Fig");
  await composing(caption);
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await expect(caption).toBeFocused();

  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: "second.png", mimeType: "image/png", buffer: png(40, 20, () => [70, 110, 160]) });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await alt.fill("ni");
  await composing(alt);
  await page.waitForTimeout(300);
  await expect(alt).toBeFocused();
  await expect(alt).toHaveValue("ni");
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
});

test("Escape on a selected picture puts the caret right after it", async ({ page }) => {
  await create(page, "Picture escape");
  const { editor, figure } = await insertPicture(page);

  await figure.locator("img").click();
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  const imageEnd = await editor.evaluate((el: any) => el.editor.state.selection.to);

  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await expect(figure).not.toHaveClass(/ProseMirror-selectednode/);
  const sel = await editor.evaluate((el: any) => {
    const s = el.editor.state.selection as { empty: boolean; from: number; to: number; node?: unknown; $from: { parent: { isTextblock: boolean } } };
    return { empty: s.empty, from: s.from, to: s.to, isTextblock: s.$from.parent.isTextblock, isNode: Boolean(s.node) };
  });
  expect(sel.isNode).toBe(false);
  expect(sel.isTextblock).toBe(true);
  expect(sel.empty).toBe(true);
  expect(sel.from).toBeGreaterThanOrEqual(imageEnd);
});
