import { expect, type Locator, type Page } from "@playwright/test";
import { create, para, seedBlocks, setPageView, setZoom, settle } from "./pages-helpers";

// Shared helpers for the part-RP specs (real pages: lists, quotes, code and
// tables split across pages in page view). Page-view helpers such as `create`,
// `para`, `dense`, `seedBlocks`, `setPageView` and `settle` stay in
// tests/pages-helpers.ts; this file only adds what the split specs share.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();

/** The editor's `getJSON()`, read through the "Writing editor" textbox's `.editor` (as tests/performance.spec.ts does). */
export function docJson(page: Page): Promise<unknown> {
  return editorOf(page).evaluate((el: any) => el.editor.getJSON());
}

/**
 * The saved content of the first section entry of the preview project in
 * localStorage (`folio.preview.project.*`). Saves are debounced: the helper
 * waits until two reads 400 ms apart agree. Attributes the editor fills with
 * null on its first save (and an `attrs` object left empty by that) are
 * dropped, so a document that was saved and the same document that was never
 * saved compare equal.
 */
export async function savedEntry(page: Page): Promise<unknown> {
  const read = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."));
      if (!key) return null;
      const project = JSON.parse(localStorage.getItem(key)!);
      return project.entries.find((entry: any) => entry.kind === "section")?.content ?? null;
    });
  let last = JSON.stringify(await read());
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(400);
    const next = JSON.stringify(await read());
    if (next === last) return plain(next);
    last = next;
  }
  return plain(last);
}

const plain = (json: string): unknown =>
  JSON.parse(json, (key, value) =>
    value === null || (key === "attrs" && value && !Object.keys(value).length) ? undefined : value,
  );

/** How many elements match `selector` (default: every page spacer) in the editor. */
export function spacerCount(page: Page, selector = ".page-spacer"): Promise<number> {
  return editorOf(page).evaluate((el: HTMLElement, sel: string) => el.querySelectorAll(sel).length, selector);
}

/** What copying the current selection puts on the clipboard: `view.serializeForClipboard(state.selection.content())`. */
export function clipboardOf(page: Page): Promise<{ html: string; text: string }> {
  return editorOf(page).evaluate((el: any) => {
    const { view, state } = el.editor;
    const { dom, text } = view.serializeForClipboard(state.selection.content());
    return { html: dom.innerHTML as string, text: text as string };
  });
}

export type BoundaryInfo = { pos: number; height: number; split: number; inline?: boolean; nested?: boolean };

/**
 * The spacers as drawn, read from `.page-spacer` elements (plugin state is not
 * reachable through `window`). `pos` is the document position of the spacer,
 * `height` and `split` the values in unzoomed px rounded to 0.1.
 */
export function boundariesOf(page: Page): Promise<BoundaryInfo[]> {
  return editorOf(page).evaluate((el: any) => {
    const round = (n: number) => Math.round(n * 10) / 10;
    const out: any[] = [];
    for (const spacer of el.querySelectorAll(".page-spacer") as Iterable<HTMLElement>) {
      const parent = spacer.parentNode!;
      const index = Array.prototype.indexOf.call(parent.childNodes, spacer);
      const pos = el.editor.view.posAtDOM(parent, index);
      const item: any = { pos, height: round(parseFloat(spacer.style.height) || 0), split: round(Number(spacer.dataset.split)) };
      if (spacer.dataset.inline) item.inline = true;
      if (spacer.dataset.nested) item.nested = true;
      out.push(item);
    }
    return out;
  });
}

/**
 * The page-start arbiter (plan D3): every spacer is followed by content that
 * begins within `tolerancePx` of its page's text top (page p's text starts at
 * (p - 1) * pitch from the surface top, unzoomed). `worst` is the largest
 * deviation seen; an inline spacer is judged by its own bottom edge, a block
 * spacer by the top of the element after it (before a table split into rows,
 * of its first row: the table's own top margin lies above that).
 */
export function pageStartsOk(page: Page, tolerancePx = 1): Promise<{ ok: boolean; worst: number }> {
  return editorOf(page).evaluate((surface: HTMLElement, tolerance: number) => {
    const paper = surface.closest<HTMLElement>(".editor-paper")!;
    const vars = getComputedStyle(paper);
    const num = (name: string) => parseFloat(vars.getPropertyValue(name)) || 0;
    const pitch = num("--page-height") + num("--page-gap");
    const within = (el: HTMLElement) => {
      let y = 0;
      let node: HTMLElement | null = el;
      while (node && node !== surface) {
        y += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
      }
      return y;
    };
    let worst = 0;
    for (const spacer of surface.querySelectorAll<HTMLElement>(".page-spacer")) {
      const expected = (Number(spacer.dataset.page) - 1) * pitch;
      let after = spacer.dataset.inline ? null : (spacer.nextElementSibling as HTMLElement | null);
      if (after?.classList.contains("tableWrapper")) after = after.querySelector<HTMLElement>("tr") ?? after;
      const start = after ? within(after) : within(spacer) + spacer.offsetHeight;
      worst = Math.max(worst, Math.abs(start - expected));
    }
    return { ok: worst <= tolerance, worst };
  }, tolerancePx);
}

