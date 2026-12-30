// What the page passes measured, block by block, so that a key press measures only the paragraphs it touched.
// A top-level block's numbers are kept, by its element, while all of this holds; else it is measured again:
//  - the element shows the same document node, and nothing was changed inside it: typed letters, footnote numbers,
//    in-text citations, highlights, prose marks, focus dimming and the page breaks themselves (a break forces the
//    line it stands in, so lines measured around it are old once it moves) all write in it, and `changed` sees it;
//  - a list, quote or table has a break right above and right below it, or not, as it had (plan D3 measures that space);
//  - the page looks the same: width, zoom, screen, loaded fonts and every attribute around the text (`lookOf`);
//  - it holds only the kinds of node in STILL. A picture gets its height when it arrives, and nothing is written then.
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { firstCharBelow, offsetWithin } from "./pageMeasure";
import type { BlockBox, NoteRef } from "./pagePlanner";
import { measureUnits } from "./pageUnits";

const STILL = new Set(["text", "hardBreak", "footnoteReference", "paragraph", "heading", "codeBlock", "bulletList", "orderedList", "listItem", "blockquote", "table", "tableRow", "tableHeader", "tableCell", "horizontalRule", "pageBreak"]);

/** One unit's numbers. `box` counts `pos`, `top` and `repeat.pos` from the start of its block; `starts` is where each line starts, by line. */
type Unit = { box: BlockBox; dom: HTMLElement; splits: boolean; tops?: number[]; starts: Map<number, number | null>; notes: { id: string; line?: number }[] };
type Block = {
  node: ProseMirrorNode;
  dom: HTMLElement;
  offset: number;
  beside: string;
  units: Unit[];
  /** The block that stood above when `gap`, the space between the two, was read. null: none did, and `gap` is the top. */
  above?: Block | null;
  gap: number;
};
type Store = { look: string; faces: FontFace[]; blocks: WeakMap<Node, Block>; changed: MutationObserver; turn: number };

const stores = new WeakMap<EditorView, Store>();
/** A net under all this: each pass measures this many of the kept blocks again, the next ones each time, and every block if one was wrong. */
const AGAIN = 10;
/** While a block is measured every note counts; which ones have a height is looked up in each pass. */
const EVERY_NOTE = { get: () => 0 };

/** The next pass measures every block. */
export function forgetKept(view: EditorView) {
  const store = stores.get(view);
  if (store) store.blocks = new WeakMap();
}

/** Everything around the text that can change how it is laid out. */
function lookOf(surface: HTMLElement, scale: number) {
  let look = `${window.devicePixelRatio} ${scale} ${surface.getBoundingClientRect().width}`;
  for (let el: Element | null = surface; el; el = el.parentElement)
    for (const { name, value } of el.attributes)
      // The surface's own class tells only of the focus; the page count and the notes' space are answers of the passes.
      if (!(el === surface && name === "class") && name !== "data-footnote-reserves") look += `\n${name}=${value.replace(/--page-count:[^;]*/, "")}`;
  return look;
}

/**
 * `measureUnits` takes the box of a unit where it agrees with `offsetTop` to 1.5 px, and whole px where not. At another zoom
 * than 100% rounding alone can make them differ by `most`, and by twice that for a table's rows, which are placed in the
 * table: what it takes could then change with a unit's place. Nothing is kept when that can happen, or when the last
 * blocks are further off than rounding explains (a zoom read as 1.04412 adds up down a long section).
 */
function unsteady(surface: HTMLElement, scale: number) {
  if (scale === 1) return false;
  const most = 0.5 / scale + 0.5;
  const { top } = surface.getBoundingClientRect();
  const last = Array.from(surface.children).slice(-20) as HTMLElement[];
  return most > 1.5 || !!surface.querySelector("table") || last.some((el) => Math.abs((el.getBoundingClientRect().top - top) / scale - offsetWithin(el, surface)) > most + 0.02);
}

