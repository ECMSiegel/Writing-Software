// Page units: the document is walked through a registry of
// collectors, one per node type. A collector either emits units for the
// node's children (and returns true) or returns false, and the node is then
// one unit, as before (a top-level block).
//
// Nested spacers (card RP-3, plan D3): a break inside a list, quote or table
// is a block spacer that carries `data-measure-hide`. The layout the
// planner works on has no such spacers, so they are hidden while measuring
// (`restore` shows them again); before that, the gap each one leaves around its
// neighbours is read, so the planner sets a spacer's height by measured, not
// guessed, margins.
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { getMargins, glyphLines, offsetWithin } from "./pageMeasure";
import type { BlockBox, NoteRef } from "./pagePlanner";
import { collectList } from "./pageUnitsList";
import { collectQuote } from "./pageUnitsQuote";
import { collectTable } from "./pageUnitsTable";

export type UnitContext = {
  view: EditorView;
  surface: HTMLElement;
  scale: number;
  noteHeights?: Pick<Map<string, number>, "get">;
};

type At = [node: ProseMirrorNode, offset: number, dom: HTMLElement, depth: number];

/**
 * Given to `api.descend`: called once for every unit found beneath the node, with
 * that unit's element and the element that starts at the unit's position (the
 * unit's own, or the outer item, row or list it sits first in: a block spacer
 * before the unit is drawn just before that element, in its parent), and returns
 * fields to put on it. A `bar` list is added to the ones the outer hooks gave
 * (outermost first); any other field replaces.
 */
export type LeafHook = (dom: HTMLElement, starter: HTMLElement) => Partial<BlockBox> | undefined;

/**
 * `offset` is the document position before `node`; `dom` is its element;
 * `depth` is 0 for a top-level node. `api.leaf` makes the node (or any other
 * node the collector names) one unit, `extra` setting optional fields such as
 * `row`, `bar`, `repeat`, `heading` or `notes` on it; `api.descend` walks the
 * node's children through the registry (its optional last argument is a
 * `LeafHook` for every unit beneath). Returns true when it emitted units for
 * the children, false when the node is to be one unit.
 */
export type UnitCollector = (
  node: ProseMirrorNode,
  offset: number,
  dom: HTMLElement,
  depth: number,
  ctx: UnitContext,
  api: {
    leaf: (...args: [...At, extra?: Partial<BlockBox>]) => void;
    descend: (...args: [...At, perLeaf?: LeafHook]) => void;
  },
) => boolean;

/** Keyed by node type name. A test may replace an entry and put it back. */
export const collectors: Record<string, UnitCollector> = {
  bulletList: collectList,
  orderedList: collectList,
  listItem: collectList,
  blockquote: collectQuote,
  table: collectTable,
};

/**
 * The position of the OUTERMOST node that starts exactly where the node at
 * `offset` starts: the first block of item 3 is item 3's start, the first row
 * is the table's start. A break before a unit is then a sibling of the item,
 * row, quote or table, never wedged between a bullet and its text.
 */
function outerStart(view: EditorView, offset: number) {
  const doc = view.state.doc;
  let pos = offset;
  let $pos = doc.resolve(pos);
  while ($pos.depth > 0 && $pos.parentOffset === 0) {
    pos = $pos.before();
    $pos = doc.resolve(pos);
  }
  return pos;
}

/**
 * Measures the document's units in unzoomed px from the surface top. The four
 * arrays are parallel: unit i, its element, its lazy glyph lines and its
 * `natural` y mapping.
 *
 * Nested block spacers (list items, quote paragraphs and table rows) are
 * hidden while the units are measured: the planner works on the layout without
 * them. Before hiding, the gap each one leaves around the units next to it is
 * read and becomes those units' `mt` / `mb` (plan D3). The line boxes in
 * `glyphs` are read lazily, so the spacers stay hidden until the caller has
 * finished planning and calls `restore` (in a `finally`).
 *
 * `only` names some top-level blocks, in document order: the others are not looked at
 * (pageKept.ts), and a note counts at every one of its references. `asIs` hides nothing: good for lines only.
 */
