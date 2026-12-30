import { test, expect, type Page } from "@playwright/test";
import { chooseSetup, closeDocumentSetup, openDocumentSetup, runFromPalette, setupRow } from "./helpers/documentSetup";
import { create, para, seedBlocks, setPageView, setZoom, settle } from "./pages-helpers";

// A page pass measures only the paragraphs that changed and keeps the numbers of the rest (src/editor/pageKept.ts).
// `differences` holds every kept number against the same section measured whole (`measureUnits` without `only`, the way
// each pass measured before): both read the same page at the same moment, so any difference is a kept number gone wrong.

test.use({ viewport: { width: 1240, height: 840 } });
test.setTimeout(240_000);
// It reads the app's own modules (/src/...), which only the development server hands out: run it without PLAYWRIGHT_PREVIEW.
test.skip(process.env.PLAYWRIGHT_PREVIEW === "1", "needs the development server");

const editorOf = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const words = "the quiet river carried every word we wrote far downstream and nobody on the bank could say which of them had been meant".split(" ");
const text = (seed: number, count: number) => Array.from({ length: count }, (_, i) => words[(seed * 7 + i * (1 + (seed % 5))) % words.length]).join(" ");
const cell = (type: string, value: string, attrs = {}) => ({ type, attrs: { colspan: 1, rowspan: 1, ...attrs }, content: [para(value)] });
const list = (type: string, seed: number, count: number, nested = false): object => ({
  type,
  content: Array.from({ length: count }, (_, i) => ({ type: "listItem", content: [para(`Item ${i} ${text(seed + i, 4 + ((seed + i) % 40))}`), ...(nested && i % 4 === 1 ? [list("bulletList", seed + i, 3)] : [])] })),
});
const table = (rows: number, merged = false) => ({
  type: "table",
  content: [
    { type: "tableRow", content: ["Name", "Date", "Place"].map((t) => cell("tableHeader", t)) },
    ...Array.from({ length: rows }, (_, i) => ({
      type: "tableRow",
      content: [...(merged && i % 3 === 1 ? [] : [cell("tableCell", `Row ${i}`, merged && i % 3 === 0 && i + 1 < rows ? { rowspan: 2 } : {})]), cell("tableCell", String(1850 + i)), cell("tableCell", text(i, 3 + (i % 12)))],
    })),
  ],
});
/** Paragraphs only, or the same with headings, lists, quotes, code, page breaks and tables among them. */
const section = (kind: "plain" | "mixed", paragraphs: number) =>
  Array.from({ length: paragraphs }, (_, i) => {
    const more: object[] = [i % 11 === 10 ? { type: "heading", attrs: { level: 1 + (i % 3) }, content: [{ type: "text", text: text(i, 3 + (i % 9)) }] } : para(`P${i} ${text(i, 5 + ((i * 37) % 110))}.`)];
    if (kind === "mixed") {
      if (i % 9 === 3) more.push(list(i % 2 ? "bulletList" : "orderedList", i, 9 + (i % 7), true));
      if (i % 9 === 6) more.push({ type: "blockquote", content: [para(text(i, 70)), ...(i % 2 ? [list("bulletList", i, 5)] : []), para(text(i + 1, 40))] });
      if (i % 18 === 8) more.push(table(16 + i, i % 36 === 8));
      if (i % 25 === 12) more.push({ type: "codeBlock", content: [{ type: "text", text: Array.from({ length: 24 }, (_, k) => `line ${k} of code`).join("\n") }] });
      if (i % 40 === 20) more.push({ type: "pageBreak" }, { type: "horizontalRule" });
    }
    return more;
  }).flat();

