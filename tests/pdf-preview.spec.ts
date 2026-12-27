import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { textPdf } from "../src/research/pdf/testPdfs";
import { setupPanel } from "./helpers/documentSetup";
import { exportBox, exportButton, openExportBox } from "./look-surfaces/I1";
import { create } from "./pages-helpers";

// 0.8.0 (I4): Export, then the real pages, then Save. The window shows the bytes Save PDF writes.

const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const previewWindow = (page: Page) => page.getByRole("dialog", { name: "PDF preview" });
const pageBox = (win: Locator) => win.locator(".pdf-page-input");
const pagesRegion = (win: Locator) => win.getByRole("region", { name: "Pages" });
const thumbs = (win: Locator) => win.getByRole("listbox", { name: "Thumbnails" });
const button = (win: Locator, name: string) => win.getByRole("button", { name, exact: true });

/** Counts the PDF files made in the page and the blob addresses that are alive, and keeps every movement the
 *  preview window was told to make. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { blobs: Set<string>; moves: { frames: Keyframe[]; duration: unknown }[]; pauseMoves?: boolean; moving?: Animation; pdfs: number };
    w.blobs = new Set();
    w.pdfs = 0;
    window.Blob = class extends Blob {
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
        super(parts, options);
        if (options?.type === "application/pdf") w.pdfs += 1;
      }
    };
    w.moves = [];
    const make = URL.createObjectURL.bind(URL);
    const drop = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (of) => {
      const url = make(of);
      w.blobs.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      w.blobs.delete(url);
      drop(url);
    };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const moving = animate.call(this, frames, options);
      if (this.classList.contains("dialog-preview")) {
        w.moves.push({ frames: frames as Keyframe[], duration: (options as KeyframeAnimationOptions).duration });
        w.moving = moving;
        if (w.pauseMoves) moving.pause();
      }
      return moving;
    };
  });
});

const pdfsMade = (page: Page) => page.evaluate(() => (window as unknown as { pdfs: number }).pdfs);
const liveBlobs = (page: Page) => page.evaluate(() => (window as unknown as { blobs: Set<string> }).blobs.size);
const moves = (page: Page) => page.evaluate(() => (window as unknown as { moves: { frames: Keyframe[]; duration: number }[] }).moves);

/** A project whose one section (the last, for a template with more) holds these blocks. */
async function seed(page: Page, blocks: unknown[], template = "Blank", title = "Long") {
  await create(page, title, template);
  await page.evaluate((content) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const entry = project.entries.filter((e: { kind: string }) => e.kind === "section").at(-1);
    entry.content = { type: "doc", content };
    entry.text = "";
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("personal-word.prose-check", "false");
  }, blocks);
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
}

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
/** Exactly `count` pages: one line, then a page break. */
const sheets = (count: number) =>
  Array.from({ length: count }, (_, i) => [paragraph(`The words of page ${i + 1}.`), ...(i + 1 < count ? [{ type: "pageBreak" }] : [])]).flat();

async function openPreview(page: Page) {
  await openExportBox(page);
  await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
  const win = previewWindow(page);
  await expect(win).toBeVisible();
  return win;
}

async function ready(win: Locator) {
  await expect(pagesRegion(win).locator("canvas").first()).toBeVisible({ timeout: 90_000 });
  return win;
}

/** Holds every animation frame, so the PDF is not started: the window stays at "Making the PDF". */
const holdFrames = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { held: FrameRequestCallback[]; frame: typeof requestAnimationFrame };
    w.held = [];
    w.frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => w.held.push(callback);
  });
const releaseFrames = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { held: FrameRequestCallback[]; frame: typeof requestAnimationFrame };
    window.requestAnimationFrame = w.frame;
    w.held.forEach((callback) => w.frame(callback));
  });

/** What is in the page and drawn whole inside the box around it. */
const wholeInside = (item: Locator, box: Locator) =>
  Promise.all([item.boundingBox(), box.boundingBox()]).then(([a, b]) => !!a && !!b && a.y >= b.y - 0.5 && a.y + a.height <= b.y + b.height + 0.5);

