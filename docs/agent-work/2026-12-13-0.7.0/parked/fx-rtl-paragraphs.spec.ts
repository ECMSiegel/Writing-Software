import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { create, dense, para, seedBlocks, setPageView } from "./pages-helpers";

// FX-16: Hebrew and Arabic paragraphs read right to left in the editor (dir="auto", display only).
const ENGLISH = "An English paragraph, left to right.";
const HEBREW = "שלום עולם, זה משפט בעברית.";
const ARABIC = "السلام عليكم، هذه جملة عربية.";

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

/** The paragraph's computed direction, and how far its text's edges sit from the paragraph's content edges. */
async function measure(page: Page, index: number) {
  return editorOf(page).locator("p").nth(index).evaluate((p) => {
    const style = getComputedStyle(p);
    const range = document.createRange();
    range.selectNodeContents(p);
    const text = range.getBoundingClientRect();
    const box = p.getBoundingClientRect();
    const left = box.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    const right = box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
    return { direction: style.direction, fromRight: right - text.right, fromLeft: text.left - left };
  });
}

/** What the browser keeps for the open project (the saved sections). */
const savedContent = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    return JSON.stringify(project.entries.filter((e: { kind: string }) => e.kind === "section").map((e: { content: unknown }) => e.content));
  });

async function setUp(page: Page, title: string, blocks: unknown[]) {
  await create(page, title);
  await seedBlocks(page, blocks);
}

test("FX-16: Hebrew and Arabic paragraphs start at the right edge, the English one at the left, and nothing new is saved", async ({ page }) => {
  await setUp(page, "Right to left", [para(ENGLISH), para(HEBREW), para(ARABIC)]);
  const english = await measure(page, 0);
  const hebrew = await measure(page, 1);
  const arabic = await measure(page, 2);
  expect(english.direction).toBe("ltr");
  expect(english.fromLeft).toBeLessThanOrEqual(2);
  expect(hebrew.direction).toBe("rtl");
  expect(hebrew.fromRight).toBeLessThanOrEqual(2);
  expect(arabic.direction).toBe("rtl");
  expect(arabic.fromRight).toBeLessThanOrEqual(2);

  // Typing into a Hebrew paragraph saves its text and no direction of any kind.
  await editorOf(page).locator("p").nth(1).click();
  await page.keyboard.press("End");
  await page.keyboard.type("x");
  await expect.poll(() => savedContent(page)).toContain("x");
  const saved = await savedContent(page);
  expect(saved).not.toMatch(/"dir"|direction|rtl/i);
});

test("FX-16: a Hebrew paragraph with Align left chosen stays at the left (the writer's alignment wins)", async ({ page }) => {
  await setUp(page, "Hebrew aligned left", [
    { type: "paragraph", attrs: { textAlign: "left" }, content: [{ type: "text", text: HEBREW }] },
  ]);
  const hebrew = await measure(page, 0);
  expect(hebrew.direction).toBe("rtl");
  expect(hebrew.fromLeft).toBeLessThanOrEqual(2);
});

