import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";

// FP3D: resting on a footnote number shows its note as bare text in the right page margin; never over text.

async function setUp(page: Page, noteText: string, size = { width: 1800, height: 1000 }) {
  await page.setViewportSize(size);
  await create(page, "Peek project");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  if (noteText) await page.getByLabel("Footnote 1 text").fill(noteText);
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  return { editor, marker: editor.locator("[data-footnote-id]").first() };
}

const peek = (page: Page) => page.locator(".note-peek");
const box = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
// Which element has focus and where the DOM selection sits, so a peek that steals focus or moves the caret fails.
const focusAndSelection = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor" }).evaluate((el) => {
    const s = getSelection()!;
    return {
      editorFocused: document.activeElement === el,
      anchorText: s.anchorNode?.textContent ?? null,
      anchorOffset: s.anchorOffset,
      focusText: s.focusNode?.textContent ?? null,
      focusOffset: s.focusOffset,
      selected: s.toString(),
    };
  });
const revision = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).revision;
  });

test("resting on a number shows the note in the right margin, level with it and clear of the text", async ({ page }, testInfo) => {
  const { editor, marker } = await setUp(page, "Peek note words");
  await editor.click();
  // CI-3b: let the editor's post-focus timer pass before setting the selection (it would put the click's caret back),
  // then wait until the editor has read it (GitHub run 48915936716).
  await editorCaughtUp(editor);
  await editor.evaluate((el) => {
    const text = el.querySelector("p")!.firstChild!;
    getSelection()!.setBaseAndExtent(text, 0, text, 3);
  });
  await editorCaughtUp(editor);
  const caret = await focusAndSelection(page);
  expect(caret).toMatchObject({ editorFocused: true, selected: "Evi", anchorOffset: 0, focusOffset: 3 });
  const before = await revision(page);
  await marker.hover();
  await page.waitForTimeout(400);
  await expect(peek(page)).toBeVisible();
  expect(await focusAndSelection(page)).toEqual(caret);
  await expect(peek(page)).toContainText("Peek note words");
  await expect(peek(page)).toContainText("1");
  const p = await box(page, ".note-peek");
  const m = await marker.evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(p.top - m)).toBeLessThan(24);
  const sheet = await box(page, ".editor-paper");
  expect(p.left).toBeGreaterThanOrEqual(sheet.right);
  expect(await revision(page)).toBe(before);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`peek-editor-${scheme}.png`) });
  }
  await page.mouse.move(5, 5);
  await expect(peek(page)).toHaveCount(0, { timeout: 300 });
  expect(await focusAndSelection(page)).toEqual(caret);
  expect(await revision(page)).toBe(before);
});

test("passing over a number quickly shows nothing", async ({ page }) => {
  const { marker } = await setUp(page, "Peek note words");
  await marker.hover();
  await page.waitForTimeout(120);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(600);
  await expect(peek(page)).toHaveCount(0);
});

test("a click opens Research on the note and the peek is gone", async ({ page }) => {
  const { marker } = await setUp(page, "Peek note words");
  await marker.hover();
  await page.waitForTimeout(400);
  await expect(peek(page)).toBeVisible();
  await marker.click();
  await expect(peek(page)).toHaveCount(0);
  await expect(page.locator(".research-panel")).toBeVisible();
});

test("typing closes the peek and the letter lands in the text", async ({ page }) => {
  const { editor, marker } = await setUp(page, "Peek note words");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await marker.hover();
  await page.waitForTimeout(400);
  await expect(peek(page)).toBeVisible();
  await page.keyboard.type("Z");
  await expect(peek(page)).toHaveCount(0);
  await expect(editor).toContainText("Z");
});

test("the palette action shows the note next to the caret until Escape", async ({ page }) => {
  const { editor } = await setUp(page, "Peek note words");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await page.keyboard.type("Peek at note");
  await page.keyboard.press("Enter");
  await expect(peek(page)).toContainText("Peek note words");
  await page.keyboard.press("Escape");
  await expect(peek(page)).toHaveCount(0);
});

test("an empty note reads Empty note", async ({ page }) => {
  const { marker } = await setUp(page, "");
  await marker.hover();
  await page.waitForTimeout(400);
  await expect(peek(page)).toContainText("Empty note");
});

