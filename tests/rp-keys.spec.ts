import { test, expect, type Page } from "@playwright/test";
import { create, para, seedBlocks, select, setPageView, settle } from "./pages-helpers";
import { docJson } from "./rp-helpers";

// Part RP, cards RP-13 and RP-17: keys at page breaks. RP-13: Backspace and
// Delete remove a manual page break that sits next to a quote or list item.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const brk = { type: "pageBreak" };
const quote = (...content: unknown[]) => ({ type: "blockquote", content });
const item = (...content: unknown[]) => ({ type: "listItem", content });
const bullets = (...items: unknown[]) => ({ type: "bulletList", content: items });

const start = async (page: Page, title: string, blocks: unknown[]) => {
  await create(page, title);
  await seedBlocks(page, [para("x")]);
  await setPageView(page, true);
  await expect(editorOf(page)).toBeVisible();
  // RP-17b: the editor takes focus here, before the content and the settles below. ProseMirror's focus
  // handler sets a 20 ms timer that puts the DOM selection back to the editor's own when they differ;
  // a key pressed before that timer runs has its native caret move undone (the first Up or Down after
  // `select` focused the editor was lost under load). The settles below are timers set after it.
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus());
  await expect.poll(() => editorOf(page).evaluate((el: any) => el.editor.view.hasFocus() as boolean)).toBe(true);
  await editorOf(page).evaluate(
    (el: any, content: unknown[]) =>
      el.editor.chain().setMeta("addToHistory", false).setContent({ type: "doc", content }).run(),
    blocks,
  );
  await settle(page);
  await settle(page);
};

/** Caret at `offset` characters into the text node that starts with `value`. */
const caretIn = async (page: Page, value: string, offset: number) => {
  const pos = await editorOf(page).evaluate((el: any, wanted: string) => {
    let found = -1;
    el.editor.state.doc.descendants((n: any, p: number) => {
      if (found < 0 && n.isText && n.text.startsWith(wanted)) found = p;
    });
    return found;
  }, value);
  expect(pos).toBeGreaterThan(0);
  await select(editorOf(page), pos + offset);
};

const breaks = async (page: Page) => JSON.stringify(await docJson(page)).split('"pageBreak"').length - 1;
const text = (page: Page) => editorOf(page).evaluate((el: any) => el.editor.state.doc.textContent as string);

test.describe("RP-13: Backspace and Delete remove a page break next to a quote or list", () => {
  test("(a) Backspace at the start of a quote after a break deletes the break", async ({ page }) => {
    await start(page, "Keys a", [para("before"), brk, quote(para("quoted one"), para("quoted two"))]);
    const before = await text(page);
    await caretIn(page, "quoted one", 0);
    await page.keyboard.press("Backspace");
    await settle(page);
    expect(await breaks(page)).toBe(0);
    expect(await text(page)).toBe(before);
    expect(JSON.stringify(await docJson(page))).toContain("blockquote");
    // (f) undo restores the break
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    expect(await breaks(page)).toBe(1);
  });

  test("(b) Backspace at the start of the first list item after a break deletes the break", async ({ page }) => {
    await start(page, "Keys b", [para("before"), brk, bullets(item(para("first item")), item(para("second item")))]);
    await caretIn(page, "first item", 0);
    await page.keyboard.press("Backspace");
    await settle(page);
    expect(await breaks(page)).toBe(0);
    expect(JSON.stringify(await docJson(page))).toContain("bulletList");
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    expect(await breaks(page)).toBe(1);
  });

  test("(c) Delete at the end of a quote before a break deletes the break", async ({ page }) => {
    await start(page, "Keys c", [quote(para("quoted one"), para("quoted last")), brk, para("after")]);
    await caretIn(page, "quoted last", "quoted last".length);
    await page.keyboard.press("Delete");
    await settle(page);
    expect(await breaks(page)).toBe(0);
    expect(JSON.stringify(await docJson(page))).toContain("blockquote");
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    expect(await breaks(page)).toBe(1);
  });

  test("(d) Backspace in the middle of the first quote paragraph deletes a character only", async ({ page }) => {
    await start(page, "Keys d", [para("before"), brk, quote(para("quoted one"))]);
    await caretIn(page, "quoted one", 3);
    await page.keyboard.press("Backspace");
    await settle(page);
    expect(await breaks(page)).toBe(1);
    expect(await text(page)).toBe("beforequted one");
  });

  test("(e) Backspace at the start of the second item leaves the break alone", async ({ page }) => {
    await start(page, "Keys e", [para("before"), brk, bullets(item(para("first item")), item(para("second item")))]);
    await caretIn(page, "second item", 0);
    await page.keyboard.press("Backspace");
    await settle(page);
    expect(await breaks(page)).toBe(1);
  });

  test("(g) continuous view: nothing intercepts the key", async ({ page }) => {
    await start(page, "Keys g", [para("before"), brk, quote(para("quoted one"))]);
    await setPageView(page, false);
    await settle(page);
    await caretIn(page, "quoted one", 0);
    await page.keyboard.press("Backspace");
    await settle(page);
    // ProseMirror's own Backspace lifts or selects; the break is still in the document.
    expect(await breaks(page)).toBe(1);
  });
});