/** Creates a project, replaces every section with `blocks`, turns page view on and lets the pages settle twice. */
export async function splitDocSetup(page: Page, blocks: unknown[]) {
  await create(page, "Split pages");
  await seedBlocks(page, blocks);
  await setPageView(page, true);
  await settle(page);
  await settle(page);
  await expect(editorOf(page)).toBeVisible();
}

/**
 * Selects the document range [from, to] (a caret when they are equal) and
 * waits until the editor has focus and the DOM selection sits inside it, so
 * the next key goes where the test means. (Tiptap's focus() runs in a frame.)
 */
export function selectRange(page: Page, from: number, to = from): Promise<void> {
  return editorOf(page).evaluate(
    (el: any, range: number[]) =>
      new Promise<void>((resolve, reject) => {
        el.editor.commands.setTextSelection({ from: range[0], to: range[1] });
        el.editor.commands.focus();
        const started = performance.now();
        const check = () => {
          const sel = window.getSelection();
          if (
            document.activeElement === el &&
            sel?.anchorNode &&
            el.contains(sel.anchorNode) &&
            el.editor.view.hasFocus() &&
            el.editor.state.selection.from === range[0] &&
            el.editor.state.selection.to === range[1]
          )
            requestAnimationFrame(() => resolve());
          else if (performance.now() - started > 2000) reject(new Error("editor did not take focus"));
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }),
    [from, to],
  );
}

/** Puts `blocks` in the editor as the whole document and lets the pages settle twice. */
export async function setDoc(page: Page, blocks: unknown[]) {
  await editorOf(page).evaluate((el: any, content: any) => el.editor.commands.setContent({ type: "doc", content }), blocks);
  await settle(page);
  await settle(page);
}

/** Sets `[n empty paragraphs, ...blocks]` for n from `from` to `to` until `found` is true; returns n, or null. */
export async function scanEmpties(page: Page, blocks: unknown[], found: () => Promise<boolean>, from: number, to: number) {
  for (let n = from; n <= to; n++) {
    await setDoc(page, [...Array.from({ length: n }, () => para("")), ...blocks]);
    if (await found()) return n;
  }
  return null;
}

/** Document position of the first text node that starts with `value` (`exact`: that is `value`). */
export const textStart = (page: Page, value: string, exact = false) =>
  editorOf(page).evaluate(
    (el: any, [wanted, whole]: readonly [string, boolean]) => {
      let found = -1;
      el.editor.state.doc.descendants((node: any, pos: number) => {
        if (found < 0 && node.isText && (whole ? node.text === wanted : node.text!.startsWith(wanted))) found = pos;
      });
      return found;
    },
    [value, exact] as const,
  );

/** A snapshot of the drawn breaks that survives a one-pixel rounding difference. */
export const shape = async (page: Page) =>
  (await boundariesOf(page)).map((b) => ({ pos: b.pos, height: Math.round(b.height), split: Math.round(b.split), nested: !!b.nested }));

/** Selection range straddling the first spacer: a few characters above it and a few below. */
export const aroundSpacer = (page: Page, selector: string) =>
  editorOf(page).evaluate((el: any, sel: string) => {
    const spacer = el.querySelector(sel) as HTMLElement;
    const view = el.editor.view;
    const parent = spacer.parentNode!;
    const at = view.posAtDOM(parent, Array.prototype.indexOf.call(parent.childNodes, spacer)) as number;
    const texts: { start: number; end: number }[] = [];
    el.editor.state.doc.descendants((node: any, pos: number) => {
      if (node.isText) texts.push({ start: pos, end: pos + node.nodeSize });
    });
    const inside = texts.find((t) => t.start < at && at < t.end);
    if (inside) return { from: Math.max(inside.start, at - 3), to: Math.min(inside.end, at + 3) };
    const above = [...texts].reverse().find((t) => t.end <= at)!;
    const below = texts.find((t) => t.start >= at)!;
    return { from: Math.max(above.start, above.end - 3), to: Math.min(below.end, below.start + 3) };
  }, selector);

/** A second measuring pass (a typed and deleted character) leaves every drawn break as it was. */
export async function stableAfterRemeasure(page: Page, selector: string) {
  const before = await shape(page);
  const { from } = await aroundSpacer(page, selector);
  await editorOf(page).evaluate((el: any, at: number) => {
    el.editor.chain().insertContentAt(at, "x").run();
    el.editor.chain().deleteRange({ from: at, to: at + 1 }).run();
  }, from);
  await settle(page);
  await settle(page);
  expect(await shape(page)).toEqual(before);
}

/**
 * At each toolbar zoom in `zooms` every page starts at its text top. Then, at 100, a second measuring pass (a letter
 * typed where the text starting `prefix` starts, and deleted) leaves every drawn break as it was.
 */
export async function holdsAtEveryZoom(page: Page, prefix: string, zooms: number[]) {
  for (const zoom of zooms) {
    await setZoom(page, zoom);
    await settle(page);
    await settle(page);
    const starts = await pageStartsOk(page, 1);
    expect(starts.ok, `zoom ${zoom}: worst ${starts.worst}`).toBe(true);
  }
  await setZoom(page, 100);
  await settle(page);
  const before = await shape(page);
  const at = await textStart(page, prefix);
  await editorOf(page).evaluate((el: any, pos: number) => {
    el.editor.chain().insertContentAt(pos, "x").run();
    el.editor.chain().deleteRange({ from: pos, to: pos + 1 }).run();
  }, at);
  await settle(page);
  await settle(page);
  expect(await shape(page)).toEqual(before);
}

/**
 * Types 200 x's and returns, for each, the milliseconds from its keydown to the editor's update. The caller puts the
 * caret where the typing goes first.
 */
export async function keystrokeSamples(page: Page, editor: Locator): Promise<number[]> {
  await editor.evaluate((element: any) => {
    const ed = element.editor;
    const sync: number[] = [];
    let started: number | null = null;
    const key = (event: KeyboardEvent) => {
      if (event.key === "x") started = performance.now();
    };
    const update = () => {
      if (started !== null) {
        sync.push(performance.now() - started);
        started = null;
      }
    };
    element.addEventListener("keydown", key);
    ed.on("update", update);
    (window as any).__stopSamples = () => {
      element.removeEventListener("keydown", key);
      ed.off("update", update);
      return sync;
    };
  });
  await editor.pressSequentially("x".repeat(200));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200)))));
  return page.evaluate(() => (window as any).__stopSamples() as number[]);
}

