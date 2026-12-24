import type { CSSProperties } from "react";
import { dragDivider } from "../app/asideResizer";

/** A draggable line between two split panes; `position` is where it sits, as a share of the full width. */
export function SplitDivider({
  position,
  onPosition,
  label = "Resize split view",
  min = 25,
  max = 75,
  style,
}: {
  position: number;
  onPosition: (position: number) => void;
  label?: string;
  /** Range in percent, for assistive tech. */
  min?: number;
  max?: number;
  style?: CSSProperties;
}) {
  return (
    <div
      className="split-divider"
      style={style}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(position * 100)}
      tabIndex={0}
      onPointerDown={(event) => {
        event.preventDefault();
        const panes = event.currentTarget.parentElement!;
        dragDivider(event, "split", (e) => {
          const box = panes.getBoundingClientRect();
          if (box.width > 0) onPosition((e.clientX - box.left) / box.width);
        }, () => onPosition(position));
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        onPosition(position + (event.key === "ArrowLeft" ? -0.02 : 0.02));
      }}
    />
  );
}
