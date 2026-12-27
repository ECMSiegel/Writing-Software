import type { RefObject } from "react";
import type { PageLayout, paperGeometry } from "./formatting";
import type { rulerDragHandlers } from "./rulerDrag";

/** Half the ruler marker's width (editor.css .ruler-margin-marker), so its point sits on the margin. */
const RULER_MARKER_HALF = 6;

type Handlers = ReturnType<typeof rulerDragHandlers>;

export function RulerStrip({
  rulerRef,
  zoom,
  shownMargins,
  layout,
  geometry,
  defaultSize,
  startRulerDrag,
  updateRulerDrag,
  finishRulerDrag,
  cancelRulerDrag,
  adjustMarginWithKey,
}: {
  rulerRef: RefObject<HTMLDivElement | null>;
  zoom: number;
  shownMargins: Handlers["shownMargins"];
  layout: PageLayout;
  geometry: ReturnType<typeof paperGeometry>;
  defaultSize: number;
  startRulerDrag: Handlers["startRulerDrag"];
  updateRulerDrag: Handlers["updateRulerDrag"];
  finishRulerDrag: Handlers["finishRulerDrag"];
  cancelRulerDrag: Handlers["cancelRulerDrag"];
  adjustMarginWithKey: Handlers["adjustMarginWithKey"];
}) {
  // With a line length the ruler is that many characters of the document font plus the margins. A
  // character is narrower than 1em, so ticks out to that bound cover it (.ruler-ticks clips the rest).
  const rulerTicksWidth =
    layout.lineLength && layout.lineLength >= 50 && layout.lineLength <= 110
      ? Math.max(
          geometry.width,
          Math.round(layout.lineLength) * defaultSize * (96 / 72) + geometry.margins.left + geometry.margins.right,
        )
      : geometry.width;
  const marker = (side: "left" | "right") => (
    <div
      className={`ruler-margin-marker ruler-margin-marker--${side}`}
      role="slider"
      aria-label={`Adjust ${side} page margin`}
      aria-valuemin={48}
      aria-valuemax={192}
      aria-valuenow={Math.round(shownMargins[side])}
      aria-valuetext={`${(shownMargins[side] / 96).toFixed(2)} inches`}
      tabIndex={0}
      style={{ [side]: shownMargins[side] - RULER_MARKER_HALF }}
      onPointerDown={(event) => startRulerDrag("margin", side, event)}
      onPointerMove={updateRulerDrag}
      onPointerUp={finishRulerDrag}
      onPointerCancel={cancelRulerDrag}
      onKeyDown={(event) => adjustMarginWithKey(event, side)}
    />
  );
  return (
    <div className="ruler-strip">
    <div
      ref={rulerRef}
      className="document-ruler"
      role="group"
      aria-label="Page margin ruler"
      style={{ zoom }}
    >
      <div className="ruler-band ruler-band--left" style={{ width: shownMargins.left }} aria-hidden="true" />
      <div className="ruler-band ruler-band--right" style={{ width: shownMargins.right }} aria-hidden="true" />
      <div className="ruler-ticks" aria-hidden="true">
        {Array.from({ length: Math.floor(rulerTicksWidth / 12) + 1 }, (_, i) => (
          <span
            key={i}
            className={`ruler-tick${i % 8 === 0 ? " is-inch" : ""}`}
            style={{ left: i * 12 }}
          >
            {i % 8 === 0 ? i / 8 : null}
          </span>
        ))}
      </div>
      {marker("left")}
      {marker("right")}
    </div>
    </div>
  );
}