/** Opens a section with these blocks in Page view and puts `__pass` on the window. */
async function open(page: Page, blocks: unknown[], prose = false) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await create(page, "Page pass");
  await seedBlocks(page, blocks);
  if (prose) {
    await page.evaluate(() => localStorage.setItem("personal-word.prose-check", "true"));
    await page.reload();
  }
  await setPageView(page, true);
  await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { measureKept } = await load("/src/editor/pageKept.ts");
    const { measureUnits } = await load("/src/editor/pageUnits.ts");
    const { planPages } = await load("/src/editor/pagePlanner.ts");
    const { firstCharBelow } = await load("/src/editor/pageMeasure.ts");
    const pass = {
      frames: (n: number) => new Promise<void>((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step(); }),
      reads: 0,
      /** Boxes read in all, for the kept numbers and for measuring whole. */
      kept: 0,
      whole: 0,
      /** What differs between the kept numbers and the section measured whole; empty when nothing does. */
      differences(surface: any): string[] {
        const view = surface.editor.view;
        const paper = surface.closest(".editor-paper");
        const vars = getComputedStyle(paper);
        const zoom = parseFloat(vars.zoom) || 1;
        const ratio = surface.getBoundingClientRect().width / surface.offsetWidth;
        const scale = Math.abs(ratio - zoom) <= Math.abs(ratio - 1) ? zoom : 1;
        const heights = new Map<string, number>();
        paper.querySelectorAll(".footnote-measure [data-note-id]").forEach((el: HTMLElement) => heights.set(el.dataset.noteId!, el.getBoundingClientRect().height / scale));
        const numbers = (units: any[]) => units.map((u, i) => {
          const p = units[i - 1];
          return { pos: u.pos, height: u.height, mt: u.mt, mb: u.mb, spacer: u.spacer, pageBreak: u.pageBreak, heading: u.heading, depth: u.depth, row: u.row, repeat: u.repeat, boxed: u.boxed, bar: u.bar,
            space: u.spacer ? 0 : p ? u.top - p.top - p.height : u.top, lines: u.lines?.(), notes: u.notes?.map((n: any) => ({ id: n.id, height: n.height, line: n.line })) };
        });
        const plan = (units: any[]) => planPages(units, { pageHeight: parseFloat(vars.getPropertyValue("--page-height")), gap: parseFloat(vars.getPropertyValue("--page-gap")), margin: parseFloat(vars.getPropertyValue("--page-margin")), reserve: 0 });
        const read = <T>(as: "kept" | "whole", measure: () => T) => { const before = pass.reads; const got = measure(); pass[as] += pass.reads - before; return got; };
        const kept = read("kept", () => measureKept(view, surface, scale, heights));
        // Where the lines start that begin a page, as document positions.
        const starts = (planned: any, startOf: (pos: number, line: number) => number | null) => planned.boundaries.map((b: any) => (b.line === undefined ? b.pos : startOf(b.pos, b.line)));
        let a: any, planA: any, startsA: any, b: any, planB: any, startsB: any;
        try { a = numbers(kept.units); planA = plan(kept.units); startsA = starts(planA, kept.lineStart); } finally { kept.restore(); }
        const whole = read("whole", () => measureUnits(view, surface, scale, heights));
        try {
          b = numbers(whole.units);
          planB = plan(whole.units);
          startsB = starts(planB, (pos, line) => {
            const i = whole.units.findIndex((u: any) => u.pos === pos);
            const { bottoms, lineHeight } = whole.glyphs[i]();
            return firstCharBelow(view, whole.doms[i], bottoms[line - 1] + lineHeight / 4, whole.natural[i]);
          });
        } finally { whole.restore(); }
        const out: string[] = [];
        const near = (x: any, y: any): boolean => typeof x === "number" && typeof y === "number" ? Math.abs(x - y) < 0.05 : x && y && typeof x === "object" ? Object.keys({ ...x, ...y }).every((k) => near(x[k], y[k])) : x === y;
        if (a.length !== b.length) out.push(`${a.length} units kept, ${b.length} measured`);
        else a.forEach((u: any, i: number) => { for (const k of Object.keys(u)) if (!near(u[k], b[i][k])) out.push(`unit ${i} at ${u.pos}, ${k}: kept ${JSON.stringify(u[k])}, measured ${JSON.stringify(b[i][k])}`); });
        if (!near(planA, planB) || String(startsA) !== String(startsB)) out.push(`the plan differs: pages start at ${startsA}, measured whole at ${startsB}`);
        return out.slice(0, 6);
      },
    };
    const read = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () { pass.reads++; return read.call(this); };
    (window as any).__pass = pass;
  });
  await settle(page);
  return errors;
}

const differences = (page: Page) => editorOf(page).evaluate(async (el) => { await (window as any).__pass.frames(6); return (window as any).__pass.differences(el); });
/** Most numbers must have been kept, or the comparisons prove nothing. */
const mostKept = async (page: Page) => {
  const { kept, whole } = await page.evaluate(() => (window as any).__pass);
  expect(kept).toBeLessThan(whole / 2);
};
/** One letter (or `typed`) put in at the start of the text of block `index`, and the pass it causes. */
const letter = (page: Page, index = 2, typed = "x") => editorOf(page).evaluate((el: any, { index, typed }) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += el.editor.state.doc.child(i).nodeSize;
  el.editor.view.dispatch(el.editor.state.tr.insertText(typed, pos + 1));
}, { index, typed });

