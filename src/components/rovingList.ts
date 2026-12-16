import { useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type RefObject } from "react";
import { focusByKey } from "./focusByKey";

export type RovingPlace = { row: number; stop: number };

export function rovingMove(key: string, at: RovingPlace, stopsPerRow: readonly number[]): RovingPlace | null {
  switch (key) {
    case "ArrowDown":
      return at.row < stopsPerRow.length - 1 ? { row: at.row + 1, stop: 0 } : null;
    case "ArrowUp":
      return at.row > 0 ? { row: at.row - 1, stop: 0 } : null;
    case "Home":
      return stopsPerRow.length ? { row: 0, stop: 0 } : null;
    case "End":
      return stopsPerRow.length ? { row: stopsPerRow.length - 1, stop: 0 } : null;
    case "ArrowRight":
      return at.stop < (stopsPerRow[at.row] ?? 0) - 1 ? { row: at.row, stop: at.stop + 1 } : null;
    case "ArrowLeft":
      return at.stop > 0 ? { row: at.row, stop: at.stop - 1 } : null;
    default:
      return null;
  }
}

const STOP_SELECTOR = "button, a[href], input, select, [tabindex]";

type RovingSpec = {
  lists: string;
  rows: string;
  preferred?: (list: HTMLElement) => HTMLElement | null;
};

type RovingListProps = {
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onFocus: (event: FocusEvent<HTMLElement>) => void;
};

function listElements(root: HTMLElement, selector: string): HTMLElement[] {
  if (root.matches(selector)) return [root];
  return Array.from(root.querySelectorAll<HTMLElement>(selector));
}

function rowElements(list: HTMLElement, selector: string): HTMLElement[] {
  return Array.from(list.querySelectorAll<HTMLElement>(selector)).filter((row) => row.getClientRects().length > 0);
}

const usable = (stop: HTMLElement) => !stop.matches(":disabled") && stop.getAttribute("aria-disabled") !== "true";

/** A row's stops: the row itself first when it is a control (a rail line is one button), then its own controls. */
function rowStops(row: HTMLElement, rowSelector: string): HTMLElement[] {
  const own = row.matches(STOP_SELECTOR) && usable(row) ? [row] : [];
  return own.concat(
    Array.from(row.querySelectorAll<HTMLElement>(STOP_SELECTOR)).filter((stop) => usable(stop) && stop.closest(rowSelector) === row),
  );
}

function stopsInList(list: HTMLElement, rows: readonly HTMLElement[], rowSelector: string): HTMLElement[] {
  return rows.flatMap((row) => rowStops(row, rowSelector)).filter((stop) => list.contains(stop));
}

export function useRovingLists(root: RefObject<HTMLElement | null>, spec: RovingSpec): RovingListProps {
  const remembered = useRef(new WeakMap<HTMLElement, HTMLElement>());

  useLayoutEffect(() => {
    const container = root.current;
    if (!container) return;
    for (const list of listElements(container, spec.lists)) {
      const rows = rowElements(list, spec.rows);
      const stops = stopsInList(list, rows, spec.rows);
      for (const stop of stops) stop.tabIndex = -1;
      const previous = remembered.current.get(list);
      const preferred = spec.preferred?.(list) ?? null;
      const selected = previous && stops.includes(previous)
        ? previous
        : preferred && stops.includes(preferred)
          ? preferred
          : stops[0];
      // Only onFocus remembers: the preferred stop (the open row, the active line) is asked again after every render.
      if (selected) selected.tabIndex = 0;
    }
  });

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    const container = root.current;
    const target = event.target as HTMLElement;
    if (!container || !container.contains(target)) return;
    for (const list of listElements(container, spec.lists)) {
      const rows = rowElements(list, spec.rows);
      const stops = stopsInList(list, rows, spec.rows);
      if (!stops.includes(target)) continue;
      for (const stop of stops) {
        if (stop !== target && stop.tabIndex === 0) stop.tabIndex = -1;
      }
      target.tabIndex = 0;
      remembered.current.set(list, target);
      return;
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const target = event.target as HTMLElement;
    if (
      target.matches("input, textarea, select, [contenteditable='true']")
      || target.isContentEditable
      || (target.hasAttribute("aria-haspopup") && target.getAttribute("aria-expanded") === "true")
    ) return;
    const container = root.current;
    if (!container || !container.contains(target)) return;

    // The target's own row (the innermost, as rowStops counts it), not the first row that contains it.
    const row = target.closest<HTMLElement>(spec.rows);
    if (!row) return;
    for (const list of listElements(container, spec.lists)) {
      const rows = rowElements(list, spec.rows);
      const rowIndex = rows.indexOf(row);
      if (rowIndex < 0) continue;
      const stopsByRow = rows.map((row) => rowStops(row, spec.rows));
      const stopIndex = stopsByRow[rowIndex].indexOf(target);
      if (stopIndex < 0) return;
      const place = rovingMove(event.key, { row: rowIndex, stop: stopIndex }, stopsByRow.map((stops) => stops.length));
      if (!place) return;
      const next = stopsByRow[place.row]?.[place.stop];
      if (!next) return;
      event.preventDefault();
      focusByKey(next);
      return;
    }
  };

  return { onKeyDown, onFocus };
}
