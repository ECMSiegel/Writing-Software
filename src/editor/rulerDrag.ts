import type {
  Dispatch, KeyboardEvent as ReactKeyboardEvent, MutableRefObject,
  PointerEvent as ReactPointerEvent, RefObject, SetStateAction,
} from "react";
import type { PageLayout, paperGeometry } from "./formatting";
import { marginsLinked, withEdge } from "../page/margins";

export type RulerDrag = {
  kind: "margin" | "topGap";
  edge?: "left" | "right" | "top" | "bottom";
  /** "y" for the side ruler: the vertical pointer distance moves the margin. */
  axis?: "x" | "y";
  scale: number;
  startX: number;
  startY: number;
  startValue: number;
  nextValue: number;
};

export function rulerDragHandlers(input: {
  layout: PageLayout;
  geometry: ReturnType<typeof paperGeometry>;
  fitScale: number;
  rulerPreview: RulerDrag | null;
  setRulerPreview: Dispatch<SetStateAction<RulerDrag | null>>;
  rulerDragRef: MutableRefObject<RulerDrag | null>;
  rulerRef: RefObject<HTMLDivElement | null>;
  paper: () => HTMLDivElement | null;
  setLayout: (patch: Partial<PageLayout>) => void;
}) {
  const { layout, geometry, fitScale, rulerPreview, setRulerPreview, rulerDragRef, rulerRef, paper, setLayout } = input;
  const linked = marginsLinked(layout);
  const shownMargins =
    rulerPreview?.kind === "margin" && rulerPreview.edge
      ? withEdge(geometry.margins, rulerPreview.edge, rulerPreview.nextValue, linked)
      : geometry.margins;
  const shownTopGap = rulerPreview?.kind === "topGap" ? rulerPreview.nextValue : geometry.topGap;
  const startRulerDrag = (
    kind: RulerDrag["kind"],
    edge: RulerDrag["edge"],
    event: ReactPointerEvent<HTMLDivElement>,
    axis: RulerDrag["axis"] = "x",
  ) => {
    if (event.button !== 0) return;
    const surface = kind === "margin" ? rulerRef.current : paper();
    if (!surface) return;
    const drag: RulerDrag = {
      kind,
      edge,
      axis,
      startX: event.clientX,
      scale: (layout.zoom / 100) * (layout.mode === "pages" ? fitScale : 1),
      startY: event.clientY,
      startValue: kind === "margin" && edge ? geometry.margins[edge] : geometry.topGap,
      nextValue: kind === "margin" && edge ? geometry.margins[edge] : geometry.topGap,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    rulerDragRef.current = drag;
    setRulerPreview(drag);
  };
  const updateRulerDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = rulerDragRef.current;
    if (!drag) return;
    const nextValue = drag.kind === "margin"
      ? Math.min(192, Math.max(48, drag.startValue + (((drag.axis === "y" ? event.clientY - drag.startY : event.clientX - drag.startX)) / drag.scale) * (drag.edge === "left" || drag.edge === "top" ? 1 : -1)))
      : Math.min(200, Math.max(0, drag.startValue + (event.clientY - drag.startY) / drag.scale));
    const updated = { ...drag, nextValue };
    rulerDragRef.current = updated;
    setRulerPreview(updated);
  };
  const finishRulerDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    updateRulerDrag(event);
    const drag = rulerDragRef.current;
    if (drag && drag.nextValue !== drag.startValue) {
      setLayout(drag.kind === "margin"
        ? { margins: withEdge(geometry.margins, drag.edge!, Math.round(drag.nextValue), linked) }
        : { topGap: Math.round(drag.nextValue) });
    }
    rulerDragRef.current = null;
    setRulerPreview(null);
  };
  const cancelRulerDrag = () => {
    rulerDragRef.current = null;
    setRulerPreview(null);
  };
  const adjustMarginWithKey = (event: ReactKeyboardEvent<HTMLDivElement>, edge: "left" | "right") => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const step = event.shiftKey ? 24 : 6;
    const direction = (event.key === "ArrowRight" ? 1 : -1) * (edge === "left" ? 1 : -1);
    const next = event.key === "Home" ? 48 : event.key === "End" ? 192 : Math.min(192, Math.max(48, Math.round(geometry.margins[edge]) + direction * step));
    setLayout({ margins: withEdge(geometry.margins, edge, next, linked) });
  };
  // Side ruler: the top marker (edge "left" in the drag maths) grows the margin when dragged down.
  const adjustMarginWithSideKey = (event: ReactKeyboardEvent<HTMLDivElement>, edge: "top" | "bottom") => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const step = event.shiftKey ? 24 : 6;
    const direction = (event.key === "ArrowDown" ? 1 : -1) * (edge === "top" ? 1 : -1);
    const next = event.key === "Home" ? 48 : event.key === "End" ? 192 : Math.min(192, Math.max(48, Math.round(geometry.margins[edge]) + direction * step));
    setLayout({ margins: withEdge(geometry.margins, edge, next, linked) });
  };
  const adjustTopGapWithKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const step = event.shiftKey ? 16 : 4;
    const next = event.key === "Home" ? 0 : event.key === "End" ? 200 : Math.min(200, Math.max(0, Math.round(geometry.topGap) + (event.key === "ArrowDown" ? step : -step)));
    setLayout({ topGap: next });
  };
  return {
    shownMargins, shownTopGap, startRulerDrag, updateRulerDrag, finishRulerDrag,
    cancelRulerDrag, adjustMarginWithKey, adjustMarginWithSideKey, adjustTopGapWithKey,
  };
}
