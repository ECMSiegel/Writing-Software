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

/** KB-21: one line of stops (the formatting bar). Right and Left move one stop, Home and End go to the ends; no wrap. */
export function lineMove(key: string, at: number, count: number): number | null {
  switch (key) {
    case "ArrowRight":
      return at < count - 1 ? at + 1 : null;
    case "ArrowLeft":
      return at > 0 ? at - 1 : null;
    case "Home":
      return count ? 0 : null;
    case "End":
      return count ? count - 1 : null;
    default:
      return null;
  }
}

const STOP_SELECTOR = "button, a[href], input, select, [tabindex]";
/** An open panel, popover or menu drawn inside a line (Popover's root): its controls are not stops of the line. */
const PANEL_SELECTOR = ".popover";

type RovingSpec = {
  lists: string;
  rows: string;
  preferred?: (list: HTMLElement) => HTMLElement | null;
  /** KB-21: each list is one line of stops with no rows (`rows` is not read). */
  line?: boolean;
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

/** A line's stops: every usable control with a box, leaving out what an open panel inside the line holds.
 * `all` also keeps greyed and boxless controls, so a remembered stop that greys out gives up its tabindex. */
function lineStops(list: HTMLElement, all = false): HTMLElement[] {
  return Array.from(list.querySelectorAll<HTMLElement>(STOP_SELECTOR)).filter((stop) => {
    if (!all && (!usable(stop) || stop.getClientRects().length === 0)) return false;
    const panel = stop.closest(PANEL_SELECTOR);
    return !(panel && list.contains(panel));
  });
}

/** A size box (NumberInput with `barNav`) in its navigation state is moved past like a button. */
const plainStop = (target: HTMLElement) =>
  target instanceof HTMLInputElement && target.readOnly && target.getAttribute("data-bar-nav") === "true";

export function useRovingLists(root: RefObject<HTMLElement | null>, spec: RovingSpec): RovingListProps {
  const remembered = useRef(new WeakMap<HTMLElement, HTMLElement>());

  useLayoutEffect(() => {
    const container = root.current;
    if (!container) return;
    for (const list of listElements(container, spec.lists)) {
      const stops = spec.line ? lineStops(list) : stopsInList(list, rowElements(list, spec.rows), spec.rows);
      for (const stop of spec.line ? lineStops(list, true) : stops) stop.tabIndex = -1;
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
      const stops = spec.line ? lineStops(list) : stopsInList(list, rowElements(list, spec.rows), spec.rows);
      if (!stops.includes(target)) continue;
      for (const stop of spec.line ? lineStops(list, true) : stops) {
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
    const ownKeys =
      target.matches("input, textarea, select, [contenteditable='true']")
      || target.isContentEditable
      || (target.hasAttribute("aria-haspopup") && target.getAttribute("aria-expanded") === "true");
    if (ownKeys && !(spec.line && plainStop(target))) return;
    const container = root.current;
    if (!container || !container.contains(target)) return;

    if (spec.line) {
      for (const list of listElements(container, spec.lists)) {
        // An open list or menu drawn inside the line has no Left or Right of its own: unprevented, WebKit moves focus
        // out of it into the text. The key does nothing there, as in Chromium.
        const menu = target.closest<HTMLElement>("[role='listbox'], [role='menu']");
        if (menu && list.contains(menu) && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
          event.preventDefault();
          return;
        }
        const stops = lineStops(list);
        const at = stops.indexOf(target);
        if (at < 0) continue;
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
        // Taken at the ends too: unprevented, WebKit moves focus out of the bar (into the text).
        event.preventDefault();
        const next = lineMove(event.key, at, stops.length);
        if (next !== null) focusByKey(stops[next]);
        return;
      }
      return;
    }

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
