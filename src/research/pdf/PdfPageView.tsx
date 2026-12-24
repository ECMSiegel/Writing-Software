import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { COLOURS } from "../../editor/colours";
import { HighlightLayer, highlightBackground, type DrawnHighlight } from "./HighlightLayer";
import type { Rect } from "./pageText";
import { loadPdfjs } from "./pdfjs";
import { drawScale, scaleFor } from "./viewerMath";

type Size = { width: number; height: number };
/** A search hit (or a jump mark) ready to draw on one page. */
export type DrawnMark = { key: string; rects: Rect[] };

/**
 * The current hit's fill, drawn at full strength (the layer multiplies onto the page, so the words under it stay
 * black): the orange swatch in light; in dark its darker swatch mixed 45% into the white page, so the words keep at
 * least the contrast they have under a yellow highlight. Non-current hits use the blue highlight swatch so saved
 * yellow highlights and search hits are distinct at a glance.
 */
const CURRENT_HIT = { backgroundColor: `light-dark(${COLOURS.orange.highlight.light}, color-mix(in srgb, ${COLOURS.orange.highlight.dark} 45%, white))` };

/** The marks of a search: non-current hits lightly in blue, the current one strongly in orange (`data-hit-current`). */
function HitLayer({ marks, currentKey }: { marks: readonly DrawnMark[]; currentKey: string | null }) {
  const pct = (fraction: number) => `${fraction * 100}%`;
  return (
    <div className="pdf-hit-layer">
      {marks.map((m) => (
        <span key={m.key} className="pdf-hit" data-hit="true" data-hit-current={m.key === currentKey ? "true" : undefined}>
          {m.rects.map((r, i) => (
            <span key={i} className="pdf-hit-rect" style={{ left: pct(r[0]), top: pct(r[1]), width: pct(r[2]), height: pct(r[3]) }}>
              <span className="pdf-hit-fill" style={m.key === currentKey ? CURRENT_HIT : highlightBackground("blue")} />
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}
type Drawn = { wrapper: HTMLDivElement; canvas: HTMLCanvasElement; page: PDFPageProxy };

type Props = {
  doc: PDFDocumentProxy;
  /** 0-based place of the page in the file. */
  index: number;
  percent: number;
  /** Page 1's size in points: every placeholder starts at it. */
  base: Size;
  /** The viewer says whether this page is drawn now. */
  live: boolean;
  /** Hands the page box to the viewer's one IntersectionObserver. */
  register: (index: number, element: HTMLDivElement | null) => void;
  /** This page's highlights, found again in its text; drawn only while the page is live. */
  highlights: readonly DrawnHighlight[];
  selectedId: string | null;
  onSelectHighlight: (id: string) => void;
  onRemoveHighlight: (id: string) => void;
  /** This page's search hits and the key of the current one (null when none is current). */
  hitMarks: readonly DrawnMark[];
  currentHitKey: string | null;
  /** The picture of the page only: no text layer, no highlights and no search hits (a thumbnail, the PDF preview). */
  plain?: boolean;
};

const sameSize = (a: Size | null, b: Size) => !!a && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;

/**
 * One page: a placeholder box until it is live, then a canvas plus a transparent text layer on top of it.
 * A redraw (zoom) is made in a hidden layer and swapped in when finished, so the page never goes blank.
 */
function PdfPageViewInner({ doc, index, percent, base, live, register, highlights, selectedId, onSelectHighlight, onRemoveHighlight, hitMarks, currentHitKey, plain }: Props) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const drawn = useRef<Drawn | null>(null);
  /** The latest draw's end (finished or cancelled), so a release waits until PDF.js has let go of the page. */
  const lastRun = useRef<Promise<void>>(Promise.resolve());

  const release = () => {
    const current = drawn.current;
    if (!current) return;
    drawn.current = null;
    current.canvas.width = 0;
    current.wrapper.remove();
    void lastRun.current.then(() => {
      try {
        current.page.cleanup();
      } catch {
        // The document is already gone.
      }
    });
  };

  useEffect(() => {
    const box = boxRef.current;
    if (!live || !box) {
      release();
      return;
    }
    let cancelled = false;
    let promoted = false;
    let cancelRender: (() => void) | null = null;
    const wrapper = document.createElement("div");
    wrapper.className = "pdf-page-draw";
    wrapper.style.visibility = "hidden";
    const run = async () => {
      try {
        const pdfjs = await loadPdfjs();
        const page = await doc.getPage(index + 1);
        if (cancelled) return;
        const unit = page.getViewport({ scale: 1 });
        const natural = { width: unit.width, height: unit.height };
        setSize((previous) => (sameSize(previous, natural) ? previous : natural));
        const scale = scaleFor(percent);
        const cssViewport = page.getViewport({ scale });
        const ratio = drawScale(cssViewport.width, cssViewport.height, window.devicePixelRatio || 1);
        const drawViewport = page.getViewport({ scale: scale * ratio });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(drawViewport.width));
        canvas.height = Math.max(1, Math.floor(drawViewport.height));
        canvas.style.width = `${cssViewport.width}px`;
        canvas.style.height = `${cssViewport.height}px`;
        const textDiv = plain ? null : document.createElement("div");
        wrapper.append(canvas);
        if (textDiv) {
          textDiv.className = "textLayer";
          textDiv.style.setProperty("--scale-factor", String(scale));
          textDiv.style.setProperty("--total-scale-factor", String(scale));
          wrapper.append(textDiv);
        }
        box.append(wrapper);
        const content = textDiv ? page.getTextContent() : null;
        content?.catch(() => undefined);
        if (cancelled) return;
        const task = page.render({ canvas, viewport: drawViewport });
        cancelRender = () => task.cancel();
        await task.promise;
        if (cancelled) return;
        if (textDiv && content) {
          const layer = new pdfjs.TextLayer({ textContentSource: await content, container: textDiv, viewport: cssViewport });
          const previousCancel = cancelRender;
          cancelRender = () => {
            previousCancel?.();
            layer.cancel();
          };
          await layer.render();
          if (cancelled) return;
        }
        const old = drawn.current;
        drawn.current = { wrapper, canvas, page };
        promoted = true;
        wrapper.style.visibility = "";
        if (old) {
          old.canvas.width = 0;
          old.wrapper.remove();
        }
      } catch {
        // A cancelled render rejects on purpose; a page that cannot be drawn stays a blank box.
      } finally {
        if (!promoted) wrapper.remove();
      }
    };
    const finished = run();
    lastRun.current = finished;
    return () => {
      cancelled = true;
      cancelRender?.();
    };
  }, [doc, index, percent, live, plain]);

  useEffect(() => release, []);

  const setBox = useCallback(
    (element: HTMLDivElement | null) => {
      boxRef.current = element;
      register(index, element);
    },
    [index, register],
  );
  const scale = scaleFor(percent);
  const natural = size ?? base;
  const style = { width: Math.round(natural.width * scale), height: Math.round(natural.height * scale) };
  return (
    <div
      ref={setBox}
      className="pdf-page"
      data-page-index={index}
      style={style}
    >
      {!plain && live && highlights.length > 0 && (
        <HighlightLayer highlights={highlights} selectedId={selectedId} onSelect={onSelectHighlight} onRemove={onRemoveHighlight} />
      )}
      {!plain && live && hitMarks.length > 0 && <HitLayer marks={hitMarks} currentKey={currentHitKey} />}
    </div>
  );
}

export const PdfPageView = memo(PdfPageViewInner);
