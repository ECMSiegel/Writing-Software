import { useEffect, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import type { PageLayout, paperGeometry } from "./formatting";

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
}) {
  useEffect(() => {
    // A pane narrower than the page scales the paper down (CSS zoom) instead
    // of scrolling sideways.
    const element = viewport.current;
    if (!element || layout.mode !== "pages") {
      setFitScale(1);
      return;
    }
    const fit = () => {
      const style = getComputedStyle(element);
      const available =
        element.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      const natural = (geometry.width * layout.zoom) / 100;
      const next = Math.min(1, Math.max(0.25, available / natural));
      setFitScale((previous) =>
        Math.abs(previous - next) < 0.001 ? previous : next,
      );
    };
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();
    return () => observer.disconnect();
  }, [editor, layout.mode, layout.zoom, geometry.width]);
  // The pinned ruler (the strip in page view) covers the top of the scroller, so ProseMirror must keep
  // the caret below it: scrollMargin/scrollThreshold top = the ruler's drawn
  // height (measured, since CSS zoom scales it). Off: ProseMirror's defaults.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const ruler = rulerShown && !focusMode ? rulerRef.current : null;
    const apply = () => {
      if (editor.isDestroyed) return;
      // WebKit reports the zoomed ruler's height in its own zoomed space (drawn / zoom).
      const height = ruler
        ? ruler.getBoundingClientRect().height *
          (reportsUnzoomedRects() ? totalZoom(ruler) : 1)
        : 0;
      editor.view.setProps({
        scrollMargin: height ? { top: height + 5, right: 5, bottom: 5, left: 5 } : 5,
        scrollThreshold: height ? { top: height + 5, right: 0, bottom: 0, left: 0 } : 0,
      });
    };
    apply();
    if (!ruler) return;
    const observer = new ResizeObserver(apply);
    observer.observe(ruler);
    return () => observer.disconnect();
  }, [editor, rulerShown, focusMode, layout.mode, layout.zoom, fitScale]);
  useEffect(() => {
    // Pages stack vertically and an ancestor scrolls. Listen on the document
    // and use only scrollers that hold this Writer's pages (in split view the
    // other pane's scroll must not move this pane's page number).
    if (layout.mode !== "pages") return;
    const onScroll = (event: Event) => {
      const element = viewport.current;
      const scroller = event.target;
      if (
        !element ||
        !(scroller instanceof Element) ||
        !scroller.contains(element)
      )
        return;
      const padding = parseFloat(getComputedStyle(element).paddingTop) || 0;
      // The viewport itself is not zoomed, so its box is in screen px.
      const offset =
        scroller === element
          ? element.scrollTop - padding
          : scroller.getBoundingClientRect().top -
            (element.getBoundingClientRect().top + padding);
      const pitch =
        (geometry.height + geometry.gap) * (layout.zoom / 100) * fitScale;
      setCurrentPage(Math.max(1, Math.floor((offset + pitch / 3) / pitch) + 1));
    };
    document.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    return () =>
      document.removeEventListener("scroll", onScroll, { capture: true });
  }, [layout.mode, layout.zoom, fitScale, geometry.height, geometry.gap]);
  useEffect(() => {
    pageStatusRef.current?.({
      current: Math.min(currentPage, sheets),
      total: sheets,
    });
  }, [currentPage, sheets, hasPageStatus]);
}