test("FX-16: typing in a 200-paragraph document costs no more than a tenth (same page, extension off and on, alternating)", async ({ page }) => {
  test.setTimeout(300_000);
  await setUp(page, "Typing cost", dense(200));
  const editor = editorOf(page);
  await editor.locator("p").nth(100).click();
  // Insert 200 characters one transaction at a time, in the page, with the plugin removed and put back. One
  // warm-up round is not counted; then eight rounds, each order swapped from the last (off first, then on first),
  // and the best of each side: load from other programs only ever adds time, so the best is the steadiest figure.
  const measureTyping = (letter: string) =>
    editor.evaluate(async (root, letter) => {
      const ed = (root as unknown as { editor: { state: { plugins: { key: string }[] }; view: { updateState(s: unknown): void }; commands: { insertContent(t: string): boolean } } }).editor;
      const withPlugin = ed.state.plugins.slice();
      const without = withPlugin.filter((p) => !String(p.key).startsWith("paragraphDirection"));
      const time = (plugins: typeof withPlugin) => {
        const state = ed.state as unknown as { reconfigure(c: { plugins: unknown[] }): unknown };
        ed.view.updateState(state.reconfigure({ plugins }));
        const t0 = performance.now();
        for (let i = 0; i < 200; i++) ed.commands.insertContent(letter);
        return performance.now() - t0;
      };
      time(without);
      time(withPlugin);
      const on: number[] = [];
      const off: number[] = [];
      for (let round = 0; round < 8; round++) {
        if (round % 2 === 0) {
          off.push(time(without));
          on.push(time(withPlugin));
        } else {
          on.push(time(withPlugin));
          off.push(time(without));
        }
      }
      const pairs = on.map((value, i) => [Math.round(value), Math.round(off[i])]);
      // Leave the editor as it was found (the last round may end with the plugin removed).
      (ed.view as { updateState(s: unknown): void }).updateState((ed.state as unknown as { reconfigure(c: { plugins: unknown[] }): unknown }).reconfigure({ plugins: withPlugin }));
      return { removed: withPlugin.length - without.length, on: Math.min(...on), off: Math.min(...off), pairs };
    }, letter);
  const result = await measureTyping("a");
  console.log(`FX16-TYPING ${JSON.stringify(result)}`);
  await test.info().attach("typing-200-chars", { body: JSON.stringify(result), contentType: "application/json" });

  // For the record only (no limit): the same measure in a 200-paragraph Hebrew document, where every paragraph
  // carries the decoration, typing Hebrew in the middle.
  await editor.evaluate((root, blocks) => {
    const ed = (root as unknown as { editor: { commands: { setContent(c: unknown): boolean; setTextSelection(p: number): boolean }; state: { doc: { content: { size: number } } } } }).editor;
    ed.commands.setContent({ type: "doc", content: blocks });
    ed.commands.setTextSelection(Math.floor(ed.state.doc.content.size / 2));
  }, Array.from({ length: 200 }, (_, i) => para(`${i} ${HEBREW} ${HEBREW} ${HEBREW} ${HEBREW} ${HEBREW} ${HEBREW}`)));
  const hebrew = await measureTyping("א");
  console.log(`FX16-TYPING-HEBREW (record only) ${JSON.stringify(hebrew)}`);
  await test.info().attach("typing-200-chars-hebrew", { body: JSON.stringify(hebrew), contentType: "application/json" });

  expect(result.removed, "the plugin was found").toBe(1);
  expect(result.on, "extension on vs off").toBeLessThan(result.off * 1.1 + 5);
});

test("FX-16: typing a Hebrew letter at the start of an English paragraph and a Latin letter at the start of a Hebrew paragraph keeps the caret at the start", async ({ page }) => {
  await setUp(page, "Script change caret", [para(ENGLISH), para(HEBREW)]);
  const editor = editorOf(page);

  const direction = (index: number) => async () => (await measure(page, index)).direction;
  // editor-sync's order: give the editor focus, wait, set the selection, wait again, then type.
  const caretAt = async (index: number) => {
    await editor.locator("p").nth(index).click();
    await editorCaughtUp(editor);
    const from = await editor.evaluate((root, i) => {
      const ed = (root as unknown as { editor: { state: { doc: { child(n: number): { nodeSize: number } }; selection: { from: number } }; commands: { setTextSelection(p: number): boolean } } }).editor;
      let pos = 1;
      for (let n = 0; n < i; n++) pos += ed.state.doc.child(n).nodeSize;
      ed.commands.setTextSelection(pos);
      return ed.state.selection.from;
    }, index);
    await editorCaughtUp(editor);
    return from;
  };

  // Start of English paragraph: type two Hebrew letters, then Backspace twice.
  const start0 = await caretAt(0);
  expect(start0).toBe(1);
  await page.keyboard.type("א");
  await expect.poll(direction(0)).toBe("rtl");
  await page.keyboard.type("ב");
  // The editor reads typed letters from the page a moment later: wait for both.
  await expect
    .poll(() => editor.evaluate((root) => {
      const ed = (root as unknown as { editor: { state: { doc: { child(i: number): { textContent: string } }; selection: { from: number } } } }).editor;
      return { from: ed.state.selection.from, text: ed.state.doc.child(0).textContent };
    }))
    .toEqual({ from: start0 + 2, text: `אב${ENGLISH}` });
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect.poll(direction(0)).toBe("ltr");
  await expect(editor.locator("p").nth(0)).toHaveText(ENGLISH);

  // Reverse: start of Hebrew paragraph, type two Latin letters, then Backspace twice.
  const start1 = await caretAt(1);
  expect(start1).toBe(1 + ENGLISH.length + 2);
  await page.keyboard.type("a");
  await expect.poll(direction(1)).toBe("ltr");
  await page.keyboard.type("b");
  // The editor reads typed letters from the page a moment later: wait for both.
  await expect
    .poll(() => editor.evaluate((root) => {
      const ed = (root as unknown as { editor: { state: { doc: { child(i: number): { textContent: string } }; selection: { from: number } } } }).editor;
      return { from: ed.state.selection.from, text: ed.state.doc.child(1).textContent };
    }))
    .toEqual({ from: start1 + 2, text: `ab${HEBREW}` });
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect.poll(direction(1)).toBe("rtl");
  await expect(editor.locator("p").nth(1)).toHaveText(HEBREW);
});

