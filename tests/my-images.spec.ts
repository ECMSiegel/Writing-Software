import { test, expect, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { mkdirSync } from "node:fs";
import { setZoom, settle } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";

// MY29: a selected image shows corner handles that set its width (never wider than the text
// column), and an optional caption sits under it and is edited in place.

const SHOTS = "node_modules/.cache/personal-word-beta/MY29-shots";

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
// A 400x200 two-tone PNG, so the picture has a real size and ratio.
function png() {
  const w = 400,
    h = 200;
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      rows.set(x < w / 2 ? [70, 110, 160] : [200, 150, 80], o);
    }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

async function insertImage(page: Page) {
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
  await alt.fill("Two colours");
  await alt.press("Enter");
  const figure = editor.locator("figure.doc-image");
  await expect(figure.locator("img")).toBeVisible();
  return { editor, figure };
}

const imageAttrs = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector(".ProseMirror") as any;
    let attrs: any;
    el.editor.state.doc.descendants((n: any) => {
      if (n.type.name === "image") attrs = { ...n.attrs };
      return true;
    });
    return attrs;
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("corner handles set the width, the height follows, and it never passes the text column", async ({ page }) => {
  await page.goto("/");
  await create(page, "Image resize");
  const { editor, figure } = await insertImage(page);
  const img = figure.locator("img");
  // Insert sets the picture's own size (400 px here) and no caption.
  expect((await imageAttrs(page)).width).toBe(400);

  // Handles are hidden until the image is selected.
  await editor.locator("p").first().click();
  await expect(figure.locator(".doc-image-handle").first()).toBeHidden();
  await img.click();
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  await expect(figure.locator(".doc-image-handle")).toHaveCount(4);
  await expect(figure.locator(".doc-image-handle").first()).toBeVisible();

  const before = (await img.boundingBox())!;
  const se = figure.locator(".doc-image-handle-se");
  const box = (await se.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 40, box.y + 5, { steps: 6 });
  await page.mouse.up();
  const smaller = (await img.boundingBox())!;
  expect(smaller.width).toBeLessThan(before.width - 40);
  expect(smaller.width / smaller.height).toBeCloseTo(2, 1);
  const attrs = await imageAttrs(page);
  expect(attrs.width).toBe(Math.round(smaller.width));
  expect(attrs.height).toBeNull();

  // Far past the column: clamped to the text column.
  await img.click();
  const se2 = (await figure.locator(".doc-image-handle-se").boundingBox())!;
  await page.mouse.move(se2.x + se2.width / 2, se2.y + se2.height / 2);
  await page.mouse.down();
  await page.mouse.move(se2.x + 1200, se2.y, { steps: 8 });
  await page.mouse.up();
  const column = (await editor.boundingBox())!;
  const wide = (await img.boundingBox())!;
  expect(wide.width).toBeLessThanOrEqual(column.width + 0.5);
  expect((await imageAttrs(page)).width).toBeLessThanOrEqual(Math.round(column.width));
});

test("a caption is typed under the image, saved, and survives a reload", async ({ page }) => {
  await page.goto("/");
  await create(page, "Image caption");
  const { editor, figure } = await insertImage(page);
  const caption = figure.locator("input.doc-image-caption");
  await editor.locator("p").first().click();
  await expect(caption).toBeHidden();
  expect((await imageAttrs(page)).caption).toBeNull();

  await figure.locator("img").click();
  await expect(caption).toBeVisible();
  await caption.click();
  await caption.pressSequentially("Figure 1 -- two colours");
  expect((await imageAttrs(page)).caption).toBe("Figure 1 -- two colours");
  await caption.press("Enter");
  await expect(editor).toBeFocused();
  await expect(page.locator(".save-status")).toHaveText("Saved");

  // Still shown when the image is not selected.
  await editor.locator("p").first().click();
  await expect(figure).not.toHaveClass(/ProseMirror-selectednode/);
  await expect(caption).toBeVisible();
  await expect(caption).toHaveValue("Figure 1 -- two colours");

  await page.reload();
  const again = page.getByRole("textbox", { name: "Writing editor", exact: true }).locator("figure.doc-image");
  await expect(again.locator("input.doc-image-caption")).toHaveValue("Figure 1 -- two colours");

  // Emptying it stores null again.
  await again.locator("img").click();
  const box = again.locator("input.doc-image-caption");
  await box.fill("");
  expect((await imageAttrs(page)).caption).toBeNull();
});

test("at 150 percent zoom a drag saves the unzoomed width, which shows at that width at 100 percent", async ({ page }) => {
  await page.goto("/");
  await create(page, "Image zoom");
  const { figure } = await insertImage(page);
  const img = figure.locator("img");
  await setZoom(page, 150);
  await settle(page);
  await img.click();
  const se = (await figure.locator(".doc-image-handle-se").boundingBox())!;
  await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
  await page.mouse.down();
  await page.mouse.move(se.x - 60, se.y, { steps: 6 });
  await page.mouse.up();
  const attrs = await imageAttrs(page);
  const unzoomed = await img.evaluate((el: HTMLImageElement) => el.offsetWidth);
  expect(attrs.width).toBe(unzoomed);
  expect(attrs.width).toBeLessThan(400);
  const drawn = (await img.boundingBox())!;
  expect(drawn.width).toBeGreaterThan(attrs.width * 1.2); // really zoomed, so the saved width is not the drawn one
  await setZoom(page, 100);
  await settle(page);
  expect((await img.boundingBox())!.width).toBeCloseTo(attrs.width, 0);
});

test("Shift+Left and Shift+Right resize a selected picture by 10 percent of the column, and leave text selection alone", async ({ page }) => {
  await page.goto("/");
  await create(page, "Image keys");
  const { editor, figure } = await insertImage(page);
  const img = figure.locator("img");
  const column = await editor.evaluate((el: HTMLElement) => el.offsetWidth);
  const step = column * 0.1;
  await img.click();
  await page.keyboard.press("Shift+ArrowRight");
  let attrs = await imageAttrs(page);
  let expected = Math.round(400 + step);
  expect(attrs.width).toBe(expected);
  expect(attrs.height).toBeNull();
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  expected = Math.round(Math.round(expected - step) - step);
  expect((await imageAttrs(page)).width).toBe(expected);
  for (let i = 0; i < 12; i++) await page.keyboard.press("Shift+ArrowRight");
  expect((await imageAttrs(page)).width).toBeLessThanOrEqual(column);

  // Typing in the caption box moves the caption's own selection, not the picture.
  const widthBefore = (await imageAttrs(page)).width;
  const caption = figure.locator("input.doc-image-caption");
  await caption.click();
  await caption.pressSequentially("abc");
  await page.keyboard.press("Shift+ArrowLeft");
  expect((await imageAttrs(page)).width).toBe(widthBefore);

  // With the cursor in text, Shift+Arrow still selects text.
  // CI-3s2: until the editor has read the click's caret it still holds the picture, and Shift+Arrow resizes it.
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.locator("p").first().click();
  await editorCaughtUp(editor);
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+ArrowLeft");
  expect(await page.evaluate(() => String(window.getSelection()))).toBe(".");
  expect((await imageAttrs(page)).width).toBe(widthBefore);
});

test("screenshots: selected image with handles and a caption, light and dark", async ({ page }) => {
  mkdirSync(SHOTS, { recursive: true });
  await page.goto("/");
  await create(page, "Image shots");
  const { editor, figure } = await insertImage(page);
  // CI-3s6: inserting gives the editor focus a frame later (Tiptap's focus()); a click on the picture before that lost
  // its selection, so the caption box never showed.
  await editorCaughtUp(editor);
  await figure.locator("img").click();
  const caption = figure.locator("input.doc-image-caption");
  await caption.click();
  await caption.pressSequentially("Figure 1 -- two colours");
  await figure.locator("img").click();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: `${SHOTS}/image-selected-${scheme}.png` });
  }
});
