// Vertical page view: one ProseMirror flow drawn as stacked pages. The plugin
// measures top-level blocks and inserts a spacer widget before the first block
// of each new page, so the editor keeps one DOM, one undo history and normal
// caret movement. Geometry comes from CSS variables on `.editor-paper`.
import { Extension } from "@tiptap/core";
import {
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
} from "@tiptap/pm/state";
import type { ResolvedPos } from "@tiptap/pm/model";
import { DecorationSet, type EditorView } from "@tiptap/pm/view";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import { firstCharBelow, resetMarginCache } from "./pageMeasure";
import { planPages } from "./pagePlanner";
import { buildSpacers } from "./pageSpacers";
import { measureUnits } from "./pageUnits";

// The planner, the measuring helpers and the spacer builder live in their own
// files (card RP-1); every name this file exported before is still exported here.
export { planPages, type BlockBox, type PageGeometry, type PlannedBoundary } from "./pagePlanner";
export { glyphLines, offsetWithin } from "./pageMeasure";

/**
 * A page boundary at `pos`: before a block, or (`inline`) before the first
 * character of a paragraph's line when the paragraph runs on to the next
 * page. `height` is the spacer's height in unzoomed layout px; `split` is
 * where, from the spacer's top, the page above ends (a click above it belongs
 * to that page, below it to the next).
 */
export type Boundary = {
  pos: number;
  height: number;
  split: number;
  inline?: boolean;
  /** The spacer sits inside a list, quote or table (not between top-level blocks). */
  nested?: boolean;
  /** Draw the spacer as a table row of this many columns. Not used yet. */
  row?: { columns: number };
  /** Draw a copy of the header row at `pos` after the spacer. Not used yet. */
  repeat?: { pos: number; height: number };
  /** One entry per quote the unit sits in, measured. Not used yet. */
  bar?: { left: number; width: number; blockLeft?: number }[];
};
type PaginationState = {
  boundaries: Boundary[];
  pageCount: number;
  decorations: DecorationSet;
  /** Document range edited since the spacers were last placed. */
  dirty: { from: number; to: number } | null;
};
export const paginationKey = new PluginKey<PaginationState>("pagination");

const px = (style: CSSStyleDeclaration, name: string) =>
  parseFloat(style.getPropertyValue(name)) || 0;

/**
 * Whether two boundary lists place every page alike. Heights are compared as
 * running totals: each spacer moves every later page, so differences below
 * the tolerance must not add up (at a fit zoom such as 1.1495 Chromium's
 * blocks come out about 0.3 px a page shorter, which drifted 4 px by page 13).
 */
export function sameBoundaries(a: Boundary[], b: Boundary[]) {
  if (a.length !== b.length) return false;
  let drift = 0;
  return a.every((x, i) => {
    drift += x.height - b[i].height;
    return (
      x.pos === b[i].pos &&
      !!x.inline === !!b[i].inline &&
      !!x.row === !!b[i].row &&
      x.repeat?.pos === b[i].repeat?.pos &&
      Math.abs(drift) < 0.5 &&
      Math.abs(x.split - b[i].split) < 0.5
    );
  });
}