test("FX-16: triple-clicking a paragraph with another after it selects exactly its text (Hebrew and English)", async ({ page }) => {
  await setUp(page, "Triple click", [para(HEBREW), para(ENGLISH), para(ARABIC)]);
  const editor = editorOf(page);
  for (const [index, text] of [[0, HEBREW], [1, ENGLISH]] as const) {
    await editor.locator("p").nth(index).click({ clickCount: 3 });
    await editorCaughtUp(editor);
    await expect
      .poll(() => editor.evaluate((root) => {
        const ed = (root as unknown as { editor: { state: { selection: { from: number; to: number }; doc: { textBetween(a: number, b: number, s: string): string } } } }).editor;
        const { from, to } = ed.state.selection;
        return ed.state.doc.textBetween(from, to, "\n");
      }))
      .toBe(text);
  }
});

test("FX-16: Latin pages paginate identically with ParagraphDirection off and on", async ({ page }) => {
  await setUp(page, "Latin pagination", dense(80));
  await setPageView(page, true);
  await expect.poll(() => page.locator(".page-spacer").count()).toBeGreaterThanOrEqual(2);
  const editor = editorOf(page);
  const readBreaks = () =>
    editor.evaluate(
      (root) =>
        new Promise<{ pageCount: number; breaks: { page: string | undefined; firstWord: string; top: number }[] }>((resolve) => {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const spacers = [...root.querySelectorAll<HTMLElement>(".page-spacer")];
              resolve({
                pageCount: spacers.length + 1,
                breaks: spacers.map((s) => {
                  const next = s.nextElementSibling as HTMLElement | null;
                  const firstWord = (next?.textContent ?? "").trim().split(/\s+/)[0] ?? "";
                  return {
                    page: s.dataset.page,
                    firstWord,
                    top: Math.round((next?.getBoundingClientRect().top ?? 0) * 10) / 10,
                  };
                }),
              });
            }),
          );
        }),
    );

  const withOn = await readBreaks();
  expect(withOn.pageCount).toBeGreaterThanOrEqual(3);
  const removed = await editor.evaluate((root) => {
    const ed = (root as unknown as { editor: { state: { plugins: { key: string }[]; reconfigure(c: { plugins: unknown[] }): unknown }; view: { updateState(s: unknown): void } } }).editor;
    const withPlugin = ed.state.plugins.slice();
    const without = withPlugin.filter((p) => !String(p.key).startsWith("paragraphDirection"));
    ed.view.updateState(ed.state.reconfigure({ plugins: without }));
    return withPlugin.length - without.length;
  });
  expect(removed).toBe(1);
  const withOff = await readBreaks();
  expect(withOff).toEqual(withOn);
});

for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const) {
  for (const paged of [true, false]) {
    test(`FX-16 shots: ${width} x ${height}, ${paged ? "Page" : "continuous"} view, light and dark`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height });
      await setUp(page, "Shots", [para(ENGLISH), para(HEBREW), para(ARABIC)]);
      await setPageView(page, paged);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.screenshot({ path: testInfo.outputPath(`rtl-${width}-${paged ? "page" : "continuous"}-${scheme}.png`) });
      }
    });
  }
}
