import { expect, type Page } from "@playwright/test";
import { create, seedBlocks, setPageView, settle } from "./pages-helpers";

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
      let pos = NaN;
      try {
        pos = el.editor.view.posAtDOM(parent, index);
      } catch {
        // leave NaN: the caller sees it
      }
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
 * spacer by the top of the element after it.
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
      const after = spacer.dataset.inline ? null : (spacer.nextElementSibling as HTMLElement | null);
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