/** `count` edits picked by a seeded dice, each followed by a whole comparison. Answers the first that went wrong. */
const edits = (page: Page, seed: number, count: number) => editorOf(page).evaluate(async (el: any, { seed, count }) => {
  const pass = (window as any).__pass;
  let s = seed;
  const dice = (n: number) => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return Math.floor((s / 0x7fffffff) * n) % n; };
  const { editor } = el;
  const said = (n: number) => Array.from({ length: n }, () => ["one", "river", "nobody", "downstream", "a", "extraordinarily"][dice(6)]).join(" ");
  const kinds: Record<string, (at: number, to: number) => unknown> = {
    letter: (at) => editor.view.dispatch(editor.state.tr.insertText("w", at)),
    words: (at) => editor.view.dispatch(editor.state.tr.insertText(` ${said(1 + dice(40))} `, at)),
    enter: (at) => editor.chain().setTextSelection(at).splitBlock().run(),
    join: (at) => editor.chain().setTextSelection(editor.state.doc.resolve(at).start()).joinBackward().run(),
    cut: (at, to) => editor.commands.deleteRange({ from: at, to }),
    bigCut: (at) => editor.commands.deleteRange({ from: at, to: Math.min(editor.state.doc.content.size - 2, at + 4000) }),
    bold: (at, to) => editor.chain().setTextSelection({ from: at, to }).toggleBold().run(),
    heading: (at) => editor.chain().setTextSelection(at).toggleHeading({ level: 1 + dice(3) }).run(),
    bullets: (at, to) => editor.chain().setTextSelection({ from: at, to }).toggleBulletList().run(),
    numbers: (at, to) => editor.chain().setTextSelection({ from: at, to }).toggleOrderedList().run(),
    sink: (at) => editor.chain().setTextSelection(at).sinkListItem("listItem").run(),
    lift: (at) => editor.chain().setTextSelection(at).liftListItem("listItem").run(),
    quote: (at, to) => editor.chain().setTextSelection({ from: at, to }).toggleBlockquote().run(),
    code: (at) => editor.chain().setTextSelection(at).toggleCodeBlock().run(),
    pageBreak: (at) => editor.commands.insertContentAt(editor.state.doc.resolve(at).before(1), { type: "pageBreak" }),
    paragraphs: (at) => editor.commands.insertContentAt(editor.state.doc.resolve(at).before(1), Array.from({ length: 1 + dice(5) }, () => ({ type: "paragraph", content: [{ type: "text", text: said(5 + dice(90)) }] }))),
    dropBlock: (at) => { const $at = editor.state.doc.resolve(at); if (editor.state.doc.childCount > 3) editor.view.dispatch(editor.state.tr.delete($at.before(1), $at.after(1))); },
    note: (at) => editor.view.dispatch(editor.state.tr.insert(at, editor.schema.nodes.footnoteReference.create({ id: `n${dice(1e9)}` }))),
    twins: (at) => { const $at = editor.state.doc.resolve(at); editor.view.dispatch(editor.state.tr.insert($at.after(1), $at.node(1))); },
    undo: () => editor.commands.undo(),
    redo: () => editor.commands.redo(),
    several: (at) => { const tr = editor.state.tr; const spots = [at, dice(at), dice(at)].map((p) => editor.state.selection.constructor.near(tr.doc.resolve(p)).from); for (const p of spots) tr.insertText(said(9), tr.mapping.map(p)); editor.view.dispatch(tr); },
  };
  const names = Object.keys(kinds);
  const done: string[] = [];
  for (let i = 0; i < count; i++) {
    const { doc } = editor.state;
    const place = (p: number) => editor.state.selection.constructor.near(doc.resolve(Math.max(1, Math.min(doc.content.size - 1, p)))).from;
    const at = place(dice(doc.content.size));
    const name = names[dice(names.length)];
    const before = editor.state.doc;
    try { kinds[name](at, Math.max(at, place(at + 1 + dice(400)))); } catch (error) { if (!(error instanceof RangeError || /^(TransformError|ReplaceError)/.test(String(error)))) throw error; }
    if (editor.state.doc !== before) done.push(`${name} at ${at}`);
    // Sometimes a second edit comes before the pass of the first.
    if (dice(4) === 0) continue;
    await pass.frames(5);
    const found = pass.differences(el);
    if (found.length) return { edit: i, last: done.slice(-3), found };
  }
  return { edits: done.length };
}, { seed, count });

