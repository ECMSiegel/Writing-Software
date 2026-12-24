import { useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";

export const ASIDE_MIN = 260;
const asideMax = 720;
export function clampAside(width: number) {
  return Math.max(ASIDE_MIN, Math.min(asideMax, Math.round(width)));
}

export type DividerKind = "sidebar" | "panel" | "split";
let dragged: DividerKind | null = null;
const listeners = new Set<() => void>();
function setDragged(kind: DividerKind | null) {
  dragged = kind;
  listeners.forEach((l) => l());
}

/** The divider being dragged, from its press to its release. While there is one, nothing else changes size. */
export const useDividerDrag = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => dragged);

/** One drag of a divider, for all three. Escape, a cancelled press or a lost pointer puts the old size back. */
export function dragDivider(event: ReactPointerEvent, kind: DividerKind, move: (event: PointerEvent) => void, putBack: () => void) {
  event.currentTarget.setPointerCapture(event.pointerId);
  const drag = new AbortController();
  const end = (keep: boolean) => {
    drag.abort();
    if (!keep) putBack();
    setDragged(null);
  };
  // On the window: the divider can leave the page in the middle of its drag, when its panel is closed by a key.
  const on = { capture: true, signal: drag.signal };
  const listen = (type: "pointermove" | "pointerup" | "pointercancel" | "lostpointercapture", run: (e: PointerEvent) => void) =>
    window.addEventListener(type, (e) => { if (e.pointerId === event.pointerId) run(e); }, on);
  listen("pointermove", move);
  listen("pointerup", () => end(true));
  listen("pointercancel", () => end(false));
  listen("lostpointercapture", () => end(false));
  window.addEventListener("resize", () => end(true), on); // the room it was measured in is gone
  window.addEventListener("keydown", (key) => {
    if (key.key !== "Escape") return;
    key.preventDefault();
    key.stopPropagation();
    end(false);
  }, on);
  setDragged(kind);
}

export function AsideResizer({
  width,
  onWidth,
  holdWidth,
}: {
  width: number;
  onWidth: (width: number) => void;
  /** Notes the width as it is stored now; what it returns puts it back. */
  holdWidth: () => () => void;
}) {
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
        const x = event.clientX;
        dragDivider(event, "panel", (e) => onWidth(width + x - e.clientX), holdWidth());
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        onWidth(width + (event.key === "ArrowLeft" ? 16 : -16));
      }}
    />
  );
}
