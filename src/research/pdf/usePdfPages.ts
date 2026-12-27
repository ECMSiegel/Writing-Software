/**
 * A PDF's pages in a scroll area: the open document, the zoom, which pages are drawn, and going to a page.
 * Shared by the PDF pane and the PDF preview.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { usableLabels } from "./pageLabels";
import { openPdfDocument, PdfReaderUnavailableError } from "./pdfjs";
import { fitPercent, livePages, nextZoom } from "./viewerMath";

type Base = { width: number; height: number };

/** Zoom: "fit width" until the writer picks a step. `zoomBy` and `fitWidth` are for the toolbar (PV-4). */
export function usePdfZoom(base: Base | null, availableWidth: number) {
  const [manual, setManual] = useState<number | null>(null);
  const fit = base && availableWidth > 0 ? fitPercent(availableWidth, base.width) : 100;
  const percent = manual ?? fit;
  const zoomBy = (direction: 1 | -1) => setManual(nextZoom(percent, direction));
  const fitWidth = () => setManual(null);
  return { percent, zoomBy, fitWidth };
}

const sameSet = (a: ReadonlySet<number>, b: ReadonlySet<number>) => a.size === b.size && [...a].every((i) => b.has(i));

/** The page boxes an IntersectionObserver watches: `register` goes on every page box. `onRemove` may only touch refs. */
export function usePageBoxes(onRemove?: (index: number) => void) {
  const boxes = useRef(new Map<number, HTMLDivElement>());
  const observer = useRef<IntersectionObserver | null>(null);
  const register = useCallback((index: number, element: HTMLDivElement | null) => {
    const previous = boxes.current.get(index);
    if (previous === element) return;
    if (previous) observer.current?.unobserve(previous);
    if (element) {
      boxes.current.set(index, element);
      observer.current?.observe(element);
    } else {
      boxes.current.delete(index);
      onRemove?.(index);
    }
  }, []);
  return { boxes, observer, register };
}

export type PdfPagesOptions = {
  /** The PDF's bytes; null while there are none yet, and nothing is opened. */
  bytes: Uint8Array | null;
  /** Called when the PDF cannot be opened at all: "reader" when no reader could start, "file" when PDF.js cannot read this file. */
  onUnavailable?: (reason: "reader" | "file") => void;
};