for (const [kind, seed, width = 1240] of [["plain", 11], ["plain", 12], ["mixed", 21], ["mixed", 22], ["mixed", 23], ["mixed", 24, 900], ["mixed", 25, 700]] as const)
  test(`the pages after ${kind} random edits (${seed}, window ${width}) are those of a section measured whole`, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    const errors = await open(page, section(kind, kind === "plain" ? 90 : 45));
    expect(await differences(page)).toEqual([]);
    const result = await edits(page, seed, 120);
    expect(result).toEqual({ edits: expect.any(Number) });
    expect((result as { edits: number }).edits).toBeGreaterThan(60);
    if (width === 1240) await mostKept(page);
    expect(errors).toEqual([]);
  });

/** After `change`, one letter near the top: its pass must know that the numbers it kept are old. */
async function right(page: Page, change: string, index = 2) {
  await settle(page);
  await letter(page, index);
  expect(await differences(page), change).toEqual([]);
}

test("one letter reads the boxes of a few paragraphs, however long the section", async ({ page }) => {
  await create(page, "Page pass");
  await seedBlocks(page, section("plain", 200));
  await setPageView(page, true);
  await settle(page);
  const boxes = await editorOf(page).evaluate(async (el: any) => {
    let read = 0;
    for (const [owner, name] of [[Element.prototype, "getBoundingClientRect"], [Range.prototype, "getClientRects"]] as [any, string][]) {
      const own = owner[name];
      owner[name] = function () { read++; return own.call(this); };
    }
    const frame = () => new Promise(requestAnimationFrame);
    const letter = async () => { read = 0; el.editor.view.dispatch(el.editor.state.tr.insertText("x", 9)); for (let i = 0; i < 5; i++) await frame(); return read; };
    await letter();
    return letter();
  });
  expect(boxes).toBeGreaterThan(0);
  expect(boxes).toBeLessThan(60);
});

/** Boxes read when everything is measured, and each of four times for `act`, in a section of these blocks. */
async function boxesFor(page: Page, blocks: unknown[], act: "Enter" | "letter", prose = false) {
  await create(page, "Page pass");
  await seedBlocks(page, blocks);
  if (prose) {
    await page.evaluate(() => localStorage.setItem("personal-word.prose-check", "true"));
    await page.reload();
  }
  await setPageView(page, true);
  await settle(page);
  if (prose) await expect(editorOf(page).locator("[class^=prose-]").first()).toBeAttached();
  return editorOf(page).evaluate(async (el: any, { act, prose }) => {
    const path = "/src/editor/pagination.ts";
    const { paginate } = await import(/* @vite-ignore */ path);
    let read = 0;
    const own = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () { read++; return own.call(this); };
    const counted = async (act: () => void) => { read = 0; act(); for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame); return read; };
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      // The checker answers a while after the last key.
      if (prose) for (let k = 0; k < 200 && !el.querySelector("[class^=prose-]"); k++) await new Promise(requestAnimationFrame);
      seen.push(await counted(() => act === "Enter" ? el.editor.chain().setTextSelection(9).splitBlock().run() : el.editor.view.dispatch(el.editor.state.tr.insertText("x", 9))));
    }
    return { whole: await counted(() => paginate(el.editor.view, true)), seen };
  }, { act, prose });
}

test("a line more above a list of many pages reads no more than two whole passes", async ({ page }) => {
  const list = { type: "bulletList", content: Array.from({ length: 300 }, (_, i) => ({ type: "listItem", content: [para(`Item ${i} ${text(i, 18 + (i % 45))}`)] })) };
  const { whole, seen } = await boxesFor(page, [...section("plain", 6), list, ...section("plain", 40)], "Enter");
  expect(Math.max(...seen)).toBeLessThan(whole * 2.2);
});

