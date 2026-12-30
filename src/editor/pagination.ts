// Vertical page view: one ProseMirror flow drawn as stacked pages. The plugin
// measures page units and inserts a spacer widget before the first one
// of each new page, so the editor keeps one DOM, one undo history and normal
// caret movement. Geometry comes from CSS variables on `.editor-paper`.
import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { DecorationSet, type EditorView } from "@tiptap/pm/view";
import { onFacesChange } from "../fonts/registry";
import { arrowAcrossGap, clickHeaderCopy, clickSpacer, deleteAcrossBreak, noteSelection } from "./pageKeys";
import { forgetKept, measureKept } from "./pageKept";
import { resetMarginCache } from "./pageMeasure";
import { planPages } from "./pagePlanner";
import { paginationKey, type Boundary, type NotePlan, type PaginationState } from "./pageState";
import { buildSpacers } from "./pageSpacers";

// The planner, the measuring helpers and the spacer builder live in their own
// files (card RP-1); every name this file exported before is still exported here.
export { planPages, type BlockBox, type PageGeometry, type PlannedBoundary } from "./pagePlanner";
export { glyphLines, offsetWithin } from "./pageMeasure";

export { paginationKey, type Boundary, type NotePlan, type PaginationState } from "./pageState";
export { clickSpacer, menuPositionInCell } from "./pageKeys";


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

/** Whether two plans give the pages the same note space and the same notes. */
export function sameNotes(a: NotePlan, b: NotePlan) {
  const x = a.reserves ?? [];
  const y = b.reserves ?? [];
  return (
    x.length === y.length &&
    x.every((r, i) => Math.abs(r - y[i]) < 0.5) &&
    !!a.overlong === !!b.overlong &&
    JSON.stringify(a.pageNotes ?? []) === JSON.stringify(b.pageNotes ?? [])
  );
}

/** The heights of the notes each view's footnote layout last measured, by note id. */
const noteHeights = new WeakMap<EditorView, Map<string, number>>();

/**
 * Hands the planner the height each note needs (unzoomed px), so it can keep
 * that much room under the page its reference lands on. Stores them only: the
 * caller runs `paginate` afterwards. `null` forgets them.
 */
export function setNoteHeights(view: EditorView, heights: Map<string, number> | null) {
  if (heights) noteHeights.set(view, heights);
  else noteHeights.delete(view);
}

/** Measures the editor's page units and plans its pages. */
export function computeBoundaries(view: EditorView): {
  boundaries: Boundary[];
  pageCount: number;
} & NotePlan {
  const none = { boundaries: [], pageCount: 1 };
  const surface = view.dom as HTMLElement;
  const paper = surface.closest<HTMLElement>(".editor-paper");
  const scroller = surface.closest<HTMLElement>(".is-paged");
  if (!paper || !scroller) {
    forgetKept(view);
    return none;
  }
  // A spacer inside a paragraph forces a line break. Where the paragraph was
  // edited, or after the text width changed, that break may no longer fall
  // where the line would wrap, so those spacers are hidden while measuring.
  const state = paginationKey.getState(view.state);
  const dirty = clean.get(view) === state?.dirty ? null : state?.dirty;
  const all = rewrap.has(view);
  if (all) forgetKept(view);
  // The top-level blocks the edit touched, from the start of the first to the end of the last.
  let low = Infinity;
  let high = -Infinity;
  if (dirty)
    view.state.doc.forEach((node, offset) => {
      if (offset > dirty.to || offset + node.nodeSize < dirty.from) return;
      low = Math.min(low, offset);
      high = offset + node.nodeSize;
    });
  const hidden: HTMLElement[] = [];
  for (const spacer of surface.querySelectorAll<HTMLElement>(".page-spacer[data-inline]")) {
    const b = state?.boundaries[Number(spacer.dataset.index)];
    if (all || !b || (b.pos > low && b.pos < high)) {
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
): { boundaries: Boundary[]; pageCount: number } & NotePlan {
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
  const heights = noteHeights.get(view);
  const { units: blocks, nested, lineStart, restore } = measureKept(
    view,
    surface,
    scale,
    heights?.size ? heights : undefined,
  );
  // Nested spacers stay hidden until the lines are read below (they are read lazily).
  try {
    if (blocks.some((b) => Number.isNaN(b.top))) {
      forgetKept(view);
      return none;
    }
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
        boundaries.push(nested(b.pos) ? { ...b, nested: true } : b);
        continue;
      }
      const pos = lineStart(b.pos, line);
      // A line start that cannot be found leaves the paragraph running across the gap.
      if (pos !== null) boundaries.push({ ...b, pos, inline: true });
    }
    const { reserves, pageNotes, overlong } = plan;
    return { boundaries, pageCount: plan.pageCount, ...(reserves && { reserves, pageNotes, overlong }) };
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
  if (view.isDestroyed) return false;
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
    current.pageCount === next.pageCount &&
    sameNotes(current, next)
  )
    return false;
  view.dispatch(
    view.state.tr.setMeta(paginationKey, next).setMeta("addToHistory", false),
  );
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
              | ({ boundaries: Boundary[]; pageCount: number } & NotePlan)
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
                ...(b.repeat && { repeat: { ...b.repeat, pos: tr.mapping.map(b.repeat.pos, -1) } }),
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
            mousedown: (view, event) => clickSpacer(view, event) || clickHeaderCopy(view, event),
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
          const remeasure = () => {
            rewrap.add(view);
            schedule();
          };
          document.fonts?.ready.then(remeasure);
          const stopFaces = onFacesChange(remeasure);
          schedule();
          return {
            update(view, prev) {
              noteSelection(view, prev);
              if (view.state.doc !== prev.doc) schedule();
              else if (pending.get(view) && !view.composing) schedule();
            },
            destroy() {
              observer.disconnect();
              stopFaces();
              cancelAnimationFrame(frame);
            },
          };
        },
      }),
    ];
  },
});
