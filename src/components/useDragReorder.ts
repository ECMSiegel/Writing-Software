import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { slideFrom } from "../motion";
import { focusByKey } from "./focusByKey";
import { DragController, dropEdge, shiftFor } from "./dragReorder";
import type { DragSnapshot } from "./dragReorder";
import { boxAtRest, byTouch, dragStarted, holdDrags, mayDrag } from "./touchHold";

type Options<T> = {
  items: readonly T[];
  onReorder: (from: number, to: number) => void;
  axis?: "x" | "y";
  /** Choose the destination from the pointer itself; useful when rows have very different heights. */
  byPointer?: boolean;
};

export type RowProps = {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
  style: CSSProperties | undefined;
  "data-drag-index": number;
  "data-drag-state"?: "lifted" | "shifted";
  "data-drag-edge"?: "top" | "bottom";
};

const rowsIn = (parent: Element | null | undefined) =>
  Array.from(parent?.querySelectorAll<HTMLElement>(":scope > [data-drag-index]") ?? []);

/**
 * Pointer-based drag-to-reorder for a list, vertical or horizontal (see drag-reorder.css; import it once where rows render).
 * Spread `rowProps(index)` on every row; rows must share one parent and sit in list order. Only `transform` is
 * animated. The lifted row follows the pointer, siblings step aside, the target row shows a 2 px accent drop line.
 * A mouse drags at once; a finger or a pen has to hold first (touchHold.ts), and scrolls the list otherwise.
 * Escape or pointercancel cancels, and the click that ends a real drag is swallowed so the row's own action does not
 * fire. `onArrowKey` is Option+Up/Down for a list that reorders from its rows; other lists keep keys of their own.
 */
export function useDragReorder<T>({ items, onReorder, axis = "y", byPointer = false }: Options<T>) {
  const horizontal = axis === "x";
  const [snap, setSnap] = useState<DragSnapshot | null>(null);
  const heights = useRef<number[]>([]);
  /** The rows as they stood at the press. */
  const pressed = useRef<HTMLElement[]>([]);
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const controller = useMemo(
    () => new DragController(5, (f, t) => onReorderRef.current(f, t), byPointer || horizontal),
    [byPointer, horizontal],
  );
  const captured = useRef<{ el: HTMLElement; id: number } | null>(null);
  // A dropped row slides from where it was let go to its place; the count runs the effect after the new order is drawn.
  const settle = useRef<{ el: HTMLElement; before: DOMRect } | null>(null);
  const slide = useRef<Animation | null>(null);
  const [drops, setDrops] = useState(0);

  const release = useCallback(() => {
    const c = captured.current;
    captured.current = null;
    if (c && c.el.hasPointerCapture?.(c.id)) c.el.releasePointerCapture(c.id);
  }, []);

  const cancel = useCallback(() => {
    controller.cancel();
    release();
    setSnap(null);
  }, [controller, release]);

  useEffect(() => {
    if (!snap) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [snap !== null, cancel]);

  useEffect(() => cancel, [cancel]);

  useLayoutEffect(() => {
    const dropped = settle.current;
    settle.current = null;
    if (dropped?.el.isConnected) slide.current = slideFrom(dropped.el, dropped.before);
  }, [drops]);

  /** Notes the heights and gives the tops, both at rest. */
  const measure = (rows: HTMLElement[]) => {
    const boxes = rows.map(boxAtRest);
    heights.current = boxes.map((r) => (horizontal ? r.width : r.height));
    return boxes.map((r) => (horizontal ? r.left : r.top));
  };
  /** A list redrawn during a finger's hold or drag: the row's number may be another row's by now. */
  const redrawn = (parent: Element | null | undefined) => {
    const rows = rowsIn(parent);
    return rows.length !== pressed.current.length || rows.some((row, i) => row !== pressed.current[i]);
  };

  const onPointerDown = (index: number) => (e: ReactPointerEvent<HTMLElement>) => {
    // Beside a resting hand a pen may not count as the first pointer.
    if (e.button !== 0 || (!e.isPrimary && e.pointerType !== "pen")) return;
    const parent = e.currentTarget.parentElement;
    if (!parent) return;
    const rows = rowsIn(parent);
    if (rows.length !== items.length) return;
    pressed.current = rows;
    slide.current?.cancel(); // a press within the slide measures the rows at rest
    holdDrags(e, e.currentTarget, cancel);
    // A release outside the row never reaches the row's onPointerUp: disarm on any window release too.
    const disarm = () => {
      window.removeEventListener("pointerup", disarm, true);
      window.removeEventListener("pointercancel", disarm, true);
      if (!captured.current) controller.cancel();
    };
    window.addEventListener("pointerup", disarm, true);
    window.addEventListener("pointercancel", disarm, true);
    controller.down(horizontal ? e.clientX : e.clientY, index, measure(rows), heights.current);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (!mayDrag(e)) return;
    if (byTouch()) {
      // Half a second and more lies between a finger's press and its drag, and the page can move at any time.
      if (redrawn(e.currentTarget.parentElement)) return cancel();
      controller.remeasure(measure(pressed.current), heights.current);
    }
    const s = controller.move(horizontal ? e.clientX : e.clientY, e.buttons);
    if (!s) {
      if (e.buttons === 0 && snap) cancel();
      return;
    }
    if (!captured.current) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      captured.current = { el: e.currentTarget, id: e.pointerId };
      dragStarted();
    }
    setSnap((old) => (old && old.from === s.from && old.to === s.to && old.dy === s.dy ? old : { ...s }));
  };

  const onPointerUp = () => {
    const el = captured.current?.el;
    if (el && byTouch() && redrawn(el.parentElement)) return cancel();
    const before = el?.getBoundingClientRect();
    const dragged = controller.up();
    release();
    setSnap(null);
    if (dragged) {
      if (el && before) {
        settle.current = { el, before };
        setDrops((n) => n + 1);
      }
      const swallow = (ev: Event) => ev.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
    }
  };

  const rowProps = (index: number): RowProps => {
    const base: RowProps = {
      onPointerDown: onPointerDown(index),
      onPointerMove,
      onPointerUp,
      onPointerCancel: cancel,
      style: undefined,
      "data-drag-index": index,
    };
    if (!snap) return base;
    if (index === snap.from) {
      return { ...base, style: { transform: `translate${horizontal ? "X" : "Y"}(${snap.dy}px)` }, "data-drag-state": "lifted" };
    }
    const shift = shiftFor(index, snap.from, snap.to, heights.current);
    const edge = dropEdge(snap.from, snap.to);
    const out: RowProps = { ...base, style: { transform: `translate${horizontal ? "X" : "Y"}(${shift}px)` }, "data-drag-state": "shifted" };
    if (edge && edge.index === index) out["data-drag-edge"] = edge.edge;
    return out;
  };

  /** Option+Up/Down on row `index` moves it one place; the next frame, the keyboard goes to what `find` gives. */
  const onArrowKey = (index: number, find: () => HTMLElement | null) => (e: ReactKeyboardEvent) => {
    if (!e.altKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const to = index + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= items.length) return;
    onReorder(index, to);
    requestAnimationFrame(() => focusByKey(find()));
  };

  return { rowProps, onArrowKey, dragging: snap ? { from: snap.from, to: snap.to } : null };
}
