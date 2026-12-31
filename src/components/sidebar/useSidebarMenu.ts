import { useCallback, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { useOptionalAppContext } from "../../actions/context";
import { lastInput } from "../../inputMode";
import type { PaneContent } from "../../split";
import type { ContextMenuItem } from "../ContextMenu";
import { keyboardMove } from "../dragReorder";
import { focusByKey } from "../focusByKey";

/** Presses on controls inside a row stay clicks, edits and text selections. */
export const onRow =
  (down: (e: React.PointerEvent<HTMLElement>) => void, skip: string) =>
  (e: React.PointerEvent<HTMLElement>) => {
    if (e.target instanceof Element && e.target.closest(skip)) return;
    down(e);
  };

/** Keyboard moves of rows and headings, and the right-click menu of each. */
export function useSidebarMenu({
  aside,
  announce,
  pendingFocus,
  chosen,
}: {
  aside: RefObject<HTMLElement | null>;
  announce: (text: string) => void;
  pendingFocus: MutableRefObject<string | null>;
  chosen: () => void;
}) {
  /** Option+Up/Down on a focused row or heading moves it past its neighbour
   *  among the rows shown, at once (no drag state, nothing animates). */
  const chord = (
    e: React.KeyboardEvent,
    id: string,
    title: string,
    shown: readonly string[],
    all: readonly string[],
    move: ((id: string, to: number) => void) | undefined,
  ) => {
    const dir = keyboardMove(e);
    if (!dir || !move || !shown.includes(id)) return;
    e.preventDefault();
    moveBy(dir, id, title, shown, all, move);
  };
  /** One step up (-1) or down (1) among the rows shown: the chord and the
   *  context menu's Move items. `focusId` is the row refocused afterwards. */
  const moveBy = (
    dir: -1 | 1,
    id: string,
    title: string,
    shown: readonly string[],
    all: readonly string[],
    move: (id: string, to: number) => void,
    focusId = id,
  ) => {
    const next = shown[shown.indexOf(id) + dir];
    if (next === undefined) {
      announce(`${title} is already ${dir < 0 ? "first" : "last"}`);
      return;
    }
    const to = all.indexOf(next);
    move(id, to);
    pendingFocus.current = focusId;
    announce(`Moved ${title} to position ${to + 1} of ${all.length}`);
  };
  const describeBeside = useOptionalAppContext()?.app.describeBeside;
  /** An item that goes somewhere, as a tap on the row does. Chosen by a key, it leaves the sidebar as it is. */
  const going = (label: string, run: () => void, disabled?: boolean): ContextMenuItem => ({
    label,
    disabled,
    run: () => { run(); if (lastInput() === "pointer") chosen(); },
  });
  const openItem = (run: () => void) => going("Open", run);
  /** A row's "Open beside". A menu row has no second line, so the label itself names what it would replace. */
  const openBesideItem = (target: PaneContent, run: () => void, disabled?: boolean): ContextMenuItem => {
    const replaced = /^Replaces (.*) (?:on|in) the (?:left|middle|right)$/.exec(describeBeside?.(target) ?? "")?.[1];
    return going(replaced ? `Open beside -- replaces ${replaced}` : "Open beside", run, disabled);
  };
  // Right-click / Shift+F10 / ContextMenu-key menu on rows and group headings.
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    rowId: string;
    label: string;
    items: ContextMenuItem[];
    target?: { kind: "section" | "fragment"; id: string };
    viaKeyboard: boolean;
  } | null>(null);
  const menuRow = useRef<string | null>(null);
  menuRow.current = menu?.rowId ?? null;
  const closeMenu = useCallback((restore: boolean) => {
    const rowId = menuRow.current;
    setMenu(null);
    if (rowId && restore)
      focusByKey(aside.current?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(rowId)}"]`));
  }, []);
  /** Move up / Move down items, disabled at the ends of the rows shown. */
  const moveItems = (
    id: string,
    title: string,
    shown: readonly string[],
    all: readonly string[],
    move: ((id: string, to: number) => void) | undefined,
    focusId = id,
  ): ContextMenuItem[] =>
    move
      ? ([-1, 1] as const).map((dir) => ({
          label: dir < 0 ? "Move up" : "Move down",
          disabled: shown[shown.indexOf(id) + dir] === undefined,
          run: () => moveBy(dir, id, title, shown, all, move, focusId),
        }))
      : [];
  /** contextmenu and Shift+F10 / ContextMenu-key handlers for one row button;
   *  other keys go on to `onKeyDown` (the chord). */
  const menuProps = (
    rowId: string,
    title: string,
    items: () => ContextMenuItem[],
    onKeyDown?: (e: React.KeyboardEvent) => void,
    target?: { kind: "section" | "fragment"; id: string },
  ) => ({
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY, rowId, label: `${title} actions`, items: items(), target, viaKeyboard: false });
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      if ((e.shiftKey && e.key === "F10") || e.key === "ContextMenu") {
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        setMenu({ x: r.left, y: r.bottom, rowId, label: `${title} actions`, items: items(), target, viaKeyboard: true });
        return;
      }
      onKeyDown?.(e);
    },
  });
  return { menu, setMenu, closeMenu, chord, moveItems, menuProps, openItem, openBesideItem };
}
