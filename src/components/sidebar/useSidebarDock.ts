import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { readSidebarPreferences } from "../../sidebarPreferences";
import { dragDivider } from "../../app/asideResizer";
import type { Props } from "./types";

export const SIDEBAR_LEAVE_MS = 300;
export type SidebarPrefs = { width: number; pinned: boolean };

/** The stored width and pin of the sidebar. Settings "Reset everything" rewrites them and fires one event. */
export function useSidebarPrefs(): { prefs: SidebarPrefs; setPrefs: Dispatch<SetStateAction<SidebarPrefs>> } {
  const [prefs, setPrefs] = useState(() => {
    const { width, pinned } = readSidebarPreferences(localStorage);
    return { width, pinned };
  });
  // Settings "Reset everything" rewrites the stored width and pin, then fires this event.
  useEffect(() => {
    const reread = () => {
      const { width, pinned } = readSidebarPreferences(localStorage);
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
  // Docked on screen: pinned and not tucked by the workspace fit (WS-1). A tucked sidebar acts unpinned.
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
  // Bring a tucked sidebar back (W3): docked if it fits, else shown as an overlay; nothing is saved.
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
    const revealSidebar = () => {
      if (pinnedRef.current || tuckedRef.current) toggle();
      else reveal(true);
    };
    window.addEventListener("personal-word:toggle-sidebar", toggle);
    window.addEventListener("personal-word:reveal-sidebar", revealSidebar);
    return () => {
      window.removeEventListener("personal-word:toggle-sidebar", toggle);
      window.removeEventListener("personal-word:reveal-sidebar", revealSidebar);
    };
  }, []);
  const expanded = docked || revealed;
  // Floating (wave 5, C3): only when the setting is on and the left margin has
  // room; otherwise the normal pinned panel or overlay.
  const isFloating = !!(props.floating && props.floatFit?.fits);
  const floatWidth = Math.min(prefs.width, props.floatFit?.width ?? prefs.width);

  const startResize = (event: React.PointerEvent) => {
    // Floating: the drawn width is capped by the margin, so the drag starts
    // from it and stops at the margin's room. Docked in a split it stops where a pane would be too narrow (A7).
    const start = event.clientX,
      stored = prefs.width,
      width = isFloating ? floatWidth : stored,
      max = isFloating ? Math.max(190, floatWidth, props.floatFit!.width) : Math.min(520, props.sidebarMax ?? 520);
    const set = (next: number) => setPrefs((p) => ({ ...p, width: next }));
    dragDivider(
      event, "sidebar",
      (e) => set(Math.max(190, Math.min(max, width + e.clientX - start))),
      () => set(stored),
    );
  };

  return { docked, revealed, setRevealed, expanded, reveal, bringBack, startResize, isFloating, floatWidth, cancelLeave, scheduleHide };
}