test("it opens on the real pages, with small pages and the count, and Escape goes back to Export", async ({ page }) => {
  await seed(page, sheets(3));
  const win = await ready(await openPreview(page));
  await expect(win.getByRole("heading", { name: "PDF preview" })).toBeVisible();
  await expect(pagesRegion(win).locator(".pdf-page")).toHaveCount(3);
  await expect(thumbs(win).getByRole("option")).toHaveCount(3);
  await expect(win.locator(".pdf-page-count")).toHaveText("of 3");
  await expect(pageBox(win)).toHaveValue("1");
  await expect(win.locator("iframe")).toHaveCount(0);
  // The keyboard is in the window.
  expect(await page.evaluate(() => !!document.activeElement?.closest(".dialog-preview"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(win).toHaveCount(0);
  await expect(exportButton(page)).toBeFocused();
  await expect(exportBox(page)).toHaveCount(0);
  expect(await liveBlobs(page)).toBe(0);
});

test("no key typed in the window reaches the writing, and the caret is where it was", async ({ page }) => {
  await create(page, "Keys");
  await editorOf(page).fill("one two three four");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const selection = () =>
    editorOf(page).evaluate((box) => {
      const { from, to } = (box as unknown as { editor: { state: { selection: { from: number; to: number } } } }).editor.state.selection;
      return [from, to];
    });
  // A caret inside the words, then two of them selected.
  const cases: [string[], number[]][] = [
    [["Meta+ArrowLeft", "ArrowRight", "ArrowRight"], [3, 3]],
    [["Meta+ArrowLeft", "Shift+ArrowRight", "Shift+ArrowRight"], [1, 3]],
  ];
  for (const [range, before] of cases) {
    await editorOf(page).click();
    for (const key of range) await page.keyboard.press(key);
    // The editor hears of the page's selection a moment later.
    await expect.poll(selection).toEqual(before);
    const win = await ready(await openPreview(page));
    const type = async () => {
      // No plain Backspace in WebKit: Playwright's goes back a page on it once nothing on the page takes writing.
      const keys = ["q", "Shift+Q", "Delete", "ArrowLeft", "Control+h", ...(process.env.PW_BROWSER === "webkit" ? [] : ["Backspace"])];
      for (const key of keys) await page.keyboard.press(key);
    };
    await button(win, "Back").focus();
    await type();
    await pagesRegion(win).focus();
    await type();
    await thumbs(win).getByRole("option").first().focus();
    await type();
    // A click beside the window, on its dimmed surround, leaves the keyboard where it was.
    await page.mouse.click(10, 450);
    await type();
    await expect(editorOf(page)).toHaveText("one two three four");
    expect(await page.evaluate(() => !!document.activeElement?.closest(".dialog-preview")), "the keyboard is in the window").toBe(true);
    await button(win, "Close").click();
    await expect(win).toHaveCount(0);
    await expect(exportButton(page)).toBeFocused();
    expect(await selection()).toEqual(before);
    await expect(editorOf(page)).toHaveText("one two three four");
    // Back in the writing, it goes on from where it was.
    await editorOf(page).focus();
    expect(await selection()).toEqual(before);
  }
});

test("Back reopens the Export box; Document setup closes the window and opens the panel", async ({ page }) => {
  await seed(page, sheets(2));
  let win = await ready(await openPreview(page));
  await button(win, "Back").click();
  await expect(win).toHaveCount(0);
  await expect(exportBox(page)).toBeVisible();
  await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
  win = await ready(previewWindow(page));
  await button(win, "Document setup").click();
  await expect(win).toHaveCount(0);
  await expect(setupPanel(page)).toBeVisible();
  await expect(exportBox(page)).toHaveCount(0);
});

test("Document setup asked for from outside takes the page from the window", async ({ page }) => {
  await page.addInitScript(() => ((window as unknown as { __DOC_SETUP_TEST__: boolean }).__DOC_SETUP_TEST__ = true));
  await seed(page, sheets(1));
  const win = await ready(await openPreview(page));
  // What File > Document setup... of the Mac's menu bar does: no press inside the window.
  await page.evaluate(() => (window as unknown as { __requestDocumentSetup: () => void }).__requestDocumentSetup());
  await expect(win).toHaveCount(0);
  await expect(setupPanel(page)).toBeVisible();
  // With the panel already open, a preview opened and closed leaves it as it was.
  await ready(await openPreview(page));
  await expect(setupPanel(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(win).toHaveCount(0);
  await expect(setupPanel(page)).toBeVisible();
  await ready(await openPreview(page));
  await button(win, "Document setup").click();
  await expect(win).toHaveCount(0);
  await expect(setupPanel(page)).toBeVisible();
});

test("Save PDF hands the browser the pages shown, and says only that it was handed over", async ({ page }, testInfo) => {
  await seed(page, sheets(3), "Blank", "My: essay");
  const win = await ready(await openPreview(page));
  expect(await pdfsMade(page), "the preview is built once").toBe(1);
  const downloaded = page.waitForEvent("download");
  await button(win, "Save PDF").click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe("My_ essay.pdf");
  const path = testInfo.outputPath("saved.pdf");
  await file.saveAs(path);
  const written = readFileSync(path);
  expect(written.subarray(0, 5).toString()).toBe("%PDF-");
  expect((await PDFDocument.load(written)).getPageCount()).toBe(3);
  await expect(win).toHaveCount(0);
  await expect(exportButton(page)).toBeFocused();
  await expect(page.locator(".notice")).toContainText("The PDF was handed to your browser. Your browser decides where it goes.");
  await expect(page.locator(".notice")).not.toContainText("saved");
  await expect.poll(() => liveBlobs(page)).toBe(0);
  expect(await pdfsMade(page), "the second is the download of the same bytes, not a second build").toBe(2);
});

test("a missing picture is said inside the window, with Back", async ({ page }) => {
  await seed(page, [paragraph("Before."), { type: "image", attrs: { assetId: "a".repeat(64), alt: "gone" } }]);
  const win = await openPreview(page);
  await expect(win.getByRole("status").filter({ hasText: "An image is missing from this export" })).toBeVisible();
  await expect(button(win, "Save PDF")).toBeDisabled();
  await button(win, "Back").click();
  await expect(win).toHaveCount(0);
  await expect(exportBox(page)).toBeVisible();
});

test("while the PDF is made the window says so, and closing it any way stops the work", async ({ page }) => {
  let downloads = 0;
  page.on("download", () => (downloads += 1));
  await seed(page, sheets(3));
  const ways: [string, (win: Locator) => Promise<unknown>][] = [
    ["the X", (win) => button(win, "Close").click()],
    ["Back", (win) => button(win, "Back").click()],
    ["Document setup", (win) => button(win, "Document setup").click()],
    // The project closing under the window, as a command of the Mac's menu bar can do it.
    ["the project closing", () => page.getByRole("button", { name: "Projects", exact: true }).first().dispatchEvent("click")],
  ];
  for (const [name, close] of ways) {
    await openExportBox(page);
    await holdFrames(page);
    await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
    const win = previewWindow(page);
    await expect(win.getByRole("status").filter({ hasText: "Making the PDF…" }), name).toBeVisible();
    await expect(button(win, "Save PDF"), name).toBeDisabled();
    await expect(pageBox(win), name).toHaveCount(0);
    // Polled by time: the frames are held.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), undefined, { polling: 100 });
    await expect.poll(() => page.evaluate(() => (window as unknown as { held: unknown[] }).held.length), name).toBeGreaterThan(0);
    await close(win);
    await releaseFrames(page);
    await page.waitForTimeout(600);
    await expect(previewWindow(page), name).toHaveCount(0);
    await expect(page.locator(".notice"), name).toHaveCount(0);
    if (name === "Back") await page.keyboard.press("Escape");
  }
  expect(downloads).toBe(0);
  expect(await pdfsMade(page), "no PDF was built after its window closed").toBe(0);
  expect(await liveBlobs(page)).toBe(0);
});

test("a change of the project while the window is open is said", async ({ page }) => {
  await seed(page, [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "A heading" }] }, paragraph("Words.")]);
  await openExportBox(page);
  await exportBox(page).getByRole("checkbox", { name: "Contents" }).check();
  await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
  const win = await ready(previewWindow(page));
  const stale = win.getByRole("status").filter({ hasText: "You have changed the project since this preview was made." });
  await expect(stale).toHaveCount(0);
  // No key reaches the project behind the window, also one sent to the page itself (AR6)...
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", metaKey: true, bubbles: true })));
  await page.waitForTimeout(600);
  await expect(stale).toHaveCount(0);
  // ...so the editor stands in for a change made from outside the window.
  await page.locator(".writing-surface").first().evaluate((el) =>
    (el as unknown as { editor: { commands: { insertContentAt(at: number, text: string): void } } }).editor.commands.insertContentAt(1, "New "));
  await expect(stale).toBeVisible();
});

test("the window moves from the Export box by pointer, and not by key", async ({ page }) => {
  await seed(page, sheets(1));
  await openExportBox(page);
  const box = (await exportBox(page).boundingBox())!;
  await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
  const win = await ready(previewWindow(page));
  const opened = await moves(page);
  expect(opened.map((m) => m.duration)).toEqual([180]);
  const at = (await win.boundingBox())!;
  // The first frame shows only where the box stood.
  const [top, , , left] = [...String(opened[0].frames[0].clipPath).matchAll(/(-?[\d.]+)px/g)].map((m) => Number(m[1]));
  expect(Math.abs(at.y + top - box.y)).toBeLessThan(3);
  expect(String(opened[0].frames[0].clipPath)).toContain("inset(");
  expect(Math.abs(at.x + left - box.x)).toBeLessThan(3);
  await button(win, "Back").click();
  await expect(win).toHaveCount(0);
  await expect(exportBox(page)).toBeVisible();
  expect((await moves(page)).map((m) => m.duration)).toEqual([180, 120]);
  // By key: at once, both ways.
  await expect(exportBox(page).getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await ready(win);
  await button(win, "Back").focus();
  await page.keyboard.press("Enter");
  await expect(win).toHaveCount(0);
  expect((await moves(page)).map((m) => m.duration)).toEqual([180, 120]);
});

test("the PDF is built once the window has grown, so it is not left half grown", async ({ page }) => {
  await seed(page, sheets(1));
  await openExportBox(page);
  await page.evaluate(() => ((window as unknown as { pauseMoves: boolean }).pauseMoves = true));
  await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
  const win = previewWindow(page);
  await expect(win.getByRole("status").filter({ hasText: "Making the PDF…" })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(pageBox(win)).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { moving: Animation }).moving.finish());
  await ready(win);
});

test("no app shortcut, nor Undo, works on the page behind the window", async ({ page }) => {
  await create(page, "Behind");
  await editorOf(page).click();
  await page.keyboard.type("alpha beta");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const win = await ready(await openPreview(page));
  await button(win, "Back").focus();
  for (const key of ["Meta+z", "Meta+Shift+e", "Meta+k", "Meta+Shift+p", "Meta+Shift+n", "Meta+Alt+s"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(200);
    await page.keyboard.press("x");
    expect.soft(await page.evaluate(() => document.activeElement?.textContent), key).toBe("Back");
    await expect.soft(page.getByRole("dialog"), key).toHaveCount(1);
    await expect.soft(editorOf(page), key).toHaveText("alpha beta");
  }
});

test("plain Tab and Shift+Tab from the page box stay in the window", async ({ page }) => {
  await seed(page, sheets(2));
  const win = await ready(await openPreview(page));
  // WebKit passes over buttons on plain Tab, so its edges are not the window's first and last control.
  for (const key of ["Shift+Tab", "Tab"]) {
    await pageBox(win).focus();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(key);
      await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest(".dialog-preview")), key).toBe(true);
    }
  }
});

