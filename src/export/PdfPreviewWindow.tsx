// The PDF preview (0.8.0): the real pages of the PDF that Save PDF would write, with small pages beside them.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, PanelLeft, PanelRight } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { ModalFrame } from "../app/ProjectDialogs";
import { OverflowTip } from "../components/OverflowTip";
import { useScrollFade } from "../components/scrollFade";
import { indexForLabel } from "../research/pdf/pageLabels";
import { pdfEngineSetting } from "../settings/defs/pdfEngine";
import { readSetting } from "../settings/store";
import { PdfPageView } from "../research/pdf/PdfPageView";
import { PdfPageBox, PdfZoomGroup } from "../research/pdf/PdfToolbar";
import { usePdfPages } from "../research/pdf/usePdfPages";
import { pdfFontNote } from "./pdf/fontNote";
import { PdfThumbs, PLAIN_PAGE } from "./preview/PdfThumbs";
import "../research/pdf/pdf.css";
import "./pdf-preview.css";

export type PdfPreviewWindowProps = {
  status: "making" | "ready" | "error";
  /** The PDF, the same bytes Save writes. */
  bytes: Uint8Array | null;
  /** Why it could not be made. */
  error: string | null;
  /** One line about what happened, for example after saving. */
  message: string | null;
  /** The project's document font (G7 says when the PDF could not use it). */
  typeface?: string;
  /** The number a page prints, or null when it prints none. */
  printedNumber?: (pageIndex: number) => string | null;
  onBack(): void;
  onSave(): void;
  onClose(): void;
  onOpenDocumentSetup?(): void;
};

/** How far Page Up and Page Down go, as a share of what is on screen. */
const PAGE_STEP = 0.875;