// RP-17: Up and Down keep their column across the page gap. Chromium's own
// vertical movement keeps the column on ordinary lines; the plugin only has to
// remember it for the crossing. Chromium cannot prove WebKit: the Mac-only
// hand-test line in the notes is the proof.

const LONG = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu";
const empties = (n: number) => Array.from({ length: n }, () => para(""));
const formattedText = (text: string, fontSize: string) => ({
  type: "text",
  text,
  marks: [{ type: "textFormat", attrs: { fontSize } }],
});
type Shape = "plain" | "quote" | "list";
const shaped = (shape: Shape, texts: string[]) =>
  shape === "plain"
    ? texts.map(para)
    : shape === "quote"
      ? [quote(...texts.map(para))]
      : [bullets(...texts.map((t) => item(para(t))))];

/** Sets `[empties(n), ...shape(texts)]` for n up and up until a page spacer sits between a block starting `above` and one starting `below`. */
async function layout(page: Page, shape: Shape, texts: string[], above: string, below: string, tail: unknown[] = []) {
  const gap = () =>
    editorOf(page).evaluate(
      (el: HTMLElement, [a, b]: string[]) =>
        [...el.querySelectorAll<HTMLElement>(".page-spacer:not([data-inline])")].some(
          (sp) =>
            (sp.previousElementSibling?.textContent ?? "").startsWith(a) && (sp.nextElementSibling?.textContent ?? "").startsWith(b),
        ),
      [above, below],
    );
  for (let n = 14; n <= 40; n++) {
    await editorOf(page).evaluate(
      (el: any, content: unknown[]) => el.editor.chain().setMeta("addToHistory", false).setContent({ type: "doc", content }).run(),
      [...empties(n), ...shaped(shape, texts), ...tail],
    );
    await settle(page);
    await settle(page);
    if (await gap()) return n;
  }
  throw new Error("no layout puts the page gap between the two blocks");
}

const caretX = (page: Page) =>
  editorOf(page).evaluate((el: any) => el.editor.view.coordsAtPos(el.editor.state.selection.head).left as number);
const headX = caretX;

async function startCaret(page: Page, textStartsWith: string, offset: number) {
  // Focus is already held (start()), so placing the caret fires no focus event before the key.
  expect(await editorOf(page).evaluate((el: any) => el.editor.view.hasFocus() as boolean), "the editor kept focus").toBe(true);
  await caretIn(page, textStartsWith, offset);
  return caretX(page);
}

for (const shape of ["plain", "quote", "list"] as Shape[]) {
  test(`RP-17: Down keeps its column across the gap (${shape})`, async ({ page }) => {
    await start(page, `Goal down ${shape}`, [para("x")]);
    await layout(page, shape, [`Lg ${LONG}`, "Sh short", `Nx ${LONG} ${LONG}`], "Sh", "Nx");
    const x0 = await startCaret(page, "Lg", 45);
    await page.keyboard.press("ArrowDown");
    await settle(page);
    const clipped = await caretX(page);
    expect(Math.abs(clipped - x0), "the short line clips the column, so the test can tell").toBeGreaterThan(30);
    await page.keyboard.press("ArrowDown");
    await settle(page);
    expect(Math.abs((await caretX(page)) - x0)).toBeLessThan(6);
  });
}

test("RP-17: Up keeps its column across the gap", async ({ page }) => {
  await start(page, "Goal up", [para("x")]);
  await layout(page, "plain", [`Lg ${LONG}`, "Sh short", `Nx ${LONG} ${LONG}`], "Lg", "Sh");
  const x0 = await startCaret(page, "Nx", 45);
  await page.keyboard.press("ArrowUp");
  await settle(page);
  expect(Math.abs((await caretX(page)) - x0)).toBeGreaterThan(30);
  await page.keyboard.press("ArrowUp");
  await settle(page);
  expect(Math.abs((await caretX(page)) - x0)).toBeLessThan(6);
});