test("Back pressed while the window grows shrinks it from where it is", async ({ page }) => {
  await seed(page, sheets(1));
  await openExportBox(page);
  await page.evaluate(() => ((window as unknown as { pauseMoves: boolean }).pauseMoves = true));
  await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
  const win = previewWindow(page);
  await expect(win).toBeAttached();
  const half = await page.evaluate(() => {
    const w = window as unknown as { moving: Animation; pauseMoves: boolean };
    w.moving.currentTime = 60;
    w.pauseMoves = false;
    return Number(getComputedStyle(document.querySelector(".dialog-preview")!).opacity);
  });
  expect(half).toBeLessThan(0.95);
  await button(win, "Back").dispatchEvent("pointerdown");
  await button(win, "Back").dispatchEvent("click");
  await expect(win).toHaveCount(0);
  await expect(exportBox(page)).toBeVisible();
  const [, back] = await moves(page);
  expect(Number(back.frames[0].opacity)).toBeCloseTo(half, 2);
  expect(back.frames[0].clipPath).not.toBe("inset(0)");
});

test("small pages show the number each page prints", async ({ page }) => {
  await seed(page, sheets(3), "Chicago");
  const win = await ready(await openPreview(page));
  const numbers = thumbs(win).locator(".preview-number");
  const count = await numbers.count();
  expect(count).toBeGreaterThanOrEqual(4);
  // The title page prints nothing and goes by its place; the page after it prints 1.
  expect((await numbers.allTextContents()).slice(0, 3)).toEqual(["1", "1", "2"]);
  // The page box holds the place, whole.
  await pageBox(win).fill("3");
  await pageBox(win).press("Enter");
  await expect(pageBox(win)).toHaveValue("3");
  expect(await pageBox(win).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test("a long paper: the page box, the chosen small page and the zoom keep their place", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, sheets(40));
  const win = await ready(await openPreview(page));
  await pageBox(win).fill("12");
  await pageBox(win).press("Enter");
  await expect(pageBox(win)).toHaveValue("12");
  await button(win, "Zoom in").click();
  await page.waitForTimeout(500);
  await expect(pageBox(win)).toHaveValue("12");
  await button(win, "Zoom out").click();
  await button(win, "Zoom out").click();
  await page.waitForTimeout(500);
  await expect(pageBox(win)).toHaveValue("12");
  expect(await pageBox(win).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  const column = win.locator(".preview-thumbs");
  await thumbs(win).locator('[tabindex="0"]').focus();
  for (const key of ["Home", ...Array(9).fill("ArrowDown"), "End", ...Array(6).fill("ArrowUp")]) {
    await page.keyboard.press(key);
    expect(await wholeInside(thumbs(win).locator('[role="option"]:focus'), column), key).toBe(true);
  }
});

test("its page box is as wide as the PDF pane's", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const pdf = Buffer.from(await textPdf([["Source page one"]]));
  await create(page, "Widths");
  await editorOf(page).fill("Words.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: "source.pdf", mimeType: "application/pdf", buffer: pdf });
  await source.locator("details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await source.getByRole("button", { name: "Open beside" }).click();
  const pane = page.locator('[role="region"][aria-label="PDF: source.pdf"]');
  await expect(pane.locator(".pdf-page")).toHaveCount(1);
  const theirs = (await page.locator(".pdf-page-input").first().boundingBox())!.width;
  await openExportBox(page);
  await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
  // A source with nothing citing it is listed in the bibliography: the citation check may ask first.
  const win = previewWindow(page);
  const anyway = page.getByRole("button", { name: "Export anyway", exact: true });
  await expect(win.or(anyway)).toBeVisible();
  if (await anyway.isVisible()) await anyway.click();
  await ready(win);
  expect(Math.abs((await pageBox(win).boundingBox())!.width - theirs)).toBeLessThan(1);
});

test("120 pages: the header is one line, and a narrow window keeps every control", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, sheets(120));
  const win = await ready(await openPreview(page));
  await expect(win.locator(".pdf-page-count")).toHaveText("of 120");
  const middle = async (of: Locator) => {
    const box = (await of.boundingBox())!;
    return box.y + box.height / 2;
  };
  const line = await Promise.all(
    [button(win, "Back"), win.locator(".dialog-head > h2"), button(win, "Save PDF"), button(win, "Close")].map(middle),
  );
  expect(Math.max(...line) - Math.min(...line), `centres ${line.join(", ")}`).toBeLessThanOrEqual(2);
  const frame = async () => (await win.boundingBox())!.height;
  const cap = () =>
    page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement("div"));
      probe.style.height = "var(--dialog-cap)";
      const height = probe.getBoundingClientRect().height;
      probe.remove();
      return height;
    });
  expect(Math.abs((await frame()) - (await cap()))).toBeLessThan(1);

  await pageBox(win).fill("120");
  await pageBox(win).press("Enter");
  await expect(pageBox(win)).toHaveValue("120");
  await expect(thumbs(win).locator('[aria-selected="true"]')).toHaveAttribute("aria-label", "Page 120");
  await thumbs(win).locator('[aria-selected="true"]').focus();
  await page.setViewportSize({ width: 850, height: 600 });
  await expect(win.locator(".preview-thumbs")).toBeHidden();
  await expect(pagesRegion(win)).toBeFocused();
  await expect(button(win, "Thumbnails")).toBeDisabled();
  expect(Math.abs((await frame()) - 520)).toBeLessThan(1);

  const head = win.locator(".dialog-head button, .dialog-head input");
  const outer = (await win.boundingBox())!;
  const boxes = await Promise.all((await head.all()).map(async (item) => (await item.boundingBox())!));
  boxes.forEach((a, i) => {
    expect(a.x).toBeGreaterThanOrEqual(outer.x);
    expect(a.x + a.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
    for (const b of boxes.slice(i + 1)) {
      const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      expect(across > 0.5 && down > 0.5, "two header controls overlap").toBe(false);
    }
  });

  await pageBox(win).fill("120");
  await pageBox(win).press("Enter");
  await expect(pageBox(win)).toHaveValue("120");
  const last = pagesRegion(win).locator(".pdf-page").nth(119);
  await expect(last).toBeInViewport();
  // Tab, once for each control and two more, stays in the window and out of the column that is not drawn.
  for (let i = 0; i < boxes.length + 3; i++) {
    await page.keyboard.press(TAB);
    expect(
      await page.evaluate(() => {
        const at = document.activeElement;
        return !!at?.closest(".dialog-preview") && !at.closest(".preview-thumbs");
      }),
    ).toBe(true);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(win.locator(".preview-thumbs")).toBeVisible();
  await expect(pageBox(win)).toHaveValue("120");
  await expect(last).toBeInViewport();
});
