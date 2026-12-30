import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { paperGeometry, type PageLayout } from "../editor/formatting";
import { PageLabels } from "../editor/PageLabels";
import type { LayoutTraits } from "../layoutTraits";
import { paginateStatic } from "../editor/staticPagination";
import { onFacesChange } from "../fonts/registry";
import type { DocumentSettings } from "../research/types";
import "./paged-sheet.css";

/**
 * Read-only page view for static content (a saved version, Bibliography): the editor's
 * sheets and page labels around a plain writing surface whose direct children
 * are the blocks. `contentKey` must change whenever the content does: the
 * surface is remounted, so React never reconciles into spacer-mutated DOM.
 */
export function PagedSheet({
  layout,
  settings,
  templateId,
  traits,
  contentKey,
  className,
  children,
  onPaginated,
  measuring,
}: {
  layout: PageLayout;
  settings: DocumentSettings;
  templateId: string | undefined;
  /** The page-number rules of the project (`projectLayout`); absent: the template's. Named `traits` because `layout` is the paper. */
  traits?: LayoutTraits;
  contentKey: string;
  className?: string;
  children: ReactNode;
  /** Told after every pass: the laid-out writing and how many pages it took. */
  onPaginated?: (surface: HTMLElement, pages: number) => void;
  /** Never seen, and `onPaginated` plans the pages itself: the writing is laid out in one piece, without breaks or a count. */
  measuring?: boolean;
}) {
  const geometry = paperGeometry(layout);
  const { width, height, gap, margin, margins } = geometry;
  const viewport = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(1);
  const [fit, setFit] = useState(1);
  // Kept in a ref: a new function each render must not lay the pages out again.
  const paginated = useRef(onPaginated);
  paginated.current = onPaginated;
  const run = useCallback(() => {
    const el = surface.current;
    if (!el) return;
    if (measuring) return paginated.current?.(el, 0);
    const count = paginateStatic(el, { pageHeight: height, gap, margin, marginTop: margins.top, marginBottom: margins.bottom, reserve: 0 });
    setPages((previous) => (previous === count ? previous : count));
    paginated.current?.(el, count);
  }, [height, gap, margin, margins.top, margins.right, margins.bottom, margins.left, measuring]);
  // A pane narrower than the page scales the paper down (CSS zoom), never reflows it.
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const measure = () => {
      const style = getComputedStyle(el);
      const available =
        el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const next = Math.min(1, Math.max(0.25, available / width));
      setFit((previous) => (Math.abs(previous - next) < 0.001 ? previous : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width]);
  useLayoutEffect(run, [run, contentKey, fit]);
  // In the same breath as the first pass, which asks for its faces: only one still on its way sets the text anew.
  useLayoutEffect(() => {
    let alive = true;
    if (document.fonts?.status === "loading") document.fonts.ready.then(() => alive && run());
    const stopFaces = onFacesChange(run);
    // An image that finishes loading changes its block's height.
    const el = viewport.current;
    const loaded = (event: Event) => {
      if (event.target instanceof HTMLImageElement) run();
    };
    el?.addEventListener("load", loaded, true);
    return () => {
      alive = false;
      stopFaces();
      el?.removeEventListener("load", loaded, true);
    };
  }, [run]);
  const vars = {
    "--page-width": `${width}px`,
    "--page-height": `${height}px`,
    "--page-margin": `${margin}px`,
    "--page-margin-top": `${margins.top}px`,
    "--page-margin-right": `${margins.right}px`,
    "--page-margin-bottom": `${margins.bottom}px`,
    "--page-margin-left": `${margins.left}px`,
    "--content-width": `${geometry.contentWidth}px`,
    "--content-height": `${geometry.contentHeight}px`,
    "--page-gap": `${gap}px`,
    "--page-count": pages,
    "--page-scale": fit,
    "--footnote-reserve": "0px",
  } as CSSProperties;
  return (
    <div ref={viewport} className="editor-viewport is-paged paged-sheet" style={vars}>
      <div className="editor-paper" style={{ ...vars, zoom: fit } as CSSProperties}>
        {Array.from({ length: pages }, (_, page) => (
          <div
            key={page}
            className="page-sheet"
            aria-hidden="true"
            style={{ top: page * (height + gap) }}
          />
        ))}
        <PageLabels
          pages={pages}
          geometry={geometry}
          settings={settings}
          templateId={templateId}
          layout={traits}
        />
        <div
          key={contentKey}
          ref={surface}
          className={"writing-surface" + (className ? " " + className : "")}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
