import { test, expect, type Page } from "@playwright/test";
import { png } from "./helpers/docImages";
import { insertAction, toolbarControl } from "./helpers/toolbarMenus";
import { create, para, seedBlocks, setPageView } from "./pages-helpers";
import JSZip from "jszip";

async function documentXml(page: Page) {
  await page.locator(".export-menu-button").click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Word (.docx)", exact: true }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const archive = await JSZip.loadAsync(Buffer.concat(chunks));
  return archive.file("word/document.xml")!.async("string");
}

test("Shift+Enter inserts an exported page break while Cmd+Enter stays soft", async ({ page }) => {
  await create(page, "Page break keys");

  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Before the break.");
  await editor.press("End");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("After the break.");

  await expect(editor.locator(".manual-page-break")).toHaveCount(1);
  await expect(editor.locator(":scope > p")).toHaveCount(2);
  await expect(editor.locator(":scope > p").first()).toHaveText("Before the break.");
  await expect(editor.locator(":scope > p").last()).toHaveText("After the break.");

  await setPageView(page, true);
  await expect(page.getByLabel("Page count")).toContainText("of 2");

  await editor.locator(":scope > p").last().click();
  await page.keyboard.press("End");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(editor.locator(".manual-page-break")).toHaveCount(1);
  // ProseMirror appends its own caret placeholder after a break; only the
  // real hard break counts here.
  await expect(
    editor.locator("br:not(.ProseMirror-trailingBreak)"),
  ).toHaveCount(1);

  expect((await documentXml(page)).match(/<w:pageBreakBefore(?:\s[^>]*)?\/>/g) ?? []).toHaveLength(1);
});

// Page view and the exports only honour top-level page breaks, so inside a
// wrapping block (list item, block quote) Shift+Enter declines and keeps its
// soft-break behaviour, like a table cell. No break is nested in the block.
for (const [name, markdown] of [
  ["a list item", "- "],
  ["a block quote", "> "],
] as const) {
  test(`Shift+Enter in ${name} stays a soft break and page view and DOCX agree`, async ({ page }) => {
    await create(page, "Page break wrapped");

    const editor = page.getByRole("textbox", { name: "Writing editor" });
    await editor.click();
    await page.keyboard.type(`${markdown}Inside`);
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("Still inside");

    await expect(editor.locator(".manual-page-break")).toHaveCount(0);
    await expect(
      editor.locator("br:not(.ProseMirror-trailingBreak)"),
    ).toHaveCount(1);

    // The same from the Insert menu: its row is dimmed, and choosing it changes nothing.
    const breakRow = await toolbarControl(page, "Insert page break");
    await expect(breakRow).toHaveAttribute("aria-disabled", "true");
    await breakRow.click({ force: true });
    await expect(editor.locator(".manual-page-break")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await setPageView(page, true);
    await expect(page.getByLabel("Page count")).toHaveText("Section page 1 of 1");

    expect((await documentXml(page)).match(/<w:pageBreakBefore(?:\s[^>]*)?\/>/g) ?? []).toHaveLength(0);
  });
}

// Safari puts the caret at the top of a page that starts with a page break when the writing gets the keyboard back
// (KeepSelectionOnFocus in src/editor/extensions.ts).
test("on a page that starts with a page break the caret stays where it was after Escape in a picture's box", async ({ page }) => {
  await create(page, "Break first");
  await seedBlocks(page, [{ type: "pageBreak" }, para("First words."), para("Last words.")]);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.locator(":scope > p").last().click();
  await page.keyboard.press("End");
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: "dot.png", mimeType: "image/png", buffer: await png(page, "red", 2, 2) });
  await expect(page.getByRole("textbox", { name: "Image alternative text" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await page.keyboard.type(" And more.");
  await expect(editor.locator(":scope > p").last()).toHaveText("Last words. And more.");
});