test("RP-17: Shift+Down keeps the column of the selection's head", async ({ page }) => {
  await start(page, "Goal shift", [para("x")]);
  await layout(page, "plain", [`Lg ${LONG}`, "Sh short", `Nx ${LONG} ${LONG}`], "Sh", "Nx");
  const x0 = await startCaret(page, "Lg", 45);
  await page.keyboard.press("Shift+ArrowDown");
  await settle(page);
  await page.keyboard.press("Shift+ArrowDown");
  await settle(page);
  expect(Math.abs((await headX(page)) - x0)).toBeLessThan(6);
});

test("RP-17: a click or Left/Right forgets the column", async ({ page }) => {
  await start(page, "Goal forget", [para("x")]);
  await layout(page, "plain", [`Lg ${LONG}`, "Sh short", `Nx ${LONG} ${LONG}`], "Sh", "Nx");
  // Left/Right: the column of the short line is the new one.
  const x0 = await startCaret(page, "Lg", 45);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowLeft");
  await settle(page);
  const shortX = await caretX(page);
  await page.keyboard.press("ArrowDown");
  await settle(page);
  expect(Math.abs((await caretX(page)) - shortX)).toBeLessThan(40);
  expect(Math.abs((await caretX(page)) - x0)).toBeGreaterThan(30);
  // A click does the same.
  await startCaret(page, "Lg", 45);
  await page.keyboard.press("ArrowDown");
  await settle(page);
  const sh = editorOf(page).getByText("Sh short");
  const box = (await sh.boundingBox())!;
  await sh.click({ position: { x: 5, y: box.height / 2 } });
  // RP-17b: ProseMirror reads a plain click's caret on the selectionchange after mouseup, not in the
  // click itself; wait until the editor's caret is at the start of "Sh short" before reading it or keying.
  await expect
    .poll(() =>
      editorOf(page).evaluate((el: any) => {
        const $head = el.editor.state.selection.$head;
        return ($head.parent.textContent as string).startsWith("Sh") && $head.parentOffset <= 1;
      }),
    )
    .toBe(true);
  const clickX = await caretX(page);
  await page.keyboard.press("ArrowDown");
  await settle(page);
  expect(Math.abs((await caretX(page)) - clickX)).toBeLessThan(40);
});

// RP-17 repair: each way the column is forgotten. Layout as in the Up test (the gap between "Lg" and
// "Sh"); a run of Up keys from "Nx" sets the column, then one forgetting event, then Up crosses the
// gap. Forgotten: the crossing uses the caret's x after the event. Kept (the bug): it uses x0.
const textAt = (page: Page) =>
  editorOf(page).evaluate((el: any) => el.editor.state.selection.$head.parent.textContent as string);

/** Up until the caret is in the paragraph starting `prefix` (at most 12 presses). */
async function upInto(page: Page, prefix: string) {
  for (let i = 0; i < 12 && !(await textAt(page)).startsWith(prefix); i++) {
    await page.keyboard.press("ArrowUp");
    await settle(page);
  }
  expect((await textAt(page)).startsWith(prefix)).toBe(true);
  return caretX(page);
}

async function forgetCase(page: Page, title: string, forget: () => Promise<void>, tail: unknown[] = []) {
  await start(page, title, [para("x")]);
  await layout(page, "plain", [`Lg ${LONG}`, "Sh short", `Nx ${LONG} ${LONG}`], "Lg", "Sh", tail);
  const x0 = await startCaret(page, "Nx", 45);
  await page.keyboard.press("ArrowUp");
  await settle(page);
  expect(await textAt(page)).toMatch(/^Sh/);
  await forget();
  await settle(page);
  const after = await caretX(page);
  expect(Math.abs(after - x0), "the event leaves the caret away from the old column").toBeGreaterThan(70);
  const crossed = await upInto(page, "Lg");
  expect(Math.abs(crossed - after)).toBeLessThan(40);
  expect(Math.abs(crossed - x0)).toBeGreaterThan(30);
}

