import { useState } from "react";
import { MoveHorizontal, ZoomIn, ZoomOut } from "lucide-react";
import { OverflowTip } from "../../components/OverflowTip";
import { PdfFindBar, type PdfFindBarProps } from "./PdfFindBar";
import { indexForLabel, pageCaption } from "./pageLabels";
import type { Variant } from "./pageText";

/** The search hit the find bar has current (PV-8 sets it); like a selection, it can be highlighted. */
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
  /** PV-8 passes the current search hit here; while it is set "Highlight" is enabled. */
  currentHit?: CurrentHit | null;
  /** The find box, Previous and Next, and the count. */
  find: PdfFindBarProps;
};

/** The viewer's controls: a page box that takes a printed label or a number, and the zoom buttons. */
export function PdfToolbar({ pageCount, labels, nearest, percent, onGoToPage, onZoomBy, onFitWidth, canHighlight, canRemove, onCapture, canCapture, onHighlight, onRemoveHighlight, notice, currentHit, find }: PdfToolbarProps) {
  // While the writer is typing, the box shows what they typed; otherwise it follows the page on screen.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const index = indexForLabel(labels, (draft ?? "").trim());
    setDraft(null);
    if (index !== null && index >= 0 && index < pageCount) onGoToPage(index);
  };
  return (
    <nav className="stack pdf-toolbar" aria-label="PDF controls">
      <div className="row gap-2 bar-main pdf-toolbar-row">
        <div className="cluster gap-2">
          <input
            className="pdf-page-input"
            aria-label="Page"
            autoComplete="off"
            spellCheck={false}
            value={draft ?? pageCaption(labels, nearest)}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => setDraft(null)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
              } else if (event.key === "Escape") {
                setDraft(null);
              }
            }}
          />
          <span className="pdf-page-count">of {pageCount}</span>
        </div>
        <div className="cluster gap-2">
          <OverflowTip label="Zoom out" always>
            <button type="button" className="icon-button icon-grow slot" aria-label="Zoom out" onClick={() => onZoomBy(-1)}><ZoomOut size={16} aria-hidden="true" /></button>
          </OverflowTip>
          <OverflowTip label="Zoom in" always>
            <button type="button" className="icon-button icon-grow slot" aria-label="Zoom in" onClick={() => onZoomBy(1)}><ZoomIn size={16} aria-hidden="true" /></button>
          </OverflowTip>
          <OverflowTip label="Fit width" always>
            <button type="button" className="icon-button icon-grow slot" aria-label="Fit width" onClick={onFitWidth}><MoveHorizontal size={16} aria-hidden="true" /></button>
          </OverflowTip>
          <span className="pdf-zoom-percent">{percent}%</span>
        </div>
        <PdfFindBar {...find} />
        <div className="cluster gap-2">
          {/* mouse down must not move focus or clear the selection that "Highlight" is about to use */}
          {onCapture ? <button type="button" disabled={!canCapture && !currentHit} onMouseDown={(event) => event.preventDefault()} onClick={onCapture}>Capture quote</button> : null}
          <button type="button" disabled={!canHighlight && !currentHit} onMouseDown={(event) => event.preventDefault()} onClick={onHighlight}>Highlight</button>
          <button type="button" disabled={!canRemove} onMouseDown={(event) => event.preventDefault()} onClick={onRemoveHighlight}>Remove highlight</button>
          <span className="pdf-notice" role="status">{notice}</span>
        </div>
      </div>
    </nav>
  );
}