/** Measures the editor's top-level blocks and plans its pages. */
export function computeBoundaries(view: EditorView): {
  boundaries: Boundary[];
  pageCount: number;
} {
  const none = { boundaries: [], pageCount: 1 };
  const surface = view.dom as HTMLElement;
  const paper = surface.closest<HTMLElement>(".editor-paper");
  const scroller = surface.closest<HTMLElement>(".is-paged");
  if (!paper || !scroller) return none;
  // A spacer inside a paragraph forces a line break. Where the paragraph was
  // edited, or after the text width changed, that break may no longer fall
  // where the line would wrap, so those spacers are hidden while measuring.
  const state = paginationKey.getState(view.state);
  const dirty = clean.get(view) === state?.dirty ? null : state?.dirty;
  const all = rewrap.has(view);
  const hidden: HTMLElement[] = [];
  for (const spacer of surface.querySelectorAll<HTMLElement>(".page-spacer[data-inline]")) {
    const b = state?.boundaries[Number(spacer.dataset.index)];
    let stale = all || !b;
    if (!stale && dirty && b!.pos <= view.state.doc.content.size) {
      const $pos = view.state.doc.resolve(b!.pos);
      if ($pos.depth >= 1)
        stale = $pos.before(1) <= dirty.to && $pos.after(1) >= dirty.from;
    }
    if (stale) {
      spacer.style.display = "none";
      hidden.push(spacer);
    }
  }
  // Nested spacers are hidden inside `measure`; the scroll position is kept for them too.
  if (!hidden.length && !surface.querySelector("[data-measure-hide]")) return measure(view, surface, paper);
  const scrollTop = scroller.scrollTop;
  try {
    return measure(view, surface, paper);
  } finally {
    const moved = scroller.scrollTop !== scrollTop;
    for (const spacer of hidden) spacer.style.display = "";
    if (moved) scroller.scrollTop = scrollTop;
  }
}

function measure(
  view: EditorView,
  surface: HTMLElement,
  paper: HTMLElement,
): { boundaries: Boundary[]; pageCount: number } {
  const none = { boundaries: [], pageCount: 1 };
  const vars = getComputedStyle(paper);
  // Sub-pixel unzoomed px: rect offsets from the surface divided by the
  // paper's exact CSS zoom. Engines differ on whether rects include zoom, so
  // the rendered/layout width ratio picks zoom or 1; offsetTop (whole px,
  // unzoomed in every engine) guards the result.
  const surfaceRect = surface.getBoundingClientRect();
  const zoom = parseFloat(vars.zoom) || 1;
  const ratio = surface.offsetWidth ? surfaceRect.width / surface.offsetWidth : 1;
  const scale = Math.abs(ratio - zoom) <= Math.abs(ratio - 1) ? zoom : 1;
  const { units: blocks, doms, glyphs: glyphOf, natural: naturalOf, restore } = measureUnits(view, surface, scale);
  // Nested spacers stay hidden until the lines are read below (they are read lazily).
  try {
    if (blocks.some((b) => Number.isNaN(b.top))) return none;
    const plan = planPages(blocks, {
      pageHeight: px(vars, "--page-height"),
      gap: px(vars, "--page-gap"),
      margin: px(vars, "--page-margin"),
      marginTop: px(vars, "--page-margin-top") || px(vars, "--page-margin"),
      marginBottom: px(vars, "--page-margin-bottom") || px(vars, "--page-margin"),
      reserve: px(vars, "--footnote-reserve"),
    });
    const boundaries: Boundary[] = [];
    for (const { line, ...b } of plan.boundaries) {
      if (line === undefined) {
        // A break in front of a unit that is not the first thing in its block (an item inside a list) is nested.
        const nested = view.state.doc.resolve(b.pos).depth > 0;
        boundaries.push(nested ? { ...b, nested: true } : b);
        continue;
      }
      const index = blocks.findIndex((x) => x.pos === b.pos);
      const { bottoms, lineHeight } = glyphOf[index]();
      const pos = firstCharBelow(
        view,
        doms[index],
        bottoms[line - 1] + lineHeight / 4,
        naturalOf[index],
      );
      // A line start that cannot be found leaves the paragraph running across the gap.
      if (pos !== null) boundaries.push({ ...b, pos, inline: true });
    }
    return { boundaries, pageCount: plan.pageCount };
  } finally {
    restore();
  }
}

const pending = new WeakMap<EditorView, boolean>();
/** Views whose text width changed: every spacer inside a paragraph is re-measured. */
const rewrap = new WeakSet<EditorView>();
/** The dirty range each view last measured, so an unchanged layout is not re-measured as edited. */
const clean = new WeakMap<EditorView, PaginationState["dirty"]>();

