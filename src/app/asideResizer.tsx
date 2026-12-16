import { useRef } from "react";

export const ASIDE_MIN = 260;
const asideMax = 720;
export function clampAside(width: number) {
  return Math.max(ASIDE_MIN, Math.min(asideMax, Math.round(width)));
}
export function AsideResizer({
  width,
  onWidth,
}: {
  width: number;
  onWidth: (width: number) => void;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  return (
    <div
      className="aside-resizer"
      role="separator"
      aria-label="Resize side panel"
      aria-orientation="vertical"
      aria-valuemin={ASIDE_MIN}
      aria-valuemax={asideMax}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (drag.current)
          onWidth(drag.current.width + drag.current.x - event.clientX);
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        onWidth(width + (event.key === "ArrowLeft" ? 16 : -16));
      }}
    />
  );
}
