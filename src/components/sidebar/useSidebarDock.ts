import { flushSync } from "react-dom";
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { readSidebarPreferences } from "../../sidebarPreferences";
import { settingsStorage } from "../../settings/store";
import { dragDivider } from "../../app/asideResizer";
import { SIDEBAR_MAX, SIDEBAR_MIN } from "../floating";
import type { Props } from "./types";

export const SIDEBAR_LEAVE_MS = 300;

/** Focus mode can hide a pinned sidebar, and a hidden field takes no keyboard: it is shown until the keyboard, or a
 *  press, goes outside it. A press on a result inside may take the focus from the field (WebKit), so no `focusout`. */
function showForSearch(shell: Element) {
  shell.setAttribute("data-searching", "");
  const leave = (event: Event) => {
    if (shell.contains(event.target as Node)) return;
    shell.removeAttribute("data-searching");
    document.removeEventListener("focusin", leave);
    document.removeEventListener("pointerdown", leave, true);
  };
  document.addEventListener("focusin", leave);
  document.addEventListener("pointerdown", leave, true);
}
export type SidebarPrefs = { width: number; pinned: boolean };

/** The stored width and pin of the sidebar. Settings "Reset everything" rewrites them and fires one event. */
export function useSidebarPrefs(): { prefs: SidebarPrefs; setPrefs: Dispatch<SetStateAction<SidebarPrefs>> } {
  const [prefs, setPrefs] = useState(() => {
    const { width, pinned } = readSidebarPreferences(settingsStorage);
    return { width, pinned };
  });
  useEffect(() => {
    const reread = () => {
      const { width, pinned } = readSidebarPreferences(settingsStorage);
      setPrefs((old) => (old.width === width && old.pinned === pinned ? old : { width, pinned }));
    };
    window.addEventListener("personal-word:sidebar-prefs-changed", reread);
    return () => window.removeEventListener("personal-word:sidebar-prefs-changed", reread);
  }, []);
  return { prefs, setPrefs };
}

/** Whether the sidebar is shown: pinned, revealed by hover or key, tucked, or floating in the margin. */
export function useSidebarDock({
  props,
  prefs,
  setPrefs,
  aside,
}: {
  props: Props;
  prefs: SidebarPrefs;
  setPrefs: Dispatch<SetStateAction<SidebarPrefs>>;
  aside: RefObject<HTMLElement | null>;
}) {
  const [revealed, setRevealed] = useState(false);
  const [focusKey, setFocusKey] = useState(0);
  // Docked on screen: pinned and not tucked by the workspace fit. A tucked sidebar acts unpinned.
  const docked = prefs.pinned && !props.tucked;
  const pinnedRef = useRef(docked);
  const tuckedRef = useRef(props.tucked);
  tuckedRef.current = props.tucked;
  const bringBackRef = useRef(props.onBringBack);
  bringBackRef.current = props.onBringBack;
  pinnedRef.current = docked;
  const leaveTimer = useRef<number | undefined>(undefined);
  const cancelLeave = () => {
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = undefined;
  };
  const scheduleHide = (keepOpen: () => boolean) => {
    cancelLeave();
    if (keepOpen()) return;
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = undefined;
      if (!keepOpen()) setRevealed(false);
    }, SIDEBAR_LEAVE_MS);
  };
  useEffect(() => cancelLeave, [docked, revealed]);
  const reveal = (focus = false) => {
    cancelLeave();
    setRevealed(true);
    if (focus) setFocusKey((n) => n + 1);
  };
  useEffect(() => {
    if (focusKey)
      aside.current
        ?.querySelector<HTMLElement>(".sidebar-title-row .sidebar-pin")
        ?.focus();
  }, [focusKey]);
  // Bring a tucked sidebar back: docked if it fits, else shown as an overlay; nothing is saved.
  const bringBack = () => {
    cancelLeave();
    bringBackRef.current?.();
    setRevealed(true);
  };
  // A layout effect: the reveal must land before the browser moves focus out of the now-inert sidebar.
  useLayoutEffect(() => {
    cancelLeave();
    if (!props.tucked) setRevealed(false);
    // A tuck must not hide the control that has keyboard focus: the sidebar stays shown as an overlay.
    else if (aside.current?.contains(document.activeElement) && document.activeElement?.matches(":focus-visible")) setRevealed(true);
  }, [props.tucked]);
  useEffect(() => {
    const toggle = () => {
      cancelLeave();
      if (tuckedRef.current) return bringBack();
      setPrefs((p) => ({ ...p, pinned: !p.pinned }));
      setRevealed(false);
    };
    // Find in project: a hidden sidebar is shown for the search, over the page; neither the pin nor a width changes.
    // Drawn at once: a hidden field takes no keyboard, and the next letter would go into the writing.
    const search = () => {
      if (!pinnedRef.current) flushSync(() => reveal());
      const field = aside.current?.querySelector<HTMLElement>(".search input");
      field?.focus();
      if (field && document.activeElement !== field) {
        showForSearch(field.closest(".sidebar-shell")!);
        field.focus();
      }
    };
    window.addEventListener("personal-word:find-in-project", search);
    window.addEventListener("personal-word:toggle-sidebar", toggle);
    return () => {
      window.removeEventListener("personal-word:find-in-project", search);
      window.removeEventListener("personal-word:toggle-sidebar", toggle);
    };
  }, []);
  const expanded = docked || revealed;
  // Floating: only when the setting is on and the left margin has
  // room; otherwise the normal pinned panel or overlay.
  const isFloating = !!(props.floating && props.floatFit?.fits);
  const floatWidth = Math.min(prefs.width, props.floatFit?.width ?? prefs.width);

  const startResize = (event: React.PointerEvent) => {
    // Floating: the drawn width is capped by the margin, so the drag starts
    // from it and stops at the margin's room. Docked in a split it stops where a pane would be too narrow (A7).
    const start = event.clientX,
      stored = prefs.width,
      width = isFloating ? floatWidth : stored,
      max = isFloating ? Math.max(SIDEBAR_MIN, floatWidth, props.floatFit!.width) : Math.min(SIDEBAR_MAX, props.sidebarMax ?? SIDEBAR_MAX);
    const set = (next: number) => setPrefs((p) => ({ ...p, width: next }));
    dragDivider(
      event, "sidebar",
      (e) => set(Math.max(SIDEBAR_MIN, Math.min(max, width + e.clientX - start))),
      () => set(stored),
    );
  };

  return { docked, revealed, setRevealed, expanded, reveal, bringBack, startResize, isFloating, floatWidth, cancelLeave, scheduleHide };
}