/** One typing script: "x" at `position`, the saved entry while it is in, then Backspace. */
export async function typingScript(page: Page, position: number): Promise<unknown> {
  const original = await docJson(page);
  await selectRange(page, position);
  await page.keyboard.type("x");
  await settle(page);
  const saved = await savedEntry(page);
  // The keystroke landed: the document differs while "x" is in it.
  expect(await docJson(page)).not.toEqual(original);
  await page.keyboard.press("Backspace");
  await settle(page);
  return saved;
}

/** Cut across [from, to] and undo, then Delete across it and undo: each changes the document, Undo gives `original` back. */
export async function cutAndDeleteUndo(page: Page, from: number, to: number, original: unknown) {
  for (const key of ["ControlOrMeta+x", "Delete"]) {
    await selectRange(page, from, to);
    await page.keyboard.press(key);
    await settle(page);
    expect(await docJson(page)).not.toEqual(original);
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    expect(await docJson(page)).toEqual(original);
  }
}

export type Note = { id: string; text: string };

/** One short line of text per paragraph: a page holds about 30 of them, and no paragraph ever splits. */
export const lines = (count: number) => Array.from({ length: count }, (_, i) => para(`Line ${i + 1} of the page test`));

/** A copy of `blocks` where block `at` also carries a reference to note `id`. */
export const withRefs = (blocks: any[], refs: [at: number, id: string][]) =>
  blocks.map((block, i) => {
    const mine = refs.filter(([at]) => at === i);
    if (!mine.length) return block;
    return { ...block, content: [...block.content, ...mine.map(([, id]) => ({ type: "footnoteReference", attrs: { id } }))] };
  });

/**
 * Puts `blocks` in every section, `footnotes` in the project's research data and the note placement (when one is
 * given) in its settings, reloads, and turns page view on.
 */
export async function openWithNotes(page: Page, blocks: unknown[], footnotes: Note[], placement?: "foot" | "end") {
  await page.evaluate(
    ({ content, list, placement }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      p.entries.forEach((entry: any) => {
        if (entry.kind !== "section") return;
        entry.content = { type: "doc", content };
        entry.text = content
          .map((b: any) => (b.content ?? []).map((c: any) => c.text ?? "").join(""))
          .join("\n");
      });
      p.research = { ...(p.research ?? {}), sources: [], notes: [], footnotes: list };
      if (placement) p.documentSettings = { ...(p.documentSettings ?? {}), notes: placement };
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("folio.lastProject", p.id);
      localStorage.setItem("personal-word.prose-check", "false");
    },
    { content: blocks, list: footnotes, placement },
  );
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
  await setPageView(page, true);
  await expect(page.locator(".is-paged").first()).toBeVisible();
  await settle(page);
  await settle(page);
}