async function mixedSizeGap(page: Page) {
  const editor = editorOf(page);
  const small = `Sm ${LONG} ${LONG}`;
  const large = `Hd ${LONG}`;
  for (let n = 14; n <= 40; n++) {
    await editor.evaluate((el: any, content: unknown[]) => el.editor.chain().setMeta("addToHistory", false).setContent({ type: "doc", content }).run(), [
      ...empties(n),
      { type: "paragraph", content: [formattedText(small, "10pt")] },
      { type: "heading", attrs: { level: 1 }, content: [formattedText(large, "24pt")] },
    ]);
    await settle(page);
    await settle(page);
    const gap = await editor.evaluate((el: HTMLElement) =>
      [...el.querySelectorAll<HTMLElement>(".page-spacer:not([data-inline])")].some(
        (sp) => (sp.previousElementSibling?.textContent ?? "").startsWith("Sm") && (sp.nextElementSibling?.textContent ?? "").startsWith("Hd"),
      ),
    );
    if (gap) return { small, large };
  }
  throw new Error("no layout puts the page gap between the 10 pt line and 24 pt heading");
}

test("RP-17: mixed-size page gap keeps its column for Up and Down, also with Shift", async ({ page }) => {
  await start(page, "Goal mixed size", [para("x")]);
  const { small, large } = await mixedSizeGap(page);
  const heading = editorOf(page).getByText(large, { exact: true });
  const smallText = editorOf(page).getByText(small, { exact: true });
  await expect(heading).toBeVisible();
  expect(await heading.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(32);
  expect(await smallText.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(14);
  expect(
    await heading.evaluate((el) => el.closest("h1")?.previousElementSibling?.classList.contains("page-spacer") ?? false),
    "the 24 pt heading starts on the page after the 10 pt line",
  ).toBe(true);

  const x0 = await startCaret(page, "Hd", 12);
  await page.keyboard.press("ArrowUp");
  await settle(page);
  expect((await textAt(page)).startsWith("Sm")).toBe(true);
  expect(Math.abs((await caretX(page)) - x0)).toBeLessThan(6);
  await page.keyboard.press("ArrowDown");
  await settle(page);
  expect((await textAt(page)).startsWith("Hd")).toBe(true);
  expect(Math.abs((await caretX(page)) - x0)).toBeLessThan(6);

  const shiftX = await startCaret(page, "Hd", 12);
  await page.keyboard.press("Shift+ArrowUp");
  await settle(page);
  expect((await textAt(page)).startsWith("Sm")).toBe(true);
  expect(Math.abs((await headX(page)) - shiftX)).toBeLessThan(6);
  await page.keyboard.press("Shift+ArrowDown");
  await settle(page);
  expect((await textAt(page)).startsWith("Hd")).toBe(true);
  expect(Math.abs((await headX(page)) - shiftX)).toBeLessThan(6);
});

test("RP-17: a vertical key with Alt held forgets the column", async ({ page }) => {
  // Alt+ArrowUp: start of the paragraph (macOS binding).
  await forgetCase(page, "Goal alt", () => page.keyboard.press("Alt+ArrowUp"));
});

test("RP-17: a selection set by the page forgets the column", async ({ page }) => {
  await forgetCase(page, "Goal page selection", () =>
    editorOf(page).evaluate((el: any) => {
      el.editor.commands.setTextSelection(el.editor.state.selection.$head.start() + 2);
    }),
  );
});

test("RP-17: a typed character forgets the column", async ({ page }) => {
  await forgetCase(page, "Goal typed", () => page.keyboard.type("q"));
});

test("RP-17: Enter forgets the column", async ({ page }) => {
  await forgetCase(page, "Goal enter", () => page.keyboard.press("Enter"));
});

test("RP-17: a Backspace that removes a page break forgets the column", async ({ page }) => {
  // "Tw" and an empty paragraph after a manual break at the end: Down from "Tw" crosses that break
  // into the empty paragraph (column kept from "Tw"), Backspace there removes the break.
  await start(page, "Goal backspace", [para("x")]);
  await layout(page, "plain", [`Lg ${LONG}`, "Sh short", `Nx ${LONG} ${LONG}`, `Tw ${LONG}`], "Lg", "Sh", [brk, para("")]);
  const x0 = await startCaret(page, "Tw", 45);
  await page.keyboard.press("ArrowDown");
  await settle(page);
  expect(await textAt(page)).toBe("");
  expect(await breaks(page)).toBe(1);
  await page.keyboard.press("Backspace");
  await settle(page);
  expect(await breaks(page)).toBe(0);
  const after = await caretX(page);
  expect(Math.abs(after - x0)).toBeGreaterThan(70);
  const crossed = await upInto(page, "Lg");
  expect(Math.abs(crossed - after)).toBeLessThan(40);
  expect(Math.abs(crossed - x0)).toBeGreaterThan(30);
});