export function measureUnits(
  view: EditorView,
  surface: HTMLElement,
  scale: number,
  noteHeights?: Pick<Map<string, number>, "get">,
  only?: { node: ProseMirrorNode; offset: number; dom: HTMLElement }[],
  asIs = false,
): {
  units: BlockBox[];
  doms: HTMLElement[];
  glyphs: (() => ReturnType<typeof glyphLines>)[];
  natural: ((y: number) => number)[];
  /** Shows the nested spacers measuring hid. Safe to call twice. */
  restore: () => void;
} {
  type Found = { node: ProseMirrorNode; offset: number; dom: HTMLElement; depth: number; extra?: Partial<BlockBox> };
  const found: Found[] = [];
  const ctx: UnitContext = { view, surface, scale, noteHeights };
  const within = (selector: string) =>
    (only?.map((block) => block.dom) ?? [surface]).flatMap((el) => Array.from(el.querySelectorAll<HTMLElement>(selector)));

  // Step 1: list the units. This reads no layout.
  const hooks: LeafHook[] = [];
  const leaf = (node: ProseMirrorNode, offset: number, dom: HTMLElement, depth: number, extra?: Partial<BlockBox>) => {
    let all = extra;
    let starter = dom;
    if (hooks.length && depth > 0) {
      const at = outerStart(view, offset);
      const el = at === offset ? dom : view.nodeDOM(at);
      if (el instanceof HTMLElement) starter = el;
    }
    for (const hook of hooks) {
      const more = hook(dom, starter);
      if (!more) continue;
      const bar = more.bar && [...(all?.bar ?? []), ...more.bar];
      all = { ...all, ...more, ...(bar && { bar }) };
    }
    found.push({ node, offset, dom, depth, extra: all });
  };
  const descend = (node: ProseMirrorNode, offset: number, _dom: HTMLElement, depth: number, perLeaf?: LeafHook) => {
    if (perLeaf) hooks.push(perLeaf);
    try {
      node.forEach((child, childOffset) => visit(child, offset + 1 + childOffset, depth + 1));
    } finally {
      if (perLeaf) hooks.pop();
    }
  };
  const api = { leaf, descend };
  const visit = (node: ProseMirrorNode, offset: number, depth: number, dom = view.nodeDOM(offset)) => {
    if (!(dom instanceof HTMLElement)) return;
    if (collectors[node.type.name]?.(node, offset, dom, depth, ctx, api)) return;
    leaf(node, offset, dom, depth);
  };
  /** The last unit of each block of `only`. */
  const lastOf: number[] = [];
  if (only)
    for (const { node, offset, dom } of only) {
      visit(node, offset, 0, dom);
      lastOf.push(found.length - 1);
    }
  else view.state.doc.forEach((node, offset) => visit(node, offset, 0));

  // The unit's position, and the element that starts at it (the unit's own,
  // unless the unit sits first inside an outer node): a spacer directly above
  // that element is the unit's break.
  const posOf = (f: Found) => (f.depth === 0 ? f.offset : outerStart(view, f.offset));
  const starterOf = (f: Found, pos: number) => {
    const starter = pos === f.offset ? f.dom : view.nodeDOM(pos);
    return starter instanceof HTMLElement ? starter : f.dom;
  };
  const spacerOrNull = (el: Element | null) => (el?.classList.contains("page-spacer") ? (el as HTMLElement) : null);
  const spacerAbove = (starter: HTMLElement) => spacerOrNull(starter.previousElementSibling);
  const positions = found.map(posOf);
  const starters = found.map((f, i) => starterOf(f, positions[i]));

  // Step 2, every spacer still showing: the distance a block spacer leaves
  // below the unit above it (`mb`) and above the unit below it (`mt`), for the
  // nested units next to it (the unit across may be a top-level block). Unzoomed
  // px; top-level blocks keep their computed margins.
  const measuredMt: (number | undefined)[] = [];
  const measuredMb: (number | undefined)[] = [];
  const readBelow = (i: number, spacerRect: DOMRect) => {
    const before = found[i];
    if (!before || before.depth === 0) return;
    const mb = (spacerRect.top - before.dom.getBoundingClientRect().bottom) / scale;
    if (mb >= 0) measuredMb[i] = mb;
  };
  found.forEach((f, i) => {
    const spacer = spacerAbove(starters[i]);
    if (!spacer || spacer.dataset?.inline) return;
    const spacerRect = spacer.getBoundingClientRect();
    if (f.depth > 0) {
      const mt = (f.dom.getBoundingClientRect().top - spacerRect.bottom) / scale;
      if (mt >= 0) measuredMt[i] = mt;
    }
    // The last item of a list above a top-level block carries the list's own bottom margin.
    if (!only || starters[i].parentElement !== surface) readBelow(i - 1, spacerRect);
  });
  // With `only`, the block below a spacer may be one that is not looked at, and the unit before it in `found` far away.
  only?.forEach((block, k) => {
    const spacer = spacerOrNull(block.dom.nextElementSibling);
    if (spacer && lastOf[k] >= 0) readBelow(lastOf[k], spacer.getBoundingClientRect());
  });

  // Step 3: hide the nested spacers, so the layout measured is the natural one.
  const hidden: HTMLElement[] = [];
  const restore = () => {
    for (const el of hidden) el.style.display = "";
    hidden.length = 0;
  };
  for (const el of asIs ? [] : within("[data-measure-hide]")) {
    if (el.style.display === "none") continue;
    el.style.display = "none";
    hidden.push(el);
  }

  try {
    const surfaceRect = surface.getBoundingClientRect();
    // Spacers inside a paragraph push its later lines and every later block
    // down. Planning works on the layout without them, so their heights (client
    // px) are taken back out: `inner` maps each paragraph to its spacers and
    // `above` is the total of the spacers in earlier paragraphs.
    const inner = new Map<Element, { top: number; height: number }[]>();
    const unitDoms = new Set<Element>(found.map((f) => f.dom));
    for (const spacer of within(".page-spacer[data-inline]")) {
      if (spacer.style.display === "none") continue;
      // The unit the spacer sits in: its nearest ancestor that is a unit (a paragraph, also one inside a list item).
      let block: Element | null = spacer.parentElement;
      while (block && block !== surface && !unitDoms.has(block)) block = block.parentElement;
      if (!block || block === surface) continue;
      const r = spacer.getBoundingClientRect();
      const list = inner.get(block) ?? [];
      list.push({ top: r.top, height: r.height });
      inner.set(block, list);
    }
    let above = 0;
    // A note counts once, at its first reference; an id the map does not know is ignored.
    const noted = new Set<string>();
    const units: BlockBox[] = [];
    const doms: HTMLElement[] = [];
    const glyphOf: (() => ReturnType<typeof glyphLines>)[] = [];
    const naturalOf: ((y: number) => number)[] = [];

    found.forEach(({ node, dom, depth, extra }, index) => {
      const margins = getMargins(dom);
      const rect = dom.getBoundingClientRect();
      const layoutTop = offsetWithin(dom, surface);
      const preciseTop = (rect.top - surfaceRect.top) / scale;
      const precise = Math.abs(preciseTop - layoutTop) <= 1.5;
      const own = inner.get(dom) ?? [];
      const ownHeight = own.reduce((sum, s) => sum + s.height, 0);
      // Client y inside this paragraph as it would be without its spacers.
      const natural = (y: number) =>
        own.reduce((v, s) => (s.top < y - 0.5 ? v - s.height : v), y);
      const height = (precise ? rect.height : dom.offsetHeight * scale) / scale - ownHeight / scale;
      let measured: ReturnType<typeof glyphLines> | null = null;
      const glyphs = () => (measured ??= glyphLines(dom, natural));
      // A hidden spacer is not in the layout measured here: no spacer above.
      const spacerOver = spacerAbove(starters[index]);
      const name = node.type.name;
      const unit: BlockBox = {
        pos: positions[index],
        top: (precise ? preciseTop : layoutTop) - above / scale,
        height,
        mt: measuredMt[index] ?? margins.mt,
        mb: measuredMb[index] ?? margins.mb,
        spacer: !!spacerOver && !spacerOver.dataset?.measureHide,
        pageBreak: name === "pageBreak",
        heading: name === "heading",
        lines:
          name === "paragraph" || name === "codeBlock"
            ? () => {
                // Line box k ends where its lowest glyph ends plus the same
                // space the last line has below its glyphs.
                const { bottoms } = glyphs();
                const bottom = rect.bottom - ownHeight;
                const end = bottom - (bottoms[bottoms.length - 1] ?? bottom);
                return [0, ...bottoms.slice(0, -1).map((y) => (y + end - rect.top) / scale)];
              }
            : undefined,
      };
      if (depth > 0) unit.depth = depth;
      if (extra) Object.assign(unit, extra);
      if (noteHeights) {
        const notes: NoteRef[] = [];
        for (const ref of dom.querySelectorAll<HTMLElement>("[data-footnote-id]")) {
          const id = ref.dataset.footnoteId ?? "";
          const height = noteHeights.get(id);
          if (height === undefined || (!only && noted.has(id))) continue;
          noted.add(id);
          const note: NoteRef = { id, height };
          // The line the reference is on: the last line that starts at or above its middle. Finding it reads the
          // glyphs of the whole paragraph, so it waits until the planner asks (only a paragraph that is split needs it).
          if (unit.lines) {
            const r = ref.getBoundingClientRect();
            const y = (natural(r.top + r.height / 2) - rect.top) / scale;
            const tops = unit.lines;
            let found: number | undefined;
            Object.defineProperty(note, "line", {
              enumerable: true,
              get: () => {
                if (found === undefined) {
                  const t = tops();
                  let line = 0;
                  while (line + 1 < t.length && t[line + 1] <= y) line++;
                  found = line;
                }
                return found;
              },
            });
          }
          notes.push(note);
        }
        if (notes.length) unit.notes = notes;
      }
      units.push(unit);
      doms.push(dom);
      glyphOf.push(glyphs);
      naturalOf.push(natural);
      above += ownHeight;
    });
    return { units, doms, glyphs: glyphOf, natural: naturalOf, restore };
  } catch (error) {
    restore();
    throw error;
  }
}
