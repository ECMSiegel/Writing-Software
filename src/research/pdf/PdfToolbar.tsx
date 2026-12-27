import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MoveHorizontal, Sun, ZoomIn, ZoomOut } from "lucide-react";
import { RangeField } from "../../components/controls/RangeField";
import { focusByKey } from "../../components/focusByKey";
import { keepKeyFromText } from "../../components/keepKeyFromText";
import { OverflowTip } from "../../components/OverflowTip";
import { Popover } from "../../components/Popover";
import { PdfFindBar, type PdfFindBarProps } from "./PdfFindBar";
import { indexForLabel, pageCaption } from "./pageLabels";
import type { Variant } from "./pageText";

/** The search hit the find bar has current; like a selection, it can be highlighted. */
export type CurrentHit = { page: number; variant: Variant; start: number; end: number };

export type PdfToolbarProps = {
  pageCount: number;
  /** Usable printed labels, or null when the PDF has none worth showing. */
  labels: string[] | null;
  /** 0-based index of the page nearest the top. */
  nearest: number;
  percent: number;
  onGoToPage: (index: number) => void;
  onZoomBy: (direction: 1 | -1) => void;
  onFitWidth: () => void;
  brightness: { value: number; onChange: (n: number) => void };
  /** There is a usable selection to highlight. */
  canHighlight: boolean;
  /** A highlight is current (clicked or focused), so it can be removed. */
  canRemove: boolean;
  /** Present only when the viewer can take a quote out; the button is enabled with a selection (placed or not) or a current hit. */
  onCapture?: () => void;
  canCapture?: boolean;
  onHighlight: () => void;
  onRemoveHighlight: () => void;
  /** Said through the toolbar's own live region, for example when the highlight cap is reached. */
  notice: string;
  /** The current search hit; "Highlight" takes it when nothing is selected. */
  currentHit?: CurrentHit | null;
  /** The find box, Previous and Next, and the count. */
  find: PdfFindBarProps;
};

/** The page box and the page count, for one `.cluster`: the pane's toolbar draws it, and so does the PDF preview.
 *  `value` is what the box says while nothing is typed; `toIndex` turns what was typed into a page, or null.
 *  With `holdsEscape` (a box inside a dialog) Escape on typed words puts the number back and goes no further. */
export function PdfPageBox({ pageCount, value, toIndex, onGoToPage, holdsEscape }: { pageCount: number; value: string; toIndex: (typed: string) => number | null; onGoToPage: (index: number) => void; holdsEscape?: boolean }) {
  // While the writer is typing, the box shows what they typed; otherwise it follows the page on screen.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const index = toIndex((draft ?? "").trim());
    setDraft(null);
    if (index !== null && index >= 0 && index < pageCount) onGoToPage(index);
  };
  return (
    <>
      <input
        className="pdf-page-input"
        aria-label="Page"
        autoComplete="off"
        spellCheck={false}
        value={draft ?? value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => setDraft(null)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape") {
            if (holdsEscape && draft !== null) {
              event.preventDefault();
              event.stopPropagation();
            }
            setDraft(null);
          }
        }}
      />
      <span className="pdf-page-count">of {pageCount}</span>
    </>
  );
}

/** The three zoom buttons and the percent they set. */
export function PdfZoomGroup({ percent, onZoomBy, onFitWidth, afterFit, gap = "gap-2" }: { percent: number; onZoomBy: (direction: 1 | -1) => void; onFitWidth: () => void; afterFit?: ReactNode; gap?: "gap-0" | "gap-2" }) {
  return (
    // The pane's buttons abut (gap-0), so their icons stand a slot's two insets apart; the percent, plain text,
    // needs a step more to stand as far from the sun.
    <div className={`cluster ${gap === "gap-0" ? "gap-1" : gap}`}>
      <div className={`cluster ${gap}`}>
        <OverflowTip label="Zoom out" always>
          <button type="button" className="icon-button icon-grow slot" aria-label="Zoom out" onClick={() => onZoomBy(-1)}><ZoomOut size={16} aria-hidden="true" /></button>
        </OverflowTip>
        <OverflowTip label="Zoom in" always>
          <button type="button" className="icon-button icon-grow slot" aria-label="Zoom in" onClick={() => onZoomBy(1)}><ZoomIn size={16} aria-hidden="true" /></button>
        </OverflowTip>
        <OverflowTip label="Fit width" always>
          <button type="button" className="icon-button icon-grow slot" aria-label="Fit width" onClick={onFitWidth}><MoveHorizontal size={16} aria-hidden="true" /></button>
        </OverflowTip>
        {afterFit}
      </div>
      <span className="pdf-zoom-percent">{percent}%</span>
    </div>
  );
}

