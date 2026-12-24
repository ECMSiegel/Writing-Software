import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/react";
import { drawnSpan } from "../caretScroll";
import { drawnEdges, reportsUnzoomedRects, totalZoom } from "../components/floating";
import { drawnIn, lineSpan } from "../editor/restorePlace";
import type { Annotation } from "../model";
import { commentHighlightsKey } from "./commentHighlights";
import { getCommentView, useCommentView } from "./commentViewStore";

/** Everything here is in drawn px from the top of the first sheet, so a scroll changes none of it. */
export type CommentPlaces = {
  /** Where the column begins in the scrolled content: the first sheet's top and right edge. */
  top: number;
  right: number;
  /** The right end of the pane, counted as `right` is. */
  pane: number;
  /** The end of the page, and the height of the ruler strip that stays at the top of the pane. */
  bottom: number;
  strip: number;
  /** The line each comment's words begin on; null: its section is here and holds its words no more. */
  tops: Map<string, number | null>;
  /** Where the sheets of each section on the page begin and end. */
  sections: Map<string, { top: number; bottom: number }>;
};

/** An element's drawn edges on screen, also in an engine that reports a zoomed element unzoomed. */
function drawn(el: Element) {
  const r = el.getBoundingClientRect();
  const zoom = totalZoom(el);
  const unzoomed = reportsUnzoomedRects();
  return { ...drawnSpan({ start: r.top, end: r.bottom }, zoom, unzoomed), right: drawnEdges(r, zoom, unzoomed).right };
}

/**
 * Where the words of `comments` stand (K8.1). Measured in a frame after the words or the page can have moved, never
 * for a scroll; each pass adds 1 to `data-measures` on the layer. `on` false: nothing is measured.
 */
export function useCommentPositions({ on, editors, comments, viewportRef, layerRef, layoutKey }: {
  on: boolean;
  editors: Record<string, Editor | null>;
  comments: Annotation[];
  viewportRef: RefObject<HTMLDivElement | null>;
  layerRef: RefObject<HTMLDivElement | null>;
  layoutKey: string;
}): CommentPlaces | null {
  const [places, setPlaces] = useState<CommentPlaces | null>(null);
  const list = useRef(comments);
  list.current = comments;
  const moved = useRef(() => {});
  const now = useRef(() => {});
  const { draft } = useCommentView();

  useLayoutEffect(() => {
    // Its own ref is not set yet when this runs for the first time: the layer is its last child.
    const scroller = layerRef.current?.parentElement;
    const viewport = viewportRef.current;
    if (!on || !scroller || !viewport) return;
    let frame = 0;
    let passes = Number(layerRef.current?.dataset.measures ?? 0);
    let was = "";
    const measure = (): CommentPlaces | null => {
      const paper = viewport.querySelector(".editor-paper");
      if (!paper?.getClientRects().length) return null;
      const down = scroller.scrollTop - scroller.getBoundingClientRect().top;
      // In Scroll through sections the first sheet drawn need not be the first of the manuscript.
      const top = drawn(viewport.querySelector(".section-scroll") ?? paper).start + down;
      const strip = viewport.querySelector(".is-paged > .ruler-strip");
      const tops: CommentPlaces["tops"] = new Map();
      const sections: CommentPlaces["sections"] = new Map();
      const level = (editor: Editor, id: string, pos: number) => {
        const line = lineSpan(editor, pos);
        if (line) tops.set(id, line.start + down - top);
      };
      for (const [entryId, editor] of Object.entries(editors)) {
        if (!editor || editor.isDestroyed || !drawnIn(editor)) continue;
        const sheet = editor.view.dom.closest(".editor-paper");
        if (sheet) {
          const { start, end } = drawn(sheet);
          sections.set(entryId, { top: start + down - top, bottom: end + down - top });
        }
        // The highlights hold where each comment's words are now, also while they are being typed.
        const marks = new Map(commentHighlightsKey.getState(editor.state)?.map((m) => [m.id, m.from]));
        for (const { id, entryId: section, anchor } of list.current) {
          if (section !== entryId || anchor?.status !== "attached" || anchor.lost) continue;
          const from = marks.get(id);
          if (from === undefined) tops.set(id, null);
          else level(editor, id, from);
        }
        // The draft is not in the list. With its words gone it stays where they were.
        const { draft } = getCommentView();
        if (draft?.entryId === entryId && draft.anchor) level(editor, draft.id, Math.min(draft.anchor.from, editor.state.doc.content.size));
      }
      const right = drawn(paper).right - scroller.getBoundingClientRect().left + scroller.scrollLeft;
      return { top, right, pane: scroller.scrollLeft + scroller.clientWidth, bottom: drawn(viewport).end + down - top, strip: strip ? drawn(strip).end - drawn(strip).start : 0, tops, sections };
    };
    const pass = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      const next = measure();
      if (layerRef.current) layerRef.current.dataset.measures = String(++passes);
      const now = next && JSON.stringify([next.top, next.right, next.pane, next.bottom, next.strip, [...next.tops], [...next.sections].map(([id, s]) => [id, s.top, s.bottom])]);
      if (!now || now === was) return;
      was = now;
      setPlaces(next);
    };
    // Drawn in the same frame, so a card never trails its words.
    const soon = () => { frame ||= requestAnimationFrame(() => flushSync(pass)); };
    moved.current = soon;
    now.current = pass;
    pass();
    const resize = new ResizeObserver(soon);
    for (const el of [scroller, viewport, ...viewport.querySelectorAll(".editor-paper, .writing-surface")]) resize.observe(el);
    // The strip "A footnote is too long" comes and goes above the page.
    const strips = new MutationObserver(soon);
    strips.observe(scroller, { childList: true });
    const live = Object.values(editors).filter((e) => e && !e.isDestroyed) as Editor[];
    // Not only typing: the page breaks and the highlights are drawn again by a transaction of their own.
    const onTransaction = ({ transaction }: { transaction: { docChanged: boolean; selectionSet: boolean } }) => {
      if (transaction.docChanged || !transaction.selectionSet) soon();
    };
    for (const editor of live) editor.on("transaction", onTransaction);
    return () => {
      moved.current = now.current = () => {};
      cancelAnimationFrame(frame);
      resize.disconnect();
      strips.disconnect();
      for (const editor of live) editor.off("transaction", onTransaction);
    };
  }, [on, editors, viewportRef, layerRef]);
  useLayoutEffect(() => moved.current(), [comments, draft?.anchor, layoutKey]);
  // A new draft is there before the next key.
  useLayoutEffect(() => void (draft && now.current()), [draft?.id]);
  return on ? places : null;
}
