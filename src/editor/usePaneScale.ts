import { useEffect, useLayoutEffect, useRef, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import type { PageLayout, paperGeometry } from "./formatting";
import { pageAtMiddle } from "./currentPage";

type ViewPlace = { block: Element; offset: number };

/** The top of the visible text: the scroller's top, or the bottom of the ruler strip pinned over it. */
function viewTop(scroller: HTMLElement, viewport: HTMLElement) {
  const top = scroller.getBoundingClientRect().top;
  const strip = viewport.querySelector(".ruler-strip");
  const r = strip?.getBoundingClientRect();
  if (!strip || !r?.height) return top;
  return Math.max(top, r.bottom * (reportsUnzoomedRects() ? totalZoom(strip) : 1));
}

/**
 * The innermost block (paragraph, list item, table row) at the top of the view, and how far the view's top
 * sits below its top (unzoomed px). A row or item is used rather than its whole list or table, so a page
 * break that moves inside the table does not move the view by a page.
 */
function readPlace(surface: HTMLElement, scroller: HTMLElement, viewport: HTMLElement): ViewPlace | null {
  const top = viewTop(scroller, viewport);
  const zoom = totalZoom(surface);
  const k = reportsUnzoomedRects() ? zoom : 1;
  let block: Element | undefined;
  for (const child of surface.children) {
    if (child.classList.contains("page-spacer")) continue;
    if (child.getBoundingClientRect().bottom * k > top) {
      block = child;
      break;
    }
  }
  if (!block) return null;
  for (let inner: Element | undefined = block; inner; ) {
    block = inner;
    inner = [...block.children].find((child) => {
      if (child.classList.contains("page-spacer")) return false;
      const r = child.getBoundingClientRect();
      return r.height > 0 && r.top * k <= top && r.bottom * k > top;
    });
  }
  return { block, offset: (top - block.getBoundingClientRect().top * k) / zoom };
}

/** Scrolls so that `place`'s block sits under the view's top as it did, at the zoom drawn now. */
function putPlace(place: ViewPlace, surface: HTMLElement, scroller: HTMLElement, viewport: HTMLElement) {
  if (!place.block.isConnected) return;
  const zoom = totalZoom(surface);
  const k = reportsUnzoomedRects() ? zoom : 1;
  const delta = place.block.getBoundingClientRect().top * k + place.offset * zoom - viewTop(scroller, viewport);
  if (Math.abs(delta) >= 1) scroller.scrollTop += delta;
}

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
      const available =
        element.clientWidth -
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
  // FX-11: a zoom change keeps the line at the top of the view. The scroller keeps its scrollTop, which at
  // another zoom is another place in the text, so the place is read on every scroll and put back for a few
  // frames after the zoom changes, while the fit scale and the page breaks settle. Display only: nothing is saved.
  const place = useRef<ViewPlace | null>(null);
  useEffect(() => {
    const element = viewport.current;
    const scroller = element?.closest<HTMLElement>(".writer-scroll");
    if (!editor || !element || !scroller) return;
    // One read per frame, however many scroll events arrive.
    let frame = 0;
    const read = () => {
      frame = 0;
      if (!editor.isDestroyed) place.current = readPlace(editor.view.dom as HTMLElement, scroller, element);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [editor]);
  const shownZoom = useRef(layout.zoom);
  useLayoutEffect(() => {
    if (shownZoom.current === layout.zoom) return;
    shownZoom.current = layout.zoom;
    const held = place.current;
    const element = viewport.current;
    const scroller = element?.closest<HTMLElement>(".writer-scroll");
    if (!held || !editor || editor.isDestroyed || !element || !scroller) return;
    let frames = 8;
    let frame = 0;
    const put = () => {
      if (!editor.isDestroyed) putPlace(held, editor.view.dom as HTMLElement, scroller, element);
      frame = --frames > 0 ? requestAnimationFrame(put) : 0;
    };
    put();
    return () => cancelAnimationFrame(frame);
  }, [layout.zoom]);
  useEffect(() => {
    pageStatusRef.current?.({
      current: Math.min(currentPage, sheets),
      total: sheets,
    });
  }, [currentPage, sheets, hasPageStatus]);
}
