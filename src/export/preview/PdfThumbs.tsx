// The PDF preview's column of small pages: one Tab stop, arrows move along it, Enter or a click goes to the page.
// Only the pages near what the column shows are drawn, however long the document is.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { focusByKey } from "../../components/focusByKey";
import { lineMove } from "../../components/rovingList";
import { PdfPageView } from "../../research/pdf/PdfPageView";

/** About 15 percent: a letter page is 122 px wide. */
const THUMB_PERCENT = 15;
const noop = () => {};

/** Puts a small page in the middle of its column, so neither it nor its number sits at an edge. Only the column scrolls. */
function centre(column: HTMLElement, item: HTMLElement) {
  const at = item.getBoundingClientRect();
  const view = column.getBoundingClientRect();
  column.scrollTop += (at.top + at.bottom - view.top - view.bottom) / 2;
}

/** What a `plain` page (no text to select, nothing marked) is given in place of the PDF pane's own. */
export const PLAIN_PAGE = { plain: true, highlights: [], selectedId: null, onSelectHighlight: noop, onRemoveHighlight: noop, hitMarks: [], currentHitKey: null } as const;

type Props = {
  doc: PDFDocumentProxy;
  /** Page 1's size in points. */
  base: { width: number; height: number };
  count: number;
  /** The page on screen: the chosen one. */
  current: number;
  /** The number under a small page. */
  caption: (index: number) => string;
  onJump: (index: number) => void;
  /** The column that scrolls. */
  scroller: RefObject<HTMLDivElement | null>;
  /** The column is drawn (not turned off, and the window is wide enough). */
  shown: boolean;
};

export function PdfThumbs({ doc, base, count, current, caption, onJump, scroller, shown }: Props) {
  const [near, setNear] = useState<ReadonlySet<number>>(new Set());
  // Where the arrows are, while the list has focus; otherwise Tab arrives at the chosen page.
  const [cursor, setCursor] = useState<number | null>(null);
  const items = useRef<(HTMLDivElement | null)[]>([]);
  const boxes = useRef(new Map<number, HTMLDivElement>());
  const observer = useRef<IntersectionObserver | null>(null);
  const stop = Math.min(cursor ?? current, count - 1);

  const register = useCallback((index: number, element: HTMLDivElement | null) => {
    const previous = boxes.current.get(index);
    if (previous === element) return;
    if (previous) observer.current?.unobserve(previous);
    if (element) {
      boxes.current.set(index, element);
      observer.current?.observe(element);
    } else {
      boxes.current.delete(index);
    }
  }, []);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) =>
        setNear((previous) => {
          const next = new Set(previous);
          for (const entry of entries) {
            const index = Number((entry.target as HTMLElement).dataset.pageIndex);
            if (entry.isIntersecting) next.add(index);
            else next.delete(index);
          }
          return next;
        }),
      { root: scroller.current, rootMargin: "100% 0px 100% 0px" },
    );
    observer.current = io;
    for (const element of boxes.current.values()) io.observe(element);
    return () => {
      io.disconnect();
      observer.current = null;
    };
  }, [scroller]);

  // The chosen page stays in view as the pages scroll. Only the column is scrolled, never the window around it.
  useEffect(() => {
    const column = scroller.current;
    const item = items.current[current];
    if (shown && column && item) centre(column, item);
  }, [current, shown, scroller]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      onJump(stop);
      return;
    }
    const key = event.key === "ArrowUp" ? "ArrowLeft" : event.key === "ArrowDown" ? "ArrowRight" : event.key;
    if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "Home" && key !== "End") return;
    event.preventDefault();
    const next = lineMove(key, stop, count);
    const item = next === null ? null : items.current[next];
    if (!item) return;
    focusByKey(item, { preventScroll: true });
    if (scroller.current) centre(scroller.current, item);
  };

  return (
    <div
      className="panel gap-2"
      role="listbox"
      aria-label="Thumbnails"
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setCursor(null);
      }}
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          ref={(element) => {
            items.current[index] = element;
          }}
          className="stack gap-1 pdf-pages"
          role="option"
          aria-label={`Page ${caption(index)}`}
          aria-selected={index === current}
          tabIndex={index === stop ? 0 : -1}
          onFocus={() => setCursor(index)}
          onClick={() => onJump(index)}
        >
          <PdfPageView doc={doc} index={index} percent={THUMB_PERCENT} base={base} live={near.has(index)} register={register} {...PLAIN_PAGE} />
          <span className="quiet-note preview-number">{caption(index)}</span>
        </div>
      ))}
    </div>
  );
}