/** The sun button and its brightness popover: dims the PDF canvas only, remembered per PDF. */
function PdfBrightness({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  const sunRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const close = (restore: boolean) => {
    setOpen(false);
    if (restore) focusByKey(sunRef.current);
  };
  useEffect(() => {
    if (!open) return;
    focusByKey(popoverRef.current?.querySelector<HTMLInputElement>('input[type="range"]'));
    // In WebKit clicking a button ("Original") leaves focus outside the popover, so Escape is caught on document.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key === "Tab") {
      const controls = popoverRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)") ?? [];
      const at = Array.prototype.indexOf.call(controls, event.target);
      if ((!event.shiftKey && at === controls.length - 1) || (event.shiftKey && at === 0)) {
        event.preventDefault();
        close(true);
        return;
      }
    }
    keepKeyFromText(event);
  };
  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <OverflowTip label="Brightness -- remembered for this PDF" always closed={open}>
        <button
          ref={sunRef}
          type="button"
          className="icon-button icon-grow slot pdf-brightness"
          aria-label="Brightness"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
        >
          <Sun size={16} aria-hidden="true" />
        </button>
      </OverflowTip>
      <Popover
        ref={popoverRef}
        open={open}
        anchor={sunRef}
        align="end"
        role="dialog"
        label="Brightness"
        className="panel"
        onDismiss={() => close(false)}
        onKeyDown={onKeyDown}
      >
        <div className="row">
          <button type="button" className="settings-text-action" onClick={() => onChange(100)}>Original</button>
        </div>
        <div className="row">
          <RangeField label="Brightness" value={value / 100} min={0.25} max={1} step={0.05} set={(v) => onChange(Math.round(v * 100))} />
        </div>
      </Popover>
    </span>
  );
}

/** The viewer's controls: a page box that takes a printed label or a number, and the zoom buttons. */
export function PdfToolbar({ pageCount, labels, nearest, percent, onGoToPage, onZoomBy, onFitWidth, brightness, canHighlight, canRemove, onCapture, canCapture, onHighlight, onRemoveHighlight, notice, currentHit, find }: PdfToolbarProps) {
  return (
    // .menu for its 4 px above and below: one row stands as high as a bar, and the last of two does not sit on the line.
    <nav className="stack menu pdf-toolbar" aria-label="PDF controls">
      <div className="row gap-2 bar-main pdf-toolbar-row">
        <div className="cluster gap-1">
          <PdfPageBox pageCount={pageCount} value={pageCaption(labels, nearest)} toIndex={(typed) => indexForLabel(labels, typed)} onGoToPage={onGoToPage} />
        </div>
        {/* gap-0: four icon buttons here, so that the find group still fits beside the page box in a narrow pane (two rows, not three). */}
        <PdfZoomGroup percent={percent} onZoomBy={onZoomBy} onFitWidth={onFitWidth} afterFit={<PdfBrightness {...brightness} />} gap="gap-0" />
        <PdfFindBar {...find} />
        <div className="cluster gap-2">
          {/* mouse down must not move focus or clear the selection that "Highlight" is about to use */}
          {onCapture ? <button type="button" disabled={!canCapture && !currentHit} onMouseDown={(event) => event.preventDefault()} onClick={onCapture}>Capture quote</button> : null}
          <button type="button" disabled={!canHighlight && (canCapture || !currentHit)} onMouseDown={(event) => event.preventDefault()} onClick={onHighlight}>Highlight</button>
          <button type="button" disabled={!canRemove} onMouseDown={(event) => event.preventDefault()} onClick={onRemoveHighlight}>Remove highlight</button>
          <span className="pdf-notice" role="status">{notice}</span>
        </div>
      </div>
    </nav>
  );
}

