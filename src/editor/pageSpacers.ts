// Draws page spacers as widget decorations (card RP-1; moved out of
// pagination.ts, whose `build` became `buildSpacers`). A boundary becomes one
// of three element shapes: a `div` between blocks, a `span[data-inline]` inside
// a paragraph, or (when it has `row`) a `tr > td[colspan]` between table rows.
// The row shape is not used yet. A spacer inside a block quote carries covers
// (card RP-6) that hide the quote's bar over the page gap and its margins.
import type { EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Boundary } from "./pagination";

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

export function buildSpacers(doc: EditorState["doc"], boundaries: Boundary[]) {
  if (!boundaries.length) return DecorationSet.empty;
  return DecorationSet.create(
    doc,
    boundaries.map((b, index) =>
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
    ),
  );
}
