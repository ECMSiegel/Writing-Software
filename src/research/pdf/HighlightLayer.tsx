import type { CSSProperties } from "react";
import { COLOURS, type ColourName } from "../../editor/colours";
import type { Rect } from "./pageText";

/** A highlight ready to draw on one page: where its rectangles are, as fractions of the page. */
export type DrawnHighlight = { id: string; text: string; rects: Rect[] };

/** The editor's highlighter colour as a React style. (`highlightCss` returns a declaration string, not a style object.) */
export function highlightBackground(name: ColourName): CSSProperties {
  const { light, dark } = COLOURS[name].highlight;
  return { backgroundColor: `light-dark(${light}, ${dark})` };
}

export const rectStyle = ([left, top, width, height]: Rect) => ({ left: `${left * 100}%`, top: `${top * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` });

/**
 * The marks on one page. Each highlight is one focusable element (Tab reaches it, Delete or Backspace removes it)
 * holding one block per line. The layer lets the pointer through, so selecting text under a mark still works.
 */
export function HighlightLayer({
  highlights,
  selectedId,
  onSelect,
  onRemove,
}: {
  highlights: readonly DrawnHighlight[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="pdf-highlight-layer">
      {highlights.map((h) => (
        <div
          key={h.id}
          className="pdf-highlight"
          data-highlight-id={h.id}
          data-selected={selectedId === h.id ? "true" : undefined}
          role="button"
          tabIndex={0}
          aria-label={`Highlight: ${h.text.slice(0, 40)}`}
          onFocus={() => onSelect(h.id)}
          onKeyDown={(event) => {
            if (event.key !== "Delete" && event.key !== "Backspace") return;
            event.preventDefault();
            onRemove(h.id);
          }}
        >
          {h.rects.map((r, i) => (
            <span key={i} className="pdf-highlight-rect" style={rectStyle(r)}>
              <span className="pdf-highlight-fill" style={highlightBackground("yellow")} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