/**
 * Measure now and dispatch new spacers if they changed. Synchronous. While an
 * input method is composing (accents, press-and-hold, CJK) nothing is
 * dispatched; the plugin measures again when the composition ends.
 * `fresh` drops cached margins after a layout or document-setting change.
 */
export function paginate(view: EditorView, fresh = false): boolean {
  if ((view as EditorView & { isDestroyed?: boolean }).isDestroyed) return false;
  if (fresh) {
    resetMarginCache();
    rewrap.add(view);
  }
  if (view.composing) {
    pending.set(view, true);
    return false;
  }
  pending.delete(view);
  const next = computeBoundaries(view);
  const current = paginationKey.getState(view.state);
  rewrap.delete(view);
  clean.set(view, current?.dirty ?? null);
  if (
    current &&
    sameBoundaries(current.boundaries, next.boundaries) &&
    current.pageCount === next.pageCount
  )
    return false;
  view.dispatch(
    view.state.tr.setMeta(paginationKey, next).setMeta("addToHistory", false),
  );
  return true;
}

/** Click on a spacer: above the page's lower edge = end of that page, else the next page's start. */
export function clickSpacer(view: EditorView, event: MouseEvent) {
  const spacer = (event.target as Element | null)?.closest?.(".page-spacer");
  if (!(spacer instanceof HTMLElement) || !view.dom.contains(spacer))
    return false;
  const boundary =
    paginationKey.getState(view.state)?.boundaries[Number(spacer.dataset.index)];
  if (!boundary) return false;
  const rect = spacer.getBoundingClientRect();
  // clientY is drawn px. Native WebKit reports rects inside the zoomed page in drawn / zoom
  // (OF7), so bring the spacer's top and height to drawn px first (Chromium: scale is 1).
  const scale = reportsUnzoomedRects() ? totalZoom(spacer) : 1;
  const rectTop = rect.top * scale;
  const rectHeight = rect.height * scale;
  const height = parseFloat(spacer.style.height) || rect.height || 1;
  const local = (event.clientY - rectTop) * (height / (rectHeight || height));
  const before = local < Number(spacer.dataset.split);
  // Inside a paragraph the page's last line ends at the same position the next
  // page's first line starts, and the caret there is drawn on the next page;
  // one character back keeps it on the page that was clicked.
  const $pos = view.state.doc.resolve(
    before && boundary.inline ? Math.max(boundary.pos - 1, view.state.doc.resolve(boundary.pos).start()) : boundary.pos,
  );
  const target = Selection.near($pos, before ? -1 : 1);
  const selection =
    event.shiftKey && target instanceof TextSelection
      ? TextSelection.create(
          view.state.doc,
          view.state.selection.anchor,
          target.head,
        )
      : target;
  event.preventDefault();
  view.focus();
  view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
  return true;
}

/** Where a table right-click lands. Under native WebKit zoom, posAtCoords compares unzoomed block
 * rects with drawn px and answers "after the table" (OF7), so when it misses the cell the clicked
 * cell's own start is used. Chromium and zoom 1 keep the old rule (posAtCoords, else the cell). */
export function menuPositionInCell(view: EditorView, cell: Element, x: number, y: number, inCell: ($pos: ResolvedPos) => boolean): number {
  const at = view.posAtCoords({ left: x, top: y })?.pos;
  if (at == null) return view.posAtDOM(cell, 0);
  if (reportsUnzoomedRects() && totalZoom(cell) !== 1 && !inCell(view.state.doc.resolve(at))) return view.posAtDOM(cell, 0);
  return at;
}

/**
 * Client rectangle of the character after `pos`, if it is text. At a mark or
 * spacer boundary the DOM position is between elements, so the first text
 * after it (outside widgets and atoms) is used.
 */