/** What is kept of the view, without the blocks that can no longer be trusted. */
function keptOf(view: EditorView, surface: HTMLElement, scale: number) {
  const look = lookOf(surface, scale);
  const faces = [...document.fonts].filter((face) => face.status === "loaded");
  let store = stores.get(view);
  const drop = (records: MutationRecord[]) => {
    for (const { target } of records) {
      // A spacer between blocks is hidden for every measuring, and what stands in it does not count. One inside a paragraph
      // is hidden only where the text was edited: that paragraph is measured again as it then stands, with its break.
      if ((target instanceof Element ? target : target.parentElement)?.closest(".page-spacer:not([data-inline]), .page-repeat")) continue;
      let el: Node | null = target;
      while (el && el.parentNode !== surface) el = el.parentNode;
      if (el) stores.get(view)?.blocks.delete(el);
    }
  };
  if (!store) {
    stores.set(view, (store = { look, faces, blocks: new WeakMap(), changed: new MutationObserver(drop), turn: 0 }));
    store.changed.observe(surface, { subtree: true, childList: true, characterData: true, attributes: true });
  }
  drop(store.changed.takeRecords());
  if (unsteady(surface, scale) || store.look !== look || store.faces.length !== faces.length || faces.some((face, i) => face !== store.faces[i]))
    Object.assign(store, { look, faces, blocks: new WeakMap() });
  return store;
}

const isSpacer = (el: Element | null) => !!el?.classList.contains("page-spacer");