test("a prose mark in every other paragraph, which each key takes away: no more than a whole pass", async ({ page }) => {
  const { whole, seen } = await boxesFor(page, Array.from({ length: 200 }, (_, i) => para(i % 2 ? `It was very very simply done by them ${i}.` : `The cat sat. The dog ran ${i}.`)), "letter", true);
  expect(Math.max(...seen)).toBeLessThan(whole * 1.2);
});

test("the net: a look that changed without a sign is put right by the next letter, and reported", async ({ page }) => {
  const errors = await open(page, section("plain", 120));
  await letter(page);
  expect(await differences(page)).toEqual([]);
  expect(errors).toEqual([]);
  await page.addStyleTag({ content: ".writing-surface > p { letter-spacing: 0.05em }" });
  await letter(page);
  expect(await differences(page)).toEqual([]);
  expect([...new Set(errors)]).toEqual(["Error: A page pass had kept old numbers."]);
});

test("what changes the look around the text: width, zoom, paper, margins, hyphens, fonts, themes, screens", async ({ page, browserName }) => {
  const errors = await open(page, section("mixed", 40));
  await setZoom(page, 125);
  await right(page, "zoom 125%");
  await setZoom(page, 75);
  await right(page, "zoom 75%");
  await setZoom(page, 100);
  await page.setViewportSize({ width: 700, height: 840 });
  await right(page, "a window so narrow that the page is scaled to fit");
  await page.setViewportSize({ width: 1240, height: 840 });
  await right(page, "a wide window again");
  await openDocumentSetup(page, "paper");
  await chooseSetup(page, "margins", "2 in");
  await right(page, "margins of 2 in");
  await chooseSetup(page, "paper", "A5");
  await right(page, "paper A5");
  await closeDocumentSetup(page);
  await right(page, "Document setup closed");
  await openDocumentSetup(page, "text");
  await setupRow(page, "hyphenate").getByRole("checkbox").check();
  await right(page, "words hyphenated");
  await closeDocumentSetup(page);
  // As Settings does it: the interface font, which a document without a typeface of its own is drawn in, then looks, themes, density.
  await page.addStyleTag({ content: ".editor-paper .writing-surface { font-family: var(--ui-font) !important }" });
  await setPageView(page, false);
  await setPageView(page, true);
  await right(page, "drawn in the interface font");
  const height = () => editorOf(page).evaluate((el) => el.querySelectorAll("p")[2].offsetHeight + el.querySelectorAll("p")[5].offsetHeight + el.scrollHeight);
  const root = (name: string, value: string) => page.evaluate(([name, value]) => (name.startsWith("--") ? document.documentElement.style.setProperty(name, value) : document.documentElement.setAttribute(name, value)), [name, value]);
  await root("--ui-font", "Georgia, serif");
  await right(page, "the interface font changed");
  const before = await height();
  await root("data-theme", "dark");
  await right(page, "dark");
  await root("--density", "1.4");
  await right(page, "density");
  // A font file that arrives after its text was drawn with another one.
  await root("--ui-font", '"Late Face", Georgia, serif');
  await right(page, "a font that is not there yet");
  const arrived = await page.evaluate(async () => {
    const face = new FontFace("Late Face", 'url("/node_modules/@fontsource/tinos/files/tinos-latin-700-normal.woff2")');
    await face.load();
    document.fonts.add(face);
    return document.fonts.check('16px "Late Face"');
  });
  expect(arrived).toBe(true);
  await right(page, "the font arrived");
  expect(await height()).not.toBe(before);
  if (browserName === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1240, height: 840, deviceScaleFactor: 3, mobile: false });
    await right(page, "a screen with another pixel ratio");
  }
  expect(errors).toEqual([]);
});

