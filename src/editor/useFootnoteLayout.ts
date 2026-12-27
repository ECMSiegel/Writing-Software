import { useEffect, useState, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import { onFacesChange } from "../fonts/registry";
import type { PageLayout } from "./formatting";
import { paginate, paginationKey, setNoteHeights } from "./pagination";
import { offsetWithin } from "./pageMeasure";

export type FootnotePlan = {
  /** Note space kept at the bottom of each page, by page index (0 for a page without notes). */
  reserves: number[];
  pages: { page: number; ids: string[] }[];
  /**
   * Note placement "end" (card RP-19): where the one block of notes is drawn.
   * `top` is px from the paper's top, `page` the page it starts on, `height` its height.
   */
  end?: { top: number; page: number; height: number };
};

type Geometry = {
  width: number;
  height: number;
  margin: number;
  contentWidth: number;
  contentHeight: number;
  gap: number;
};

const RESERVES_ATTRIBUTE = "data-footnote-reserves";
/** The block's rule (1 px) and the 4 px under it, which the measured rows do not include. */
const ENDNOTE_RULE = 5;
/** Gap between the last paragraph and the endnotes. */
const ENDNOTE_GAP = 24;

/**
 * Hands the page planner the height of every note and shows the plan it
 * returns (card RP-15). The planner sizes the note space of each page from the
 * notes whose references land on it, in one pass: nothing here retries.
 * The space per page is also written as `data-footnote-reserves="72,0,60"`
 * on the paper element.
 */
export function useFootnoteLayout({
  editor,
  layout,
  geometry,
  documentSettings,
  placement,
  editingNote,
  notesKey,
  paperRef,
  measureRef,
}: {
  editor: Editor | null;
  layout: PageLayout;
  geometry: Geometry;
  documentSettings: unknown;
  placement: "foot" | "end";
  editingNote: string | null;
  notesKey: string;
  paperRef: RefObject<HTMLDivElement | null>;
  measureRef: RefObject<HTMLDivElement | null>;
}) {
  const [plan, setPlan] = useState<FootnotePlan | null>(null);
  const [overlong, setOverlong] = useState(false);

  useEffect(() => {
    const paper = paperRef.current;
    if (!editor || layout.mode !== "pages") {
      setPlan(null);
      setOverlong(false);
      paper?.removeAttribute(RESERVES_ATTRIBUTE);
      return;
    }
    const view = editor.view;
    let active = true;
    let frame = 0;
    let last = new Map<string, number>();
    let listHeight = 0;
    let planned = false;
    const atEnd = placement === "end";
    // Endnotes: one block after the last paragraph; if it does not fit under it on its page,
    // the whole block starts on the next page (it never splits between notes).
    const endBlock = () => {
      const surface = view.dom;
      const height = listHeight + ENDNOTE_RULE;
      const lastChild = surface.lastElementChild as HTMLElement | null;
      const bottom = lastChild ? offsetWithin(lastChild, surface) + lastChild.offsetHeight : 0;
      const pitch = geometry.height + geometry.gap;
      // The surface's y 0 is page 0's text top, so page p's text spans p * pitch .. p * pitch + contentHeight.
      let page = Math.max(0, Math.floor(bottom / pitch));
      let top = (Number.isFinite(bottom) ? bottom : 0) + ENDNOTE_GAP;
      if (top + height > page * pitch + geometry.contentHeight) {
        page += 1;
        top = page * pitch;
      }
      return { top: top + geometry.margin, page, height };
    };
    // Shows what the planner last decided. Cheap: it only reads the plugin's state.
    const publish = () => {
      const paperEl = paperRef.current;
      if (!active || !paperEl) return;
      const state = paginationKey.getState(editor.state);
      const reserves = state?.reserves ?? [];
      const next: FootnotePlan = {
        reserves,
        pages: (state?.pageNotes ?? []).flatMap((ids, page) => (ids.length ? [{ page, ids }] : [])),
        ...(atEnd && listHeight > 0 ? { end: endBlock() } : {}),
      };
      const attribute = reserves.map((reserve) => Math.round(reserve * 100) / 100).join(",");
      if (paperEl.getAttribute(RESERVES_ATTRIBUTE) !== (attribute || null)) {
        if (attribute) paperEl.setAttribute(RESERVES_ATTRIBUTE, attribute);
        else paperEl.removeAttribute(RESERVES_ATTRIBUTE);
      }
      setPlan((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
      setOverlong(!!state?.overlong);
    };
    const measure = () => {
      if (!active || !paperRef.current) return;
      const surfaceRect = view.dom.getBoundingClientRect();
      const scale = surfaceRect.width / geometry.contentWidth || 1;
      const heights = new Map<string, number>();
      measureRef.current?.querySelectorAll<HTMLElement>("[data-note-id]").forEach((el) => {
        heights.set(el.dataset.noteId ?? "", el.getBoundingClientRect().height / scale);
      });
      // The plugin plans again by itself after every edit; only a change in the
      // notes themselves needs another pass.
      listHeight = atEnd
        ? (measureRef.current?.querySelector<HTMLElement>(".footnote-list")?.getBoundingClientRect().height ?? 0) / scale
        : 0;
      // Endnotes take no room on any page: the planner is given no note heights.
      const changed =
        !atEnd &&
        (heights.size !== last.size ||
        [...heights].some(([id, height]) => Math.abs(height - (last.get(id) ?? -1)) >= 0.25));
      if (atEnd && !planned) {
        // First pass in this mode: plan once without notes (the cleanup below forgot them).
        planned = true;
        for (let pass = 0; pass < 3 && paginate(view); pass++);
      }
      if (changed) {
        last = heights;
        setNoteHeights(view, heights);
        // Moving the spacers moves later blocks a pixel or so; the plugin's own
        // follow-up frames only follow edits, so settle here (as they do: twice).
        for (let pass = 0; pass < 3 && paginate(view); pass++);
      }
      publish();
    };
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(run);
    observer.observe(view.dom);
    editor.on("update", run);
    // The plugin's own passes (after an edit or a resize) change the plan too.
    editor.on("transaction", publish);
    document.fonts.ready.then(run);
    const stopFaces = onFacesChange(run);
    run();
    return () => {
      active = false;
      observer.disconnect();
      stopFaces();
      editor.off("update", run);
      editor.off("transaction", publish);
      cancelAnimationFrame(frame);
      setNoteHeights(view, null);
    };
  }, [
    editor,
    layout.mode,
    layout.paper,
    layout.margin,
    layout.margins?.top,
    layout.margins?.right,
    layout.margins?.bottom,
    layout.margins?.left,
    layout.zoom,
    documentSettings,
    placement,
    editingNote,
    notesKey,
  ]);

  return { plan, overlong };
}