function charRect(view: EditorView, pos: number) {
  let { node, offset } = view.domAtPos(pos, 1);
  if (node.nodeType !== Node.TEXT_NODE || offset >= (node as Text).data.length) {
    const block = view.domAtPos(view.state.doc.resolve(pos).start()).node;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const start = node.nodeType === Node.TEXT_NODE ? node : node.childNodes[offset] ?? null;
    let text: Node | null = null;
    if (start) {
      walker.currentNode = start;
      text = start.nodeType === Node.TEXT_NODE && start !== node ? start : walker.nextNode();
    } else if (node !== block) {
      walker.currentNode = node;
      text = walker.nextNode();
      while (text && node.contains(text)) text = walker.nextNode();
    }
    while (text && text.parentElement?.closest('[contenteditable="false"]'))
      text = walker.nextNode();
    if (!text || !(text as Text).data.length) return null;
    node = text;
    offset = 0;
  }
  const range = document.createRange();
  range.setStart(node, offset);
  range.setEnd(node, offset + 1);
  const rects = range.getClientRects();
  return rects[rects.length - 1] ?? null;
}

/**
 * Up or Down from a line next to a page gap moves to the nearest line across
 * the gap. WebKit's own line movement skips page 1's last line when it moves
 * up from page 2's first line, so the plugin moves the caret itself there.
 */
function arrowAcrossGap(view: EditorView, event: KeyboardEvent) {
  const up = event.key === "ArrowUp";
  if ((!up && event.key !== "ArrowDown") || event.altKey || event.metaKey || event.ctrlKey)
    return false;
  const { selection, doc } = view.state;
  if (!(selection instanceof TextSelection)) return false;
  const caret = view.coordsAtPos(selection.head);
  const line = caret.bottom - caret.top;
  for (const spacer of view.dom.querySelectorAll<HTMLElement>(".page-spacer")) {
    const rect = spacer.getBoundingClientRect();
    if (!rect.height) continue;
    const prev = spacer.dataset.inline ? null : spacer.previousElementSibling;
    // Bottom of the last line above the gap, top of the first line below it.
    const next = spacer.dataset.inline ? null : spacer.nextElementSibling;
    const above = prev instanceof HTMLElement ? prev.getBoundingClientRect().bottom : rect.top;
    const below = next instanceof HTMLElement ? next.getBoundingClientRect().top : rect.bottom;
    let y: number | null = null;
    if (up && caret.top >= below - 1 && caret.top - below < line) y = above - 2;
    else if (!up && caret.bottom <= above + 1 && above - caret.bottom < line) y = below + 2;
    if (y === null) continue;
    const found = view.posAtCoords({ left: caret.left, top: y });
    if (!found) return false;
    let pos = found.pos;
    const $found = doc.resolve(pos);
    if ($found.parent.inlineContent && pos > $found.start() && pos < $found.end()) {
      // A position where a line wraps (or a page breaks inside a paragraph) is
      // drawn at the start of the lower line; one character back when the
      // target is the upper line (the line of the character before it).
      const end = charRect(view, pos - 1);
      const start = charRect(view, pos);
      if (end && start && end.top !== start.top && Math.abs(y - (end.top + end.bottom) / 2) < Math.abs(y - (start.top + start.bottom) / 2))
        pos -= 1;
    }
    const $pos = doc.resolve(pos);
    const target =
      event.shiftKey && $pos.parent.inlineContent
        ? TextSelection.create(doc, selection.anchor, pos)
        : Selection.near($pos, up ? -1 : 1);
    view.dispatch(view.state.tr.setSelection(target).scrollIntoView());
    return true;
  }
  return false;
}

/**
 * Backspace at the start of the paragraph after a page break, or Delete at the
 * end of the one before it, removes the break (as in Word). ProseMirror would
 * first select the break node, which page view draws as nothing, so the caret
 * seemed to vanish. Page view only: continuous view draws the break.
 */