test("the Read view shows it too", async ({ page }, testInfo) => {
  await setUp(page, "Peek note words");
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const marker = page.locator(".manuscript-read [data-footnote-id]").first();
  await marker.hover();
  await page.waitForTimeout(400);
  await expect(peek(page)).toContainText("Peek note words");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`peek-read-${scheme}.png`) });
  }
});

test("at 1280 wide with the sidebar docked nothing shows and nothing moves", async ({ page }) => {
  const { marker } = await setUp(page, "Peek note words", { width: 1280, height: 800 });
  await marker.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const before = await box(page, ".editor-paper");
  await marker.hover();
  await page.waitForTimeout(500);
  await expect(peek(page)).toHaveCount(0);
  expect(await box(page, ".editor-paper")).toEqual(before);
});

test("while the citation card floats in the margin no peek shows; after it closes the cited note shows", async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true })));
  const crossref = { status: "ok", message: { type: "journal-article", DOI: "10.1234/example", title: ["Narrative Structure in Practice"], "container-title": ["Journal of Examples"], author: [{ given: "Jane", family: "Smith" }], volume: "12", issue: "3", page: "45-67", issued: { "date-parts": [[2024, 5, 2]] } } };
  await page.route("https://api.crossref.org/works/**", (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(crossref) }));
  await page.setViewportSize({ width: 1800, height: 1000 });
  await create(page, "Peek card");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const card = page.locator(".citation-card");
  await expect(card).toBeVisible();
  await page.getByLabel("DOI, ISBN or web address", { exact: true }).fill("10.1234/example");
  await card.getByRole("button", { name: "Look up", exact: true }).click();
  await card.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(card).toHaveAttribute("data-stage", "cited");
  await card.getByLabel(/Page/).first().fill("52");
  await page.waitForTimeout(400);
  await expect(page.locator(".citation-card-float")).toHaveCount(1);
  const marker = editor.locator("[data-footnote-id]").first();
  await marker.hover();
  await page.waitForTimeout(450);
  await expect(peek(page)).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("peek-card-open.png") });
  await page.mouse.move(5, 500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await page.keyboard.press("Escape");
  await expect(page.locator(".citation-card-float")).toHaveCount(0);
  await marker.hover();
  await page.waitForTimeout(450);
  await expect(peek(page)).toBeVisible();
  await expect(peek(page)).toContainText("Narrative Structure in Practice");
  await expect(peek(page)).toContainText("52");
  await expect(peek(page).locator("em").first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("peek-cited.png") });
});

// FX-12 (ledger FX-j): "Peek at note" never does nothing: with no room, or no number next to the caret, it says why.
async function runPeekAction(page: Page, editor: Locator) {
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.press("ControlOrMeta+End");
  await editorCaughtUp(editor);
}
async function palettePeek(page: Page) {
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await page.keyboard.type("Peek at note");
  await page.keyboard.press("Enter");
}

test("Peek at note with no room beside the page says so", async ({ page }) => {
  const { editor } = await setUp(page, "Peek note words", { width: 1100, height: 800 });
  await runPeekAction(page, editor);
  await palettePeek(page);
  await expect(page.locator(".notice")).toHaveText("No room beside the page to show the note -- use Open note at caret.");
  await expect(peek(page)).toHaveCount(0);
});

test("Peek at note with no number next to the caret says so", async ({ page }) => {
  const { editor } = await setUp(page, "Peek note words", { width: 1100, height: 800 });
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.press("ControlOrMeta+Home");
  await editorCaughtUp(editor);
  await palettePeek(page);
  await expect(page.locator(".notice")).toHaveText("No footnote number next to the caret.");
  await expect(peek(page)).toHaveCount(0);
});

// SHOTS (FX-12): the peek run from the palette with room, and the notice without it, light and dark, saved through testInfo.
for (const [width, height, question] of [
  [2560, 1415, "peek-room: is the note beside the page, clear of the text?"],
  [1240, 840, "peek-notice: does the notice say why nothing is shown and what to use instead?"],
] as const) {
  test(`pictures of Peek at note at ${width} x ${height}`, async ({ page }, testInfo) => {
    const { editor } = await setUp(page, "Peek note words", { width, height });
    await runPeekAction(page, editor);
    await palettePeek(page);
    if (width > 1500) await expect(peek(page)).toContainText("Peek note words");
    else await expect(page.locator(".notice")).toHaveText("No room beside the page to show the note -- use Open note at caret.");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`${question.split(":")[0]}-${width}x${height}-${scheme}.png`) });
    }
  });
}
