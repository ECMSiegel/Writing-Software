import JSZip from "jszip";
import { createHash } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";

// The writer's words arrive as they are in the file. The rules are tried one by one in src/import/importWords.test.ts
// on a stand-in parser; here the browser's own parser and decoders read the files.

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function bring(page: Page, name: string, mimeType: string, buffer: Buffer) {
  await page.goto("/");
  await page.locator("#import-writing-text").setInputFiles({ name, mimeType, buffer });
  const dialog = page.getByRole("dialog", { name: "Import writing" });
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  return page.getByRole("textbox", { name: /^Writing editor/ }).first();
}

test("a windows-1252 page with wrapped lines comes in with its letters and its spacing", async ({ page }) => {
  // In windows-1252: é E9, the curly quotes 93 94, the apostrophe 92, the dash 97, a no-break space A0.
  const html =
    '<html><head><meta http-equiv=Content-Type content="text/html; charset=windows-1252"></head>\n<body>\n' +
    "<p>\n  Caf\xe9 \x93hi\x94 \x97 it\x92s one\n<b>\ntwo\n</b>\n<i>three</i> <u>four</u>\n  wraps.\n</p>\n<p>\xa0\xa0set in</p>\n</body></html>";
  const editor = await bring(page, "old.html", "text/html", Buffer.from(html, "latin1"));
  const paragraphs = editor.locator("p");
  await expect(paragraphs.first()).toContainText("wraps.");
  // textContent, not toHaveText: that would take a line end in the text for a blank.
  expect(await paragraphs.first().textContent()).toBe("Café “hi” — it’s one two three four wraps.");
  await expect(editor.locator("strong")).toHaveText("two ");
  await expect(editor.locator("p br:not(.ProseMirror-trailingBreak)")).toHaveCount(0);
  expect(await paragraphs.nth(1).textContent()).toBe("\u00a0\u00a0set in");
});

test("a page in UTF-16 comes in, and one that names no charset keeps its words and says to check them", async ({ page }) => {
  const editor = await bring(page, "wide.html", "text/html", Buffer.from("\ufeff<p>café — it’s</p>", "utf16le"));
  await expect(editor.locator("p").first()).toHaveText("café — it’s");

  await page.goto("/");
  await page.locator("#import-writing-text").setInputFiles({ name: "bare.html", mimeType: "text/html", buffer: Buffer.from("<p>caf\xe9 it\x92s</p>", "latin1") });
  const dialog = page.getByRole("dialog", { name: "Import writing" });
  await expect(dialog.getByText("Some letters in this file may be wrong.")).toBeVisible();
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByRole("textbox", { name: /^Writing editor/ }).first().locator("p").first()).toHaveText("café it’s");
});

test("a zip brought back keeps headings, nested lists and pictures where they stood", async ({ page }) => {
  const sha = createHash("sha256").update(PNG).digest("hex");
  const picture = `assets/${sha}.png`;
  const zip = new JSZip();
  zip.file(
    "manuscript.md",
    `> ## Quoted head\n>\n> q\n\n- one\n  - one-a\n  - one-b\n- two\n\n> ![quoted](${picture})\n\n| ![celled](${picture}) | b |\n| - | - |\n| c | d |\n`,
  );
  zip.file(picture, PNG);
  const editor = await bring(page, "back.zip", "application/zip", await zip.generateAsync({ type: "nodebuffer" }));
  const whole = async () => {
    await expect(editor.locator("blockquote h2")).toHaveText("Quoted head");
    await expect(editor.locator("ul ul li")).toHaveText(["one-a", "one-b"]);
    await expect(editor.locator(":scope > ul > li")).toHaveCount(2);
    await expect(editor.locator("blockquote figure.doc-image")).toHaveCount(1);
    await expect(editor.locator("th figure.doc-image")).toHaveCount(1);
  };
  await whole();

  await page.reload();
  await page.locator(".project-row").filter({ hasText: "back" }).first().click();
  await whole();
});