test("what is drawn inside the text: found words, comments, focus dimming, prose marks, citations, note numbers, late pictures", async ({ page }) => {
  // So that a mark takes room, as a face with other letter shapes would: a kept number that ignores it shows.
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: ".find-match, .focus-dim, .comment-hl, .ProseMirror [class^=prose-] { letter-spacing: 0.06em }" }))));
  const blocks: any[] = section("mixed", 40);
  const picture = { type: "image", attrs: { assetId: "a".repeat(64), alt: "A map", title: null, width: null, height: null, caption: null } };
  for (const i of [1, 4, 5, 9, 14, 30]) blocks[i] = { ...para(""), content: [{ type: "text", text: text(i, 60) }, { type: "footnoteReference", attrs: { id: `note-${i}` } }, { type: "text", text: ` ${text(i + 1, 30)}` }] };
  blocks.splice(12, 0, picture);
  blocks[6] = para(`It was was very very simply done by them. ${text(6, 60)}`);
  const errors = await open(page, blocks, true);
  const editor = editorOf(page);
  const find = (query: string) => editor.evaluate(async (el: any, query) => { const path = "/src/editor/find.ts"; (await import(/* @vite-ignore */ path)).openFind(el.editor, query); }, query);

  await find("river");
  await expect(editor.locator(".find-match").first()).toBeAttached();
  await right(page, "found words marked");
  await find("bank");
  await right(page, "other words marked");
  await page.keyboard.press("Escape");
  await right(page, "Find closed");

  await expect(editor.locator("[class^=prose-]").first()).toBeAttached();
  await right(page, "prose marks drawn");
  await editor.evaluate((el: any) => { const at = el.editor.state.doc.content.size - 40; el.editor.view.dispatch(el.editor.state.tr.insertText(" very very very ", el.editor.state.selection.constructor.near(el.editor.state.doc.resolve(at)).from)); });
  await page.waitForTimeout(1200); // the checker answers a while after the last key
  await right(page, "prose marks drawn again");

  const comment = (from: number, length: number) => editor.evaluate(async (el: any, { from, length }) => {
    const path = "/src/comments/commentViewStore.ts";
    const { beginDraft, setCommentView } = await import(/* @vite-ignore */ path);
    const project = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!)!);
    const entryId = project.entries.find((entry: any) => entry.kind === "section").id;
    const { doc } = el.editor.state;
    let at = 0;
    doc.forEach((_: unknown, offset: number, i: number) => { if (i === from) at = offset + 1; });
    const words = (a: number, b: number) => doc.textBetween(Math.max(0, a), Math.min(b, doc.content.size), "\n");
    setCommentView(true);
    beginDraft({ projectId: project.id, entryId, quote: words(at, at + length), anchor: { version: 1, from: at, to: at + length, entryRevision: 0, status: "attached", prefix: words(at - 48, at).slice(-48), suffix: words(at + length, at + length + 48).slice(0, 48) } });
  }, { from, length });
  await comment(4, 200);
  await expect(editor.locator(".comment-hl").first()).toBeAttached();
  await right(page, "a comment's words marked");
  await comment(10, 20);
  await right(page, "the mark on other words");

  await runFromPalette(page, "Focus mode");
  await expect(editor.locator(".focus-dim").first()).toBeAttached();
  await right(page, "Focus mode on");
  await editor.evaluate((el: any) => el.editor.commands.setTextSelection(el.editor.state.doc.content.size - 60));
  await right(page, "the caret in another paragraph");
  await runFromPalette(page, "Focus mode");
  await expect(editor.locator(".focus-dim")).toHaveCount(0);
  await right(page, "Focus mode off");

  // The words of a citation change with its source, and note numbers with a note put in above them.
  await editor.evaluate(async (el: any) => {
    const path = "/src/editor/citationMark.ts";
    const { drawCitationMark } = await import(/* @vite-ignore */ path);
    for (const mark of [...el.querySelectorAll("[data-footnote-id]")].slice(1, 4)) drawCitationMark(mark, [{ text: "(Okafor and the Harbour Commission of the Eastern Shore, 2019, pp. 112-134)", italic: false }], undefined, true);
    (window as any).__pass.differences(el); // takes the pass now: the next transaction writes the numbers back
  });
  await right(page, "citations with other words, and back to numbers");
  await editor.evaluate((el: any) => { const { view, state, schema } = el.editor; view.dispatch(state.tr.insert(1, Array.from({ length: 12 }, (_, i) => schema.nodes.footnoteReference.create({ id: `front-${i}` })))); });
  await right(page, "every later note has two digits", 1);

  // The picture's file is on its way: first the frame with its name, then nothing, then its height.
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/late-map.svg", async (route) => { await held; await route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420"/>' }); });
  await editor.locator("figure.doc-image img").evaluate((img: HTMLImageElement) => { img.src = "/late-map.svg"; img.hidden = false; img.nextElementSibling!.setAttribute("hidden", ""); });
  await right(page, "a picture on its way");
  release();
  await expect.poll(() => editor.locator("figure.doc-image img").evaluate((img: HTMLImageElement) => img.offsetHeight)).toBe(420);
  await right(page, "the picture arrived");
  expect(errors).toEqual([]);
});

