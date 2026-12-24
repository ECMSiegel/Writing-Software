import { useEffect, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import { reportsUnzoomedRects, scrollBarWidth, totalZoom } from "../components/floating";
import type { PageLayout, paperGeometry } from "./formatting";
import { pageAtMiddle } from "./currentPage";
import { useLineHold } from "./useLineHold";
import { useHeldEditor } from "./useSectionWindow";

export function usePaneScale({
  editor,
  viewport,
  rulerRef,
  layout,
  geometry,
  fitScale,
  setFitScale,
  setCurrentPage,
  rulerShown,
  focusMode,
  currentPage,
  sheets,
  pageStatusRef,
  hasPageStatus,
  liveEditors,
  layoutKey,
  scrollBy,
}: {
  editor: Editor | null;
  viewport: RefObject<HTMLDivElement | null>;
  rulerRef: RefObject<HTMLDivElement | null>;
  layout: PageLayout;
  geometry: ReturnType<typeof paperGeometry>;
  fitScale: number;
  setFitScale: Dispatch<SetStateAction<number>>;
  setCurrentPage: Dispatch<SetStateAction<number>>;
  rulerShown: boolean;
  focusMode: boolean;
  currentPage: number;
  sheets: number;
  pageStatusRef: MutableRefObject<((status: { current: number; total: number }) => void) | undefined>;
  hasPageStatus: boolean;
  /** SC-6 (thing 6): in the mode, every live body's editor; absent, the one `editor`. */
  liveEditors?: Editor[];
  /** Changes whenever a setting may have moved words on the page (pageVars.ts). */
  layoutKey: string;
  /** In the mode: the section window's scroll. */
  scrollBy?: (dy: number) => void;
}) {
  useEffect(() => {
    // A pane narrower than the page scales the paper down (CSS zoom) instead
    // of scrolling sideways.
    const element = viewport.current;
    // WS-19 (W20): below the 25% floor the sheet is wider than the pane, so the viewport is marked
    // data-clipped and the pane scrolls sideways (editor.css); leaving that, the sideways scroll goes back to 0.
    const unclip = () => {
      if (!element?.hasAttribute("data-clipped")) return;
      element.removeAttribute("data-clipped");
      const scroller = element.closest(".writer-scroll");
      if (scroller) scroller.scrollLeft = 0;
    };
    if (!element || layout.mode !== "pages") {
      unclip();
      setFitScale(1);
      return;
    }
    const fit = () => {
      const style = getComputedStyle(element);
      // The scroll bar counts whether it shows or not: a size that depended on it would change the text's height,
      // and with it whether the bar shows.
      const available =
        element.closest<HTMLElement>(".writer-scroll")!.offsetWidth -
        scrollBarWidth() -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      const natural = (geometry.width * layout.zoom) / 100;
      const next = Math.min(1, Math.max(0.25, available / natural));
      if (available < natural * 0.25) element.setAttribute("data-clipped", "");
      else unclip();
      setFitScale((previous) =>
        Math.abs(previous - next) < 0.001 ? previous : next,
      );
    };
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();
    return () => {
      observer.disconnect();
      unclip();
    };
  }, [editor, layout.mode, layout.zoom, geometry.width]);
  // The pinned ruler (the strip in page view) covers the top of the scroller, so ProseMirror must keep
  // the caret below it: scrollMargin/scrollThreshold top = the ruler's drawn
  // height (measured, since CSS zoom scales it). Off: ProseMirror's defaults.
  useEffect(() => {
    const targets = liveEditors ?? (editor ? [editor] : []);
    if (!targets.some((e) => !e.isDestroyed)) return;
    const ruler = rulerShown && !focusMode ? rulerRef.current : null;
    const apply = () => {
      // WebKit reports the zoomed ruler's height in its own zoomed space (drawn / zoom).
      const height = ruler
        ? ruler.getBoundingClientRect().height *
          (reportsUnzoomedRects() ? totalZoom(ruler) : 1)
        : 0;
      for (const target of targets) {
        if (target.isDestroyed) continue;
        target.view.setProps({
          scrollMargin: height ? { top: height + 5, right: 5, bottom: 5, left: 5 } : 5,
          scrollThreshold: height ? { top: height + 5, right: 0, bottom: 0, left: 0 } : 0,
        });
      }
    };
    apply();
    if (!ruler) return;
    const observer = new ResizeObserver(apply);
    observer.observe(ruler);
    return () => observer.disconnect();
  }, [editor, liveEditors, rulerShown, focusMode, layout.mode, layout.zoom, fitScale]);
  useEffect(() => {
    // Pages stack vertically and an ancestor scrolls. Listen on the document
    // and use only scrollers that hold this Writer's pages (in split view the
    // other pane's scroll must not move this pane's page number).
    if (layout.mode !== "pages") return;
    // WS-5: the page under the middle of the view (W8).
    const read = (scroller: Element) => {
      const element = viewport.current;
      if (!element) return;
      const padding = parseFloat(getComputedStyle(element).paddingTop) || 0;
      // The viewport itself is not zoomed, so its box is in screen px.
      const offset =
        scroller === element
          ? element.scrollTop - padding
          : scroller.getBoundingClientRect().top -
            (element.getBoundingClientRect().top + padding);
      const pitch =
        (geometry.height + geometry.gap) * (layout.zoom / 100) * fitScale;
      setCurrentPage(pageAtMiddle(offset, scroller.clientHeight, pitch, sheets));
    };
    const onScroll = (event: Event) => {
      const element = viewport.current;
      const scroller = event.target;
      if (
        !element ||
        !(scroller instanceof Element) ||
        !scroller.contains(element)
      )
        return;
      read(scroller);
    };
    document.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    // Right before any scroll, and again when the scroll area changes size.
    const scroller = viewport.current?.closest(".writer-scroll");
    const observer = scroller ? new ResizeObserver(() => read(scroller)) : null;
    if (scroller) {
      read(scroller);
      observer!.observe(scroller);
    }
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      observer?.disconnect();
    };
  }, [layout.mode, layout.zoom, fitScale, geometry.height, geometry.gap, sheets]);
  // The line being read stays where it is when the pane, the zoom, the view, Focus mode or a document setting (margins,
  // spacing, typeface) changes the page. In the mode the section window writes the scroll too: the hold goes through the
  // window's own `scrollBy`, so the two agree.
  const held = useHeldEditor(editor, liveEditors, viewport);
  useLineHold({ editor: held, viewport, scrollBy, deps: [layoutKey, focusMode, fitScale] });
  useEffect(() => {
    pageStatusRef.current?.({
      current: Math.min(currentPage, sheets),
      total: sheets,
    });
  }, [currentPage, sheets, hasPageStatus]);
}