export function PdfPreviewWindow({ status, bytes, error, message, typeface, printedNumber, onBack, onSave, onClose, onOpenDocumentSetup }: PdfPreviewWindowProps) {
  const [unshown, setUnshown] = useState(false);
  const [fontNote, setFontNote] = useState<{ used: string; reason: string } | null>(null);
  const { doc, count, base, zoom, nearestPage, drawn, regionRef, listRef, register, goToPage } = usePdfPages({ bytes, onUnavailable: () => setUnshown(true) });
  const [rail, setRail] = useState(true);
  // The thumbnails are on, but the window is too narrow for their column (layout.css decides the width).
  const [narrow, setNarrow] = useState(false);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const columnHadFocus = useRef(false);
  useScrollFade(thumbsRef);
  useScrollFade(regionRef);
  useEffect(() => setUnshown(false), [bytes]);
  const engine = readSetting(pdfEngineSetting) === "typst" && isTauri() ? "typst" : "classic";
  useEffect(() => {
    void pdfFontNote(typeface, engine).then(setFontNote);
  }, [typeface, engine]);

  // Whether the column has a box is read from the column itself, now and whenever it changes size.
  useLayoutEffect(() => {
    const column = thumbsRef.current;
    if (!column) return;
    const look = () => {
      const boxed = column.getClientRects().length > 0;
      setNarrow(rail && !boxed);
      if (boxed) return;
      // Focus that was in the column, or on a toggle that is about to be disabled, goes to the pages.
      if (columnHadFocus.current || (rail && document.activeElement === toggleRef.current)) regionRef.current?.focus();
      columnHadFocus.current = false;
    };
    look();
    const resize = new ResizeObserver(look);
    resize.observe(column);
    return () => resize.disconnect();
  }, [rail, regionRef]);

  // Page Up, Page Down, Home and End scroll the pages from anywhere in the window. The page box keeps them for its
  // caret and the thumbnails for their own list; on the pages themselves the browser already does it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const region = regionRef.current;
      const target = event.target as Element;
      const inWindow = () => !!region?.closest("[role='dialog']")?.contains(document.activeElement);
      // On plain Tab WebKit passes over buttons, so it can step past the window's first control and out of it.
      if (region && event.key === "Tab" && inWindow()) setTimeout(() => inWindow() || region.focus());
      if (!region || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (target === region || target.closest("input, [role='listbox']")) return;
      if (target !== document.body && !region.closest("[role='dialog']")?.contains(target)) return;
      const step = region.clientHeight * PAGE_STEP;
      if (event.key === "PageDown") region.scrollTop += step;
      else if (event.key === "PageUp") region.scrollTop -= step;
      else if (event.key === "Home") region.scrollTop = 0;
      else if (event.key === "End") region.scrollTop = region.scrollHeight;
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [regionRef]);

  // What the pages print, for the page box and under the small pages. A page that prints no number goes by its place.
  const printed = useMemo(() => Array.from({ length: count }, (_, index) => printedNumber?.(index) ?? ""), [count, printedNumber]);
  const caption = (index: number) => printed[index] || String(index + 1);
  const ready = doc !== null && base !== null;
  const lines = [status === "making" ? "Making the PDF…" : null, status === "error" ? error : null, unshown ? "This PDF could not be shown." : null, message, fontNote ? `The PDF will use ${fontNote.used} instead: ${fontNote.reason}${fontNote.reason.endsWith(".") ? "" : "."}` : null].filter((line): line is string => !!line);

  return (
    <ModalFrame
      title="PDF preview"
      size="preview"
      onCancel={onClose}
      lead={<button type="button" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Back</button>}
      aside={
        <div className="pdf-toolbar">
          <div className="cluster gap-2 pdf-toolbar-row">
            {ready && (
              <>
                <div className="cluster gap-2">
                  <OverflowTip label="Previous page" always>
                    <button type="button" className="icon-button icon-grow slot" aria-label="Previous page" onClick={() => goToPage(nearestPage - 1)}><ChevronLeft size={14} aria-hidden="true" /></button>
                  </OverflowTip>
                  <PdfPageBox pageCount={count} value={String(nearestPage + 1)} toIndex={(typed) => indexForLabel(null, typed)} onGoToPage={goToPage} holdsEscape />
                  <OverflowTip label="Next page" always>
                    <button type="button" className="icon-button icon-grow slot" aria-label="Next page" onClick={() => goToPage(nearestPage + 1)}><ChevronRight size={14} aria-hidden="true" /></button>
                  </OverflowTip>
                </div>
                <PdfZoomGroup percent={zoom.percent} onZoomBy={zoom.zoomBy} onFitWidth={zoom.fitWidth} />
              </>
            )}
            <OverflowTip label="Thumbnails" always>
              <button type="button" ref={toggleRef} className="icon-button icon-grow slot" aria-label="Thumbnails" aria-pressed={rail} disabled={narrow} onClick={() => setRail((on) => !on)}><PanelLeft size={16} aria-hidden="true" /></button>
            </OverflowTip>
            {onOpenDocumentSetup && (
              <OverflowTip label="Document setup" always>
                <button type="button" className="icon-button icon-grow slot" aria-label="Document setup" onClick={onOpenDocumentSetup}><PanelRight size={16} aria-hidden="true" /></button>
              </OverflowTip>
            )}
            <button type="button" className="primary" disabled={status !== "ready"} onClick={onSave}>Save PDF</button>
          </div>
        </div>
      }
    >
      {/* Always in the page, so that what is written into it is read out; with nothing to say it takes no room. */}
      <div className={`preview-notes stack gap-1${lines.length ? "" : " visually-hidden"}`} role="status">
        {lines.map((line) => <p key={line} className="quiet-note">{line}</p>)}
      </div>
      <div className="columns-host">
        <div className="pane-split" data-rail={rail ? "on" : "off"}>
          <div
            className="preview-thumbs"
            ref={thumbsRef}
            onFocus={() => {
              columnHadFocus.current = true;
            }}
            onBlur={(event) => {
              // No new place for the focus means the column itself was taken away: it still counts as focused.
              if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) columnHadFocus.current = false;
            }}
          >
            {ready && <PdfThumbs doc={doc} base={base} count={count} current={nearestPage} caption={caption} onJump={goToPage} scroller={thumbsRef} shown={rail && !narrow} />}
          </div>
          <div className="pdf-scroll preview-pages" ref={regionRef} role="region" tabIndex={0} aria-label="Pages">
            <div className="panel gap-4 pdf-pages" ref={listRef}>
              {ready && Array.from({ length: count }, (_, index) => (
                <PdfPageView key={index} doc={doc} index={index} percent={zoom.percent} base={base} live={drawn.has(index)} register={register} {...PLAIN_PAGE} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="visually-hidden" role="status">{ready ? `Page ${nearestPage + 1} of ${count}${printed[nearestPage] ? `, printed ${printed[nearestPage]}` : ""}` : ""}</p>
    </ModalFrame>
  );
}
