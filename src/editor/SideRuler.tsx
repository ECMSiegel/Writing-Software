import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { paperGeometry } from "./formatting";

/** Half the marker's height (side-ruler.css .side-ruler-marker), so its point sits on the margin. */
const MARKER_HALF = 6;

type Edge = "top" | "bottom";

type Props = {
  pageIndex: number;
  geometry: ReturnType<typeof paperGeometry>;
  onDragStart(event: ReactPointerEvent<HTMLDivElement>, edge: Edge): void;
  onDragMove(event: ReactPointerEvent<HTMLDivElement>): void;
  onDragEnd(event: ReactPointerEvent<HTMLDivElement>): void;
  onDragCancel(): void;
  onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>, edge: Edge): void;
};

/** A 16 px ruler left of one page: inches down the page, the top and bottom margins shaded. */
export function SideRuler({
  pageIndex,
  geometry,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragCancel,
  onKeyDown,
}: Props) {
  // Every tick is an element with a place of its own and a long section has thousands, so a page has its ticks only
  // while it is on screen or within a window's size of it.
  const ruler = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((seen) => setNear(seen[seen.length - 1].isIntersecting), {
      root: ruler.current!.closest(".writer-scroll"),
      rootMargin: "100%",
    });
    observer.observe(ruler.current!);
    return () => observer.disconnect();
  }, []);
  const count = Math.floor((geometry.height - 1) / 12) + 1;
  const value = (edge: Edge) =>
    Math.round(edge === "top" ? geometry.margins.top : geometry.margins.bottom);
  const marker = (edge: Edge) => (
    <div
      className={`side-ruler-marker side-ruler-marker--${edge}`}
      role="slider"
      aria-orientation="vertical"
      aria-label={`Adjust ${edge} page margin`}
      aria-valuemin={48}
      aria-valuemax={192}
      aria-valuenow={value(edge)}
      aria-valuetext={`${(value(edge) / 96).toFixed(2)} inches`}
      tabIndex={0}
      style={
        edge === "top"
          ? { top: value(edge) - MARKER_HALF }
          : { bottom: value(edge) - MARKER_HALF }
      }
      onPointerDown={(event) => onDragStart(event, edge)}
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragCancel}
      onKeyDown={(event) => onKeyDown(event, edge)}
    />
  );
  return (
    <div
      ref={ruler}
      className="side-ruler"
      role="group"
      aria-label={`Page ${pageIndex + 1} margin ruler`}
      style={{ top: pageIndex * (geometry.height + geometry.gap) }}
    >
      <div
        className="side-ruler-band side-ruler-band--top"
        style={{ height: geometry.margins.top }}
        aria-hidden="true"
      />
      <div
        className="side-ruler-band side-ruler-band--bottom"
        style={{ height: geometry.margins.bottom }}
        aria-hidden="true"
      />
      <div className="side-ruler-ticks" aria-hidden="true">
        {near && Array.from({ length: count }, (_, i) => (
          <span
            key={i}
            className={`side-ruler-tick${i % 8 === 0 ? " is-inch" : ""}`}
            style={{ top: i * 12 }}
          >
            {i % 8 === 0 && i > 0 ? i / 8 : null}
          </span>
        ))}
      </div>
      {marker("top")}
      {marker("bottom")}
    </div>
  );
}