/** `regionRef` goes on the scroll area, `listRef` on the list of pages inside it, `register` on every page box. */
export function usePdfPages({ bytes, onUnavailable }: PdfPagesOptions) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [labels, setLabels] = useState<string[] | null>(null);
  const [nearestPage, setNearestPage] = useState(0);
  const [base, setBase] = useState<Base | null>(null);
  const [available, setAvailable] = useState(0);
  const [drawn, setDrawn] = useState<ReadonlySet<number>>(new Set());
  const regionRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const near = useRef(new Set<number>());
  const { boxes, observer, register } = usePageBoxes((index) => near.current.delete(index));
  const drawnRef = useRef<ReadonlySet<number>>(new Set());
  const nearest = useRef(0);
  const anchor = useRef({ index: 0, fraction: 0 });
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;
  const zoom = usePdfZoom(base, available);
  const count = doc?.numPages ?? 0;

  // Open the document; destroy it when the bytes change or the viewer goes away.
  useEffect(() => {
    let disposed = false;
    let opened: PDFDocumentProxy | null = null;
    const destroy = (d: PDFDocumentProxy) => void d.loadingTask.destroy().catch(() => undefined);
    setDoc(null);
    setBase(null);
    setLabels(null);
    if (!bytes) return;
    void (async () => {
      try {
        const d = await openPdfDocument(bytes);
        let unit;
        let printed: string[] | null = null;
        try {
          const first = await d.getPage(1);
          unit = first.getViewport({ scale: 1 });
          first.cleanup();
          printed = usableLabels(await d.getPageLabels().catch(() => null), d.numPages);
        } catch (error) {
          destroy(d);
          throw error;
        }
        if (disposed) return destroy(d);
        opened = d;
        setBase({ width: unit.width, height: unit.height });
        setLabels(printed);
        setDoc(d);
      } catch (error) {
        if (!disposed) onUnavailableRef.current?.(error instanceof PdfReaderUnavailableError ? "reader" : "file");
      }
    })();
    return () => {
      disposed = true;
      if (opened) destroy(opened);
    };
  }, [bytes]);

  /** Which pages are drawn: the ones that came within a screen of view, until they are over 3 pages from the top one. */
  const sync = useCallback(() => {
    const window = new Set(livePages(nearest.current, count));
    const next = new Set<number>();
    for (const i of drawnRef.current) if (window.has(i)) next.add(i);
    for (const i of near.current) if (window.has(i)) next.add(i);
    if (sameSet(next, drawnRef.current)) return;
    drawnRef.current = next;
    setDrawn(next);
  }, [count]);

  /** Tracks the first visible page for rendering/zoom anchoring, and the page under the top third for the page box. */
  const measure = useCallback(() => {
    const region = regionRef.current;
    if (!region || count === 0) return;
    const top = region.getBoundingClientRect().top;
    const pageAt = (y: number) => {
      let low = 0;
      let high = count - 1;
      while (low < high) {
        const middle = (low + high) >> 1;
        const bottom = boxes.current.get(middle)?.getBoundingClientRect().bottom ?? -Infinity;
        if (bottom <= y + 1) low = middle + 1;
        else high = middle;
      }
      return low;
    };
    const low = pageAt(top);
    nearest.current = low;
    setNearestPage(pageAt(top + region.clientHeight / 3));
    const rect = boxes.current.get(low)?.getBoundingClientRect();
    if (rect && rect.height > 0) anchor.current = { index: low, fraction: Math.min(1, Math.max(0, (top - rect.top) / rect.height)) };
    sync();
  }, [count, sync]);

  // One IntersectionObserver for every page box, with a screen of room above and below; one scroll listener for the viewer.
  useEffect(() => {
    const region = regionRef.current;
    if (!doc || !region) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const index = Number((entry.target as HTMLElement).dataset.pageIndex);
          if (entry.isIntersecting) near.current.add(index);
          else near.current.delete(index);
        }
        measure();
      },
      { root: region, rootMargin: "100% 0px 100% 0px" },
    );
    observer.current = io;
    for (const element of boxes.current.values()) io.observe(element);
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    region.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      region.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
      io.disconnect();
      observer.current = null;
      near.current.clear();
    };
  }, [doc, measure]);

  // The width the pages can use: the scroll area less the list's own side padding (set by the layout primitives).
  useEffect(() => {
    const region = regionRef.current;
    const list = listRef.current;
    if (!doc || !region || !list) return;
    const read = () => {
      const style = getComputedStyle(list);
      setAvailable(region.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    };
    read();
    const resize = new ResizeObserver(read);
    resize.observe(region);
    return () => resize.disconnect();
  }, [doc]);

  /** A page's box, while it is in the list. */
  const boxOf = (index: number) => boxes.current.get(index) ?? null;

  /** Scrolls so the page's top edge is at the top of the scroll area. */
  const goToPage = useCallback((index: number) => {
    const region = regionRef.current;
    const box = boxes.current.get(Math.min(Math.max(index, 0), count - 1));
    if (!region || !box) return;
    region.scrollTop += box.getBoundingClientRect().top - region.getBoundingClientRect().top;
    measure();
  }, [count, measure]);

  // After a zoom, keep the page nearest the top where it was. Nothing scrolled yet (opening, or Fit width at the top):
  // stay at the top, so page 1 keeps the list's padding above it.
  useLayoutEffect(() => {
    const region = regionRef.current;
    const box = boxes.current.get(anchor.current.index);
    if (!region || !box) return;
    if (region.scrollTop > 0) {
      const rect = box.getBoundingClientRect();
      region.scrollTop += rect.top - region.getBoundingClientRect().top + anchor.current.fraction * rect.height;
    }
    measure();
  }, [zoom.percent, measure]);

  return { doc, labels, count, base, zoom, nearestPage, drawn, regionRef, listRef, register, boxOf, goToPage, measure };
}