test("pages that start among in-text citations, whose words change", async ({ page }) => {
  const cited = Array.from({ length: 40 }, (_, i) => ({ ...para(""), content: Array.from({ length: 9 }, (_, k) => [{ type: "text", text: `${k ? " " : ""}${text(i + k, 9 + ((i + k) % 7))} ` }, { type: "footnoteReference", attrs: { id: `cite-${i}-${k}` } }]).flat() }));
  const errors = await open(page, cited);
  const editor = editorOf(page);
  // The words come later than the text and change with the source: no key, so no pass. The app would write its numbers back.
  const cite = (words: string[]) => editor.evaluate(async (el: any, words) => {
    const path = "/src/editor/citationMark.ts";
    const { drawCitationMark } = await import(/* @vite-ignore */ path);
    el.editor.off("transaction");
    el.querySelectorAll("[data-footnote-id]").forEach((mark: HTMLElement, i: number) => drawCitationMark(mark, [{ text: words[i % words.length], italic: false }], undefined));
  }, words);
  const long = "(Harbour Commission of the Eastern Shore, 2004, pp. 112-134)";
  for (const words of [["[…]"], ["(Okafor, 2019)"], [long], ["(Okafor, 2019)", long, "[…]"], ["[…]"], [long, "(Okafor, 2019)"]]) {
    await cite(words);
    expect(await editor.locator(".page-spacer[data-inline]").count()).toBeGreaterThan(3);
    await right(page, `cited as ${words}`, 0);
    for (const more of ["one more line of words to push it all down, ".repeat(2), "and a few words"]) {
      await letter(page, 0, more);
      expect(await differences(page), `cited as ${words}, typing above`).toEqual([]);
    }
  }
  expect(await edits(page, 31, 60)).toEqual({ edits: expect.any(Number) });
  expect(errors).toEqual([]);
});

test("a header row that grows, a cut of half the section and its undo, and a change right beside a page break", async ({ page }) => {
  const errors = await open(page, [...section("plain", 8), table(60), ...section("mixed", 30)]);
  const editor = editorOf(page);
  const typeAt = (find: string, words: string) => editor.evaluate((el: any, { find, words }) => {
    let at = 0;
    el.editor.state.doc.descendants((node: any, pos: number) => { if (!at && node.isText && node.text.includes(find)) at = pos + 1; });
    el.editor.view.dispatch(el.editor.state.tr.insertText(words, at));
  }, { find, words });
  expect(await editor.locator("tr.page-repeat").count()).toBeGreaterThan(0);
  await typeAt("Date", " and the harbour it was written in, as far as anybody could tell".repeat(2));
  await right(page, "a taller header row");
  await typeAt("Row 40", " with many more words than there were before".repeat(6));
  await right(page, "a taller row on a later page");
  await editor.evaluate((el: any) => { const { view, state } = el.editor; const size = state.doc.content.size; const at = (q: number) => state.doc.resolve(Math.floor(size * q)).before(1); view.dispatch(state.tr.delete(at(0.3), at(0.8))); });
  await right(page, "half the section cut");
  await editor.evaluate((el: any) => { el.editor.commands.undo(); el.editor.commands.undo(); });
  await right(page, "the cut undone");
  // Beside each break: the block above it, then the block below it, a line longer and a line shorter again.
  const wrong = await editor.evaluate(async (el: any) => {
    const pass = (window as any).__pass;
    const out: unknown[] = [];
    for (let i = 0; i < Math.min(12, el.querySelectorAll(".page-spacer").length); i++)
      for (const side of ["previousSibling", "nextSibling"] as const) {
        const spacer = el.querySelectorAll(".page-spacer")[i];
        const beside = spacer?.[side];
        const { view } = el.editor;
        if (!beside || beside.nodeName === "TR") continue;
        const at = view.state.selection.constructor.near(view.state.doc.resolve(view.posAtDOM(beside, 0))).from;
        for (const change of [() => view.dispatch(view.state.tr.insertText("one more line of words to push it all down, ".repeat(3), at)), () => el.editor.commands.undo()]) {
          change();
          await pass.frames(5);
          const found = pass.differences(el);
          if (found.length) out.push({ i, side, found });
        }
      }
    return out;
  });
  expect(wrong).toEqual([]);
  await mostKept(page);
  expect(errors).toEqual([]);
});
