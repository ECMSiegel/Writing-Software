// Draws page spacers as widget decorations (card RP-1; moved out of
// pagination.ts, whose `build` became `buildSpacers`). A boundary becomes one
// of three element shapes: a `div` between blocks, a `span[data-inline]` inside
// a paragraph, or (when it has `row`) a `tr > td[colspan]` between table rows.
// A spacer inside a block quote carries covers (card RP-6) that hide the quote's
// bar over the page gap and its margins. A boundary with `repeat` (card RP-11) is
// followed by one more widget per header row of its table: a `tr.page-repeat`
// copy of that row, drawn for the eye only (not in the document, not selectable).
import type { EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { Boundary } from "./pagination";
import { headerRowCount } from "./pageUnitsTable";

/** The quotes whose bar crosses the spacer: one per `blockquote` around `pos`, outermost first. */
function quoteCount(doc: EditorState["doc"], pos: number) {
  const $pos = doc.resolve(pos);
  let count = 0;
  for (let depth = $pos.depth; depth > 0; depth--) if ($pos.node(depth).type.name === "blockquote") count++;
  return count;
}

/**
 * Three absolutely placed bands over a quote bar's column: the sheet colour down
 * to the break (`split`), the desk colour across the gap, the sheet colour over
 * the next page's top margin. The gap is read from `--page-gap` by the browser.
 */
function barCovers(bar: { left: number; width: number }, split: number) {
  const band = (top: string, background: string, height?: string) => {
    const el = document.createElement("div");
    el.className = "page-bar-cover";
    Object.assign(el.style, { position: "absolute", pointerEvents: "none", left: `${bar.left}px`, width: `${bar.width}px`, top, background });
    if (height) el.style.height = height;
    else el.style.bottom = "0";
    return el;
  };
  return [
    band("0", "var(--page)", `${split}px`),
    band(`${split}px`, "var(--desk)", "var(--page-gap)"),
    band(`calc(${split}px + var(--page-gap))`, "var(--page)"),
  ];
}

/** A small hash of the text, so a key changes when the header's words do. */
function hashOf(text: string) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Puts a copy of `source`'s cells in `row`, without anything that would make the copy editable or findable. */
function copyCells(source: HTMLElement, row: HTMLElement) {
  const cells = Array.from(source.childNodes, (node) => node.cloneNode(true) as HTMLElement);
  for (const cell of cells) {
    if (!cell.querySelectorAll) continue;
    for (const el of [cell, ...Array.from(cell.querySelectorAll<HTMLElement>("*"))]) {
      for (const name of ["id", "contenteditable", "tabindex", "data-footnote-id"]) el.removeAttribute(name);
      el.classList.remove("selectedCell", "ProseMirror-selectednode", "ProseMirror-separator");
    }
  }
  row.replaceChildren(...cells);
}

const watchers = new WeakMap<Node, MutationObserver>();
/** Each drawn copy's real header row, as it stands now. */
export const copiedRows = new WeakMap<Element, () => HTMLElement | null>();

/**
 * The copy of header row `which` of the table the spacer at `getPos()` sits in. Filled from the real row when it is
 * drawn and again whenever that row changes (typing in the header redraws the copy at once).
 */
function headerCopy(view: EditorView, getPos: () => number | undefined, which: number) {
  const row = document.createElement("tr");
  row.className = "page-repeat";
  row.dataset.measureHide = "true";
  row.contentEditable = "false";
  row.setAttribute("aria-hidden", "true");
  // The copy is a picture: a press goes to the table behind it, and clickHeaderCopy (pageKeys.ts) sends it to the real cell.
  row.style.pointerEvents = "none";
  row.style.userSelect = "none";
  const sourceOf = () => {
    const at = getPos();
    if (at === undefined) return null;
    const $at = view.state.doc.resolve(at);
    if ($at.parent.type.name !== "table") return null;
    let pos = $at.start();
    for (let i = 0; i < which; i++) pos += $at.parent.child(i).nodeSize;
    const dom = view.nodeDOM(pos);
    return dom instanceof HTMLElement && dom.tagName === "TR" ? dom : null;
  };
  copiedRows.set(row, sourceOf);
  let watched: HTMLElement | null = null;
  const fill = () => {
    const source = sourceOf();
    if (!source) return false;
    copyCells(source, row);
    if (source !== watched) {
      watchers.get(row)?.disconnect();
      const watcher = new MutationObserver(fill);
      watcher.observe(source, { childList: true, subtree: true, characterData: true, attributes: true });
      watchers.set(row, watcher);
      watched = source;
    }
    return true;
  };
  // The widget is built while the view is still updating, when the real row may not exist yet.
  if (!fill()) {
    let tries = 0;
    const later = () => {
      if (!fill() && ++tries < 3) requestAnimationFrame(later);
    };
    requestAnimationFrame(later);
  }
  return row;
}

export function buildSpacers(doc: EditorState["doc"], boundaries: Boundary[]) {
  if (!boundaries.length) return DecorationSet.empty;
  return DecorationSet.create(
    doc,
    boundaries.flatMap((b, index) => [
      Decoration.widget(
        b.pos,
        () => {
          const el = document.createElement(b.row ? "tr" : b.inline ? "span" : "div");
          el.className = "page-spacer";
          if (b.inline) el.dataset.inline = "true";
          if (b.nested) {
            el.dataset.nested = "true";
            // The one attribute the measuring step hides nested spacers by.
            el.dataset.measureHide = "true";
          }
          el.contentEditable = "false";
          el.setAttribute("aria-hidden", "true");
          el.dataset.page = String(index + 2);
          el.dataset.index = String(index);
          el.dataset.split = String(b.split);
          el.style.height = `${b.height}px`;
          if (b.row) {
            const cell = document.createElement("td");
            cell.colSpan = b.row.columns;
            cell.style.height = `${b.height}px`;
            el.appendChild(cell);
          }
          const bars = b.bar?.slice(0, quoteCount(doc, b.pos));
          if (bars?.length) {
            el.style.position = "relative";
            // A spacer inside a paragraph sits at the unit's left edge; one before a block, at its parent's content box.
            for (const bar of bars) {
              const at = { left: b.inline ? bar.left : bar.blockLeft ?? bar.left, width: bar.width };
              for (const cover of barCovers(at, b.split)) el.appendChild(cover);
            }
          }
          return el;
        },
        {
          side: -1,
          key: `page-spacer-${b.inline ? "i" : "b"}${index}-${b.height}-${b.split}${b.nested ? "-n" : ""}${b.row ? "-r" : ""}${b.bar ? "-b" + b.bar.map((x) => `${Math.round(x.left)}.${Math.round(x.blockLeft ?? x.left)}.${Math.round(x.width)}`).join("_") : ""}`,
          ignoreSelection: true,
        },
      ),
      ...repeatCopies(doc, b, index),
    ]),
  );
}

/** One `tr.page-repeat` widget per header row of the table `b.repeat` points into, right after the boundary's spacer. */
function repeatCopies(doc: EditorState["doc"], b: Boundary, index: number) {
  if (!b.repeat) return [];
  const table = doc.resolve(b.repeat.pos).parent;
  if (table.type.name !== "table") return [];
  const count = headerRowCount(table);
  return Array.from({ length: count }, (_, which) =>
    Decoration.widget(b.pos, (view, getPos) => headerCopy(view, getPos, which), {
      side: -1,
      key: `page-repeat-${index}-${which}-${Math.round(b.repeat!.height)}-${hashOf(table.child(which).textContent)}`,
      ignoreSelection: true,
      destroy: (node) => {
        watchers.get(node)?.disconnect();
        watchers.delete(node);
      },
    }),
  );
}
