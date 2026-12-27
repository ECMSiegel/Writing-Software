import { test, expect, type Page } from "@playwright/test";
import { create, dense, seedBlocks, setZoom, settle } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";
import { insertAction } from "./helpers/toolbarMenus";
import { png } from "./helpers/png";

// MY29: a selected image shows corner handles that set its width (never wider than the text
// column), and an optional caption sits under it and is edited in place.

// A 400x200 two-tone PNG, so the picture has a real size and ratio.
const TWO_TONE = png(400, 200, (x) => (x < 200 ? [70, 110, 160] : [200, 150, 80]));

async function insertImage(page: Page) {
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Before the picture.");
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: "figure.png", mimeType: "image/png", buffer: TWO_TONE });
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

test("Enter twice while a picture is still going in adds it once, and Cancel then calls it off", async ({ page }) => {
  await create(page, "Image twice");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Before the picture.");
  // At the start of the line a second insert stands beside the first; at its end it would take its place.
  for (let i = 0; i < "Before the picture.".length; i++) await page.keyboard.press("ArrowLeft");
  const alt = page.locator('input[aria-label="Image alternative text"]');
  const choose = async () => {
    const chooser = page.waitForEvent("filechooser");
    await insertAction(page, "Insert image");
    await (await chooser).setFiles({ name: "figure.png", mimeType: "image/png", buffer: TWO_TONE });
    await expect(alt).toBeVisible();
  };
  const pictures = editor.locator("figure.doc-image");

  await choose();
  // Two Enters in one task: the second comes while the first is still storing the file.
  await alt.evaluate((el) => {
    for (let i = 0; i < 2; i++) el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  await expect(alt).toBeHidden();
  await page.waitForTimeout(500);
  await expect(pictures).toHaveCount(1);

  await editor.locator("p").last().click();
  await choose();
  await alt.evaluate((el) => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const cancel = [...document.querySelectorAll("button")].find((button) => button.textContent === "Cancel")!;
    cancel.click();
  });
  await expect(alt).toBeHidden();
  await page.waitForTimeout(500);
  await expect(pictures).toHaveCount(1);
});

test("words picked out while a picture is still going in stay: the picture comes after them", async ({ page }) => {
  await create(page, "Image late");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("ABCDE");
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: "figure.png", mimeType: "image/png", buffer: TWO_TONE });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await expect(alt).toBeVisible();
  // In one task: Enter starts storing the file, then BCD is selected.
  await alt.evaluate((el) => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    (document.querySelector(".ProseMirror") as any).editor.commands.setTextSelection({ from: 2, to: 5 });
  });
  await expect(editor.locator("figure.doc-image")).toHaveCount(1);
  expect(await page.evaluate(() => {
    const out: string[] = [];
    (document.querySelector(".ProseMirror") as any).editor.state.doc.forEach((n: any) => out.push(n.type.name === "image" ? "picture" : n.textContent));
    return out;
  })).toEqual(["ABCD", "picture", "E"]);
});