/** Measures the document's units as `measureUnits` does, but reads only the blocks that are not kept. */
export function measureKept(view: EditorView, surface: HTMLElement, scale: number, noteHeights?: Map<string, number>) {
  const store = keptOf(view, surface, scale);
  const kept = store.blocks;
  const { turn } = store;
  store.turn = turn + AGAIN < view.state.doc.childCount ? turn + AGAIN : 0;
  // The editor's own list of what it draws, in document order: `nodeDOM` counts from the first block for each one.
  const drawn = (view as unknown as { docView?: { children: { node?: ProseMirrorNode; nodeDOM: Node | null }[] } }).docView?.children.filter((d) => d.node) ?? [];
  const blocks: Block[] = [];
  const stale: Block[] = [];
  /** What the net's blocks measured last time. */
  const was = new Map<Block, Block>();
  view.state.doc.forEach((node, offset, i) => {
    const dom = drawn[i]?.node === node ? drawn[i].nodeDOM : view.nodeDOM(offset);
    if (!(dom instanceof HTMLElement)) return;
    const beside = node.isTextblock || node.isLeaf ? "" : `${isSpacer(dom.previousElementSibling)} ${isSpacer(dom.nextElementSibling)}`;
    const old = kept.get(dom);
    const good = old?.node === node && old.beside === beside;
    const again = i >= turn && i < turn + AGAIN;
    let block = old!;
    if (!good || again) stale.push((block = { node, dom, offset, beside, units: [], gap: 0 }));
    if (good && again) was.set(block, old);
    block.offset = offset;
    blocks.push(block);
  });
  // With so many to measure (the prose marks go away with every key) the spaces between them cost more than the rest would.
  if (stale.length > blocks.length / 3 && stale.length < blocks.length) {
    forgetKept(view);
    return measureKept(view, surface, scale, noteHeights);
  }

  const now = measureUnits(view, surface, scale, EVERY_NOTE, stale);
  /** Kept blocks whose lines were asked for, measured once more as they stand: a line's place in its paragraph is the same with the breaks around it. */
  const late = new Map<Block, typeof now>();
  try {
    /** Where the units of each block measured in this pass start in `now`. */
    const first = new Map<Block, number>();
    let n = 0;
    for (const block of stale) {
      first.set(block, n);
      const from = now.units[n];
      for (; n < now.units.length && now.units[n].pos < block.offset + block.node.nodeSize; n++) {
        const { lines, notes, repeat, ...box } = now.units[n];
        block.units.push({
          box: { ...box, pos: box.pos - block.offset, top: box.top - from.top, ...(repeat && { repeat: { ...repeat, pos: repeat.pos - block.offset } }) },
          dom: now.doms[n],
          splits: !!lines,
          starts: new Map(),
          notes: notes?.map(({ id }) => ({ id })) ?? [],
        });
      }
      // The net finds nothing; if it ever does, no kept number is used and a test run hears of it.
      if (was.get(block)?.units.some(({ box }, i) => (["top", "height", "mt", "mb"] as const).some((k) => !(Math.abs(box[k] - block.units[i]?.box[k]) < 0.1)))) {
        if (import.meta.env.DEV) reportError(new Error("A page pass had kept old numbers."));
        now.restore();
        forgetKept(view);
        return measureKept(view, surface, scale, noteHeights);
      }
      let still = STILL.has(block.node.type.name);
      block.node.descendants((node) => void (still &&= STILL.has(node.type.name)));
      if (still) kept.set(block.dom, block);
      else kept.delete(block.dom);
    }
    /** Reads what is asked for late (where lines are): in a block measured before this pass, by measuring that block again. */
    const read = <T>(block: Block, i: number, from: (measured: typeof now, at: number) => T) => {
      const at = first.get(block);
      if (at !== undefined) return from(now, at + i);
      if (!late.has(block)) late.set(block, measureUnits(view, surface, scale, EVERY_NOTE, [block], true));
      return from(late.get(block)!, i);
    };
    const gapOf = (block: Block, above: Block | null) => {
      const at = first.get(block);
      if (at !== undefined && !above) return now.units[at].top;
      const before = above && first.get(above);
      if (at !== undefined && above && typeof before === "number") {
        const last = now.units[before + above.units.length - 1];
        return now.units[at].top - last.top - last.height;
      }
      const { top } = block.units[0].dom.getBoundingClientRect();
      if (!above) return (top - surface.getBoundingClientRect().top) / scale;
      const last = above.units[above.units.length - 1];
      const own = Array.from(last.dom.querySelectorAll<HTMLElement>(".page-spacer[data-inline]")).reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
      return (top - last.dom.getBoundingClientRect().top - own) / scale - last.box.height;
    };

    // The document put together again.
    const units: BlockBox[] = [];
    const places = new Map<number, { block: Block; i: number }>();
    const noted = new Set<string>();
    let above: Block | null = null;
    let bottom = 0;
    for (const block of blocks) {
      if (!block.units.length) continue;
      // Across a spacer the planner uses the two blocks' margins, not the space between them.
      const spacer = isSpacer(block.dom.previousElementSibling);
      if (!spacer && block.above !== above) {
        block.gap = gapOf(block, above);
        block.above = above;
      }
      const top: number = bottom + (spacer ? 0 : block.gap);
      block.units.forEach((u, i) => {
        const { repeat } = u.box;
        const unit: BlockBox = { ...u.box, pos: u.box.pos + block.offset, top: top + u.box.top, spacer: !i && spacer };
        if (repeat) unit.repeat = { ...repeat, pos: repeat.pos + block.offset };
        if (u.splits) unit.lines = () => (u.tops ??= read(block, i, (m, at) => m.units[at].lines!()));
        const notes: NoteRef[] = [];
        u.notes.forEach((kept, k) => {
          const height = noteHeights?.get(kept.id);
          if (height === undefined || noted.has(kept.id)) return;
          noted.add(kept.id);
          const note: NoteRef = { id: kept.id, height };
          if (u.splits) Object.defineProperty(note, "line", { enumerable: true, get: () => (kept.line ??= read(block, i, (m, at) => m.units[at].notes![k].line)) });
          notes.push(note);
        });
        if (notes.length) unit.notes = notes;
        units.push(unit);
        places.set(unit.pos, { block, i });
        bottom = unit.top + unit.height;
      });
      above = block;
    }
    return {
      units,
      restore: now.restore,
      /** Whether the unit at `pos` stands inside a list, quote or table, not first in it. */
      nested: (pos: number) => places.get(pos)!.block.offset !== pos,
      /** The document position where line `line` of the unit at `pos` starts, or null. */
      lineStart(pos: number, line: number) {
        const { block, i } = places.get(pos)!;
        const { starts, dom } = block.units[i];
        if (!starts.has(line)) {
          const start = read(block, i, (m, at) => {
            const { bottoms, lineHeight } = m.glyphs[at]();
            return firstCharBelow(view, dom, bottoms[line - 1] + lineHeight / 4, m.natural[at]);
          });
          starts.set(line, start === null ? null : start - block.offset);
        }
        const start = starts.get(line)!;
        return start === null ? null : start + block.offset;
      },
    };
  } catch (error) {
    now.restore();
    throw error;
  }
}