function deleteAcrossBreak(view: EditorView, event: KeyboardEvent) {
  const back = event.key === "Backspace";
  if ((!back && event.key !== "Delete") || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
    return false;
  if (!view.dom.closest(".is-paged")) return false;
  const { selection, doc } = view.state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const $head = selection.$head;
  if (!$head.parent.isTextblock || $head.depth < 1) return false;
  if (back ? $head.parentOffset !== 0 : $head.parentOffset !== $head.parent.content.size)
    return false;
  const edge = back ? $head.before() : $head.after();
  const $edge = doc.resolve(edge);
  const node = back ? $edge.nodeBefore : $edge.nodeAfter;
  if (!node || node.type.name !== "pageBreak") return false;
  const from = back ? edge - node.nodeSize : edge;
  view.dispatch(view.state.tr.delete(from, from + node.nodeSize).scrollIntoView());
  return true;
}

export const Pagination = Extension.create({
  name: "pagination",
  addProseMirrorPlugins() {
    let schedule: () => void = () => {};
    return [
      new Plugin<PaginationState>({
        key: paginationKey,
        state: {
          init: () => ({
            boundaries: [],
            pageCount: 1,
            decorations: DecorationSet.empty,
            dirty: null,
          }),
          apply(tr, value, _old, newState) {
            const meta = tr.getMeta(paginationKey) as
              | { boundaries: Boundary[]; pageCount: number }
              | undefined;
            if (meta)
              return {
                ...meta,
                decorations: buildSpacers(newState.doc, meta.boundaries),
                dirty: null,
              };
            if (!tr.docChanged) return value;
            const { mapping } = tr;
            let dirty = value.dirty && {
              from: mapping.map(value.dirty.from, -1),
              to: mapping.map(value.dirty.to, 1),
            };
            const widen = (from: number, to: number) => {
              dirty = dirty
                ? { from: Math.min(dirty.from, from), to: Math.max(dirty.to, to) }
                : { from, to };
            };
            tr.steps.forEach((step, i) => {
              const rest = mapping.slice(i + 1);
              mapping.maps[i].forEach((_oldStart, _oldEnd, start, end) =>
                widen(rest.map(start, -1), rest.map(end, 1)),
              );
              // Mark and attribute steps change no positions but can change
              // where lines wrap (bold is wider), so their range counts too.
              const { from, to, pos } = step as { from?: number; to?: number; pos?: number };
              const after = mapping.slice(i);
              if (from !== undefined && to !== undefined)
                widen(after.map(from, -1), after.map(to, 1));
              else if (pos !== undefined) widen(after.map(pos, -1), after.map(pos + 1, 1));
            });
            return {
              ...value,
              dirty,
              boundaries: value.boundaries.map((b) => ({
                ...b,
                pos: tr.mapping.map(b.pos, -1),
              })),
              decorations: value.decorations.map(tr.mapping, tr.doc),
            };
          },
        },
        props: {
          decorations: (state) => paginationKey.getState(state)?.decorations,
          handleKeyDown: (view, event) =>
            deleteAcrossBreak(view, event) || arrowAcrossGap(view, event),
          handleDOMEvents: {
            mousedown: (view, event) => clickSpacer(view, event),
            compositionend: () => {
              // ProseMirror clears `composing` right after this handler.
              schedule();
              return false;
            },
          },
        },
        view: (view) => {
          let frame = 0;
          let width = 0;
          // A dispatch moves later blocks; re-check a couple of times so
          // rounding and the footnote reserve settle, then stop.
          let followUps = 0;
          const run = () => {
            frame = 0;
            const changed = paginate(view);
            if (changed && followUps < 2) {
              followUps += 1;
              frame = requestAnimationFrame(run);
            }
          };
          schedule = () => {
            followUps = 0;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(run);
          };
          const observer = new ResizeObserver(() => {
            const w = (view.dom as HTMLElement).offsetWidth;
            if (w !== width) {
              width = w;
              rewrap.add(view);
              schedule();
            }
          });
          observer.observe(view.dom);
          document.fonts?.ready.then(() => {
            rewrap.add(view);
            schedule();
          });
          schedule();
          return {
            update(view, prev) {
              if (view.state.doc !== prev.doc) schedule();
              else if (pending.get(view) && !view.composing) schedule();
            },
            destroy() {
              observer.disconnect();
              cancelAnimationFrame(frame);
            },
          };
        },
      }),
    ];
  },
});