test("a caption is typed under the image, saved, and survives a reload", async ({ page }) => {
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

const LONG_IMAGE_NAME = `${"a".repeat(76)}.png`;

for (const size of [
  { width: 1240, height: 840 },
] as const) {
  test(`alt text popover keeps scrollTop still, fits placeholder, and ellipsizes long file name at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await create(page, `Image alt ${size.width}`);
    await seedBlocks(page, dense(45));

    const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
    await expect(editor).toBeVisible();
    await settle(page);

    const scroller = page.locator(".writer-scroll").first();
    await scroller.evaluate((el) => { el.scrollTop = 0; });
    const p2 = editor.locator("p").nth(1);
    const p1Text = await editor.locator("p").nth(0).innerText();
    const p2Text = await p2.innerText();
    await p2.click();
    // The picture goes in at the caret and splits a paragraph there, so the caret sits at the paragraph's end.
    await p2.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
    });
    await editorCaughtUp(editor);
    const scrollBefore = await scroller.evaluate((el) => el.scrollTop);

    const fileInput = page.locator('.format-bar input[type="file"][accept*="image"]');
    await fileInput.setInputFiles({ name: LONG_IMAGE_NAME, mimeType: "image/png", buffer: TWO_TONE });

    const alt = page.getByRole("textbox", { name: "Image alternative text" });
    await expect(alt).toBeVisible();

    const scrollAfterOpen = await scroller.evaluate((el) => el.scrollTop);
    expect(Math.abs(scrollAfterOpen - scrollBefore)).toBeLessThanOrEqual(2);

    const metrics = await alt.evaluate((el) => {
      const input = el as HTMLInputElement;
      const cs = getComputedStyle(input);
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d")!;
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const textWidth = ctx.measureText(input.placeholder).width;
      const contentWidth = input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const titleEl = input.closest(".toolbar-popover-body")?.querySelector(".toolbar-field-title") as HTMLElement | null;
      const titleCs = titleEl ? getComputedStyle(titleEl) : null;
      return {
        textWidth,
        contentWidth,
        titleOverflow: titleCs?.textOverflow ?? "",
        titleWhiteSpace: titleCs?.whiteSpace ?? "",
        titleScrollWidth: titleEl?.scrollWidth ?? 0,
        titleClientWidth: titleEl?.clientWidth ?? 0,
        titleHeight: titleEl?.getBoundingClientRect().height ?? 0,
        titleLineHeight: titleCs ? parseFloat(titleCs.lineHeight) || parseFloat(titleCs.fontSize) * 1.4 : 0,
      };
    });
    expect(metrics.textWidth).toBeLessThanOrEqual(metrics.contentWidth);
    expect(metrics.titleOverflow).toBe("ellipsis");
    expect(metrics.titleWhiteSpace).toBe("nowrap");
    expect(metrics.titleScrollWidth).toBeGreaterThan(metrics.titleClientWidth);
    expect(metrics.titleHeight).toBeLessThanOrEqual(metrics.titleLineHeight * 1.5);

    await alt.fill("A blue field at dusk");
    await page.getByRole("dialog", { name: "Image alternative text" }).getByRole("button", { name: "Insert", exact: true }).click();
    const img = editor.locator("figure.doc-image img");
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute("alt", "A blue field at dusk");

    const scrollAfterInsert = await scroller.evaluate((el) => el.scrollTop);
    expect(Math.abs(scrollAfterInsert - scrollBefore)).toBeLessThanOrEqual(2);
    await expect(editor.locator("p").nth(0)).toHaveText(p1Text);
    await expect(editor.locator("p").nth(1)).toHaveText(p2Text);
  });
}

/** A small JPEG drawn in the page, so the picture is a real JPEG with its own bytes. */
async function blueJpeg(page: Page) {
  const b64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#2a5db0";
    ctx.fillRect(0, 0, 240, 160);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  return Buffer.from(b64, "base64");
}

/** FX-21: a JPEG with alt "Old" and the caption "A blue field", selected in the text. */
async function selectedBlueJpeg(page: Page, title: string) {
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Before the picture.");
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: "blue.jpg", mimeType: "image/jpeg", buffer: await blueJpeg(page) });
  const alt = page.getByRole("textbox", { name: "Image alternative text" });
  await alt.fill("Old");
  await alt.press("Enter");
  const figure = editor.locator("figure.doc-image");
  await expect(figure.locator("img")).toHaveAttribute("alt", "Old");
  await editorCaughtUp(editor);
  await figure.locator("img").click();
  const caption = figure.locator("input.doc-image-caption");
  await caption.click();
  await caption.pressSequentially("A blue field");
  await figure.locator("img").click();
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  return { editor, figure, alt };
}



/** The alt text of the picture in the saved project (browser preview storage). */
const savedAlt = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
    if (!key) return null;
    let alt: string | null = null;
    const walk = (node: any) => {
      if (node?.type === "image") alt = node.attrs?.alt ?? null;
      node?.content?.forEach(walk);
    };
    for (const entry of JSON.parse(localStorage.getItem(key)!).entries) walk(entry.content);
    return alt;
  });

async function runEditAltText(page: Page) {
  // Closing the description field gives the editor the focus back on the next frame; pressed before that, the palette loses it.
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeFocused();
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  await page.keyboard.type("edit alt");
  await expect(palette.getByRole("option").first()).toContainText("Edit alt text...");
  await page.keyboard.press("Enter");
}

test("Edit alt text... from the palette changes the alt of the selected picture, one undo step, Escape changes nothing", async ({ page }) => {
  const { editor, figure, alt } = await selectedBlueJpeg(page, "Edit alt text");
  const img = figure.locator("img");

  await runEditAltText(page);
  await expect(alt).toBeVisible();
  await expect(alt).toHaveValue("Old");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  await alt.fill("New");
  await alt.press("Enter");
  await expect(alt).toHaveCount(0);
  await expect(img).toHaveAttribute("alt", "New");
  expect((await imageAttrs(page)).caption).toBe("A blue field");
  await expect(editor).toBeFocused();
  // Undo goes to the editor's own history once the change has reached the project (until then the project's own undo, which
  // holds the picture's insertion, would take the key).
  await expect.poll(() => savedAlt(page)).toBe("New");

  await page.keyboard.press("Meta+z");
  await expect(img).toHaveAttribute("alt", "Old");
  await expect(editor).toContainText("Before the picture.");
  await expect(figure.locator("input.doc-image-caption")).toHaveValue("A blue field");
  await page.keyboard.press("Meta+Shift+z");
  await expect(img).toHaveAttribute("alt", "New");
  await expect.poll(() => savedAlt(page)).toBe("New");

  // A second opening shows the new text; Escape changes nothing.
  await runEditAltText(page);
  await expect(alt).toHaveValue("New");
  await alt.fill("Never saved");
  await alt.press("Escape");
  await expect(alt).toHaveCount(0);
  await expect(img).toHaveAttribute("alt", "New");
  await expect(editor).toBeFocused();
});

test("Edit alt text...: the text before the picture deleted while the box is open, Save closes it and writes nowhere", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { editor, figure, alt } = await selectedBlueJpeg(page, "Edit alt of a moved picture");
  await runEditAltText(page);
  await alt.fill("New");
  await editor.getByText("Before the picture.").click({ clickCount: 3 });
  await editorCaughtUp(editor);
  await page.keyboard.press("Backspace");
  await expect(editor).not.toContainText("Before the picture.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(alt).toHaveCount(0);
  await expect(figure.locator("img")).toHaveAttribute("alt", "Old");
  expect(errors).toEqual([]);
});

test("Edit alt text... is not offered unless a picture is selected", async ({ page }) => {
  await create(page, "No alt without a picture");
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  await page.keyboard.type("edit alt");
  await expect(palette.getByRole("option").filter({ hasText: "Edit alt text" })).toHaveCount(0);
});

// K1 freed room on the bar so Insert stays visible at 850 px; at 700 px it folds into More.
test("Edit alt text... with Insert folded into More (700 x 600): the popover shows in More and Save changes the alt", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  const { editor, figure, alt } = await selectedBlueJpeg(page, "Edit alt folded");
  const img = figure.locator("img");
  const more = page.getByRole("dialog", { name: "More formatting" });
  // The point of this case: Insert is not on the bar, it is folded into More.
  await expect(more).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Insert( image)?$/ })).toHaveCount(0);

  // In WebKit the picture can lose its selection when the box closes (ed-caption-keys.spec.ts tests that): select it again.
  const selectAgain = async () => {
    await figure.locator("img").click();
    await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  };

  await runEditAltText(page);
  await expect(alt).toBeVisible();
  await expect(alt).toBeFocused();
  await expect(alt).toHaveValue("Old");
  await expect(more).toBeVisible();
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  await alt.fill("New");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(alt).toHaveCount(0);
  await expect(more).toHaveCount(0);
  await expect(img).toHaveAttribute("alt", "New");
  await expect(editor).toBeFocused();

  // The Escape that drops an input method's suggestion closes neither.
  await selectAgain();
  await runEditAltText(page);
  await alt.fill("ni");
  await alt.evaluate((el) => { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true, cancelable: true })); });
  await page.waitForTimeout(300);
  await expect(alt).toHaveValue("ni");
  await expect(more).toBeVisible();
  await alt.press("Escape");
  await expect(alt).toHaveCount(0);

  // Escape closes the popover and More, and changes nothing.
  await selectAgain();
  await runEditAltText(page);
  await expect(alt).toHaveValue("New");
  await alt.fill("Never saved");
  await alt.press("Escape");
  await expect(alt).toHaveCount(0);
  await expect(more).toHaveCount(0);
  await expect(img).toHaveAttribute("alt", "New");

  // Closing More by a click in the text ends the edit: the popover does not come back the next time More opens.
  await selectAgain();
  await runEditAltText(page);
  await expect(alt).toBeVisible();
  // At 700 x 600 the open More popover overlaps the middle of the first paragraph; click the visible part of the editor beside More.
  const moreBox = await more.boundingBox();
  const edBox = await editor.boundingBox();
  expect(moreBox && edBox).toBeTruthy();
  const clickX = moreBox!.x > edBox!.x + 30 ? edBox!.x + 12 : edBox!.x + edBox!.width - 12;
  const clickY = moreBox!.y + Math.min(20, moreBox!.height / 2);
  await page.mouse.click(clickX, clickY);
  await expect(more).toHaveCount(0);
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await expect(more).toBeVisible();
  await expect(alt).toHaveCount(0);
  await expect(img).toHaveAttribute("alt", "New");
});

// AR6: the box belonged to the Insert group, which the writer can switch off.
for (const size of [{ width: 1440, height: 900 }])
  test(`Edit alt text... with the Insert group switched off (${size.width} x ${size.height}): the box opens under the bar and Save changes the alt`, async ({ page }) => {
    await page.setViewportSize(size);
    const { editor, figure, alt } = await selectedBlueJpeg(page, "Edit alt without Insert");
    await expect.poll(() => savedAlt(page)).toBe("Old");
    await page.evaluate(() => {
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), "toolbar.hidden": ["insert"] }));
    });
    await page.reload();
    await expect(page.locator(".format-bar")).toBeVisible();
    await expect(page.locator(".format-bar").getByRole("button", { name: "Insert", exact: true })).toHaveCount(0);
    const img = figure.locator("img");
    await editor.focus();
    await editorCaughtUp(editor);
    await img.click();
    await expect(figure).toHaveClass(/ProseMirror-selectednode/);

    await runEditAltText(page);
    await expect(alt).toBeFocused();
    await expect(alt).toHaveValue("Old");
    await settle(page);
    const box = (await page.getByRole("dialog", { name: "Image alternative text" }).boundingBox())!;
    const bar = (await page.locator(".format-bar").boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height - 8);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    await alt.fill("New");
    await alt.press("Enter");
    await expect(alt).toHaveCount(0);
    await expect(img).toHaveAttribute("alt", "New");
    await expect(editor).toBeFocused();

    await runEditAltText(page);
    await expect(alt).toHaveValue("New");
    await alt.fill("Never saved");
    await alt.press("Escape");
    await expect(alt).toHaveCount(0);
    await expect(img).toHaveAttribute("alt", "New");
    await expect(editor).toBeFocused();
  });

test("Edit alt text... in Focus mode with the toolbar hidden: the bar shows, the popover opens and Save changes the alt", async ({ page }) => {
  const { editor, figure, alt } = await selectedBlueJpeg(page, "Edit alt focus");
  const img = figure.locator("img");
  const focusButton = page.getByRole("button", { name: "Focus mode", exact: true });
  if (!(await focusButton.isVisible().catch(() => false))) await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await focusButton.click();
  const bar = page.locator(".writer > .format-bar[data-focus-hidden]").first();
  // The Focus mode button kept the keyboard focus: give it back to the editor before selecting the picture.
  await editor.focus();
  await editorCaughtUp(editor);
  await img.click();
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  await expect(bar).toHaveCSS("opacity", "0");

  await runEditAltText(page);
  await expect(alt).toBeFocused();
  await expect(alt).toHaveValue("Old");
  await expect(bar).toHaveCSS("opacity", "1");
  await alt.fill("Seen in focus");
  await alt.press("Enter");
  await expect(alt).toHaveCount(0);
  await expect(img).toHaveAttribute("alt", "Seen in focus");
});

test("Edit alt text... stays on the picture it was opened for: a click on a second picture, then Save, leaves the second unchanged", async ({ page }) => {
  const { editor, alt } = await selectedBlueJpeg(page, "Edit alt two pictures");
  // A second picture, alt "Second", after the first.
  await editor.locator("p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Between the pictures.");
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: "blue2.jpg", mimeType: "image/jpeg", buffer: await blueJpeg(page) });
  await alt.fill("Second");
  await alt.press("Enter");
  const figures = editor.locator("figure.doc-image");
  await expect(figures).toHaveCount(2);
  await expect(editor.locator('figure.doc-image img[alt="Second"]')).toHaveCount(1);
  const s = await figures.evaluateAll((els) => els.findIndex((el) => el.querySelector("img")?.getAttribute("alt") === "Second"));
  const second = figures.nth(s);
  const first = figures.nth(1 - s);
  await expect(first.locator("img")).toHaveAttribute("alt", "Old");
  await editorCaughtUp(editor);

  await first.locator("img").click();
  await expect(first).toHaveClass(/ProseMirror-selectednode/);
  await runEditAltText(page);
  await expect(alt).toHaveValue("Old");
  // The writer clicks the second picture while the popover is open, then saves.
  await second.locator("img").click();
  await expect(second).toHaveClass(/ProseMirror-selectednode/);
  await alt.fill("New");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(alt).toHaveCount(0);
  await expect(second.locator("img")).toHaveAttribute("alt", "Second");
  await expect(first.locator("img")).toHaveAttribute("alt", "New");
});
