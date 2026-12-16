import { test, expect, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { editorCaughtUp } from "./editor-sync";

// ED-14: Enter on a selected picture moves the cursor into its caption box; Escape comes back with the picture still selected.

function crc(buf: Buffer) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
}
// A 400x200 two-tone PNG, big enough that the corner handles do not cover its middle.
function png() {
  const w = 400,
    h = 200;
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) rows.set(x < w / 2 ? [70, 110, 160] : [200, 150, 80], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

test.setTimeout(120_000);

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("Enter on a selected picture focuses its caption; Escape returns with the picture still selected", async ({ page }) => {
  await page.goto("/");
  await create(page, "Caption keys");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Before the picture.");
  const button = page.getByRole("button", { name: "Insert image", exact: true });
  if (!(await button.count())) await page.getByRole("button", { name: "More formatting" }).click();
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles({ name: "figure.png", mimeType: "image/png", buffer: png() });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await expect(alt).toBeVisible();
  await alt.fill("A dot");
  await alt.press("Enter");
  const figure = editor.locator("figure.doc-image");
  await expect(figure.locator("img")).toBeVisible();
  // The insert gives the editor focus back on the next frame: wait for it, or that late focus can pull the cursor out of
  // the caption box and the typing would replace the selected picture.
  await editorCaughtUp(editor);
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

test("Escape on a selected picture puts the caret right after it; Return still opens its caption", async ({ page }) => {
  await page.goto("/");
  await create(page, "Picture escape");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Before the picture.");
  const button = page.getByRole("button", { name: "Insert image", exact: true });
  if (!(await button.count())) await page.getByRole("button", { name: "More formatting" }).click();
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles({ name: "figure.png", mimeType: "image/png", buffer: png() });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await expect(alt).toBeVisible();
  await alt.fill("A dot");
  await alt.press("Enter");
  const figure = editor.locator("figure.doc-image");
  await expect(figure.locator("img")).toBeVisible();
  await editorCaughtUp(editor);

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

  // Return on a selected picture still focuses its caption box.
  await figure.locator("img").click({ position: { x: 20, y: 20 } });
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  await page.keyboard.press("Enter");
  await expect(figure.locator("input.doc-image-caption")).toBeFocused();
});
