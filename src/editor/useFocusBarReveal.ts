import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { ToolbarPanel } from "../toolbar/registry";

export function useFocusBarReveal({
  focusMode,
  focusHidesToolbar,
  showToolbar,
  toolbarTarget,
  panel,
  barRef,
}: {
  focusMode: boolean;
  focusHidesToolbar: boolean;
  showToolbar: boolean;
  toolbarTarget: HTMLElement | null | undefined;
  panel: ToolbarPanel | null;
  barRef: RefObject<HTMLDivElement | null>;
}) {
  // Focus mode hides the bar until it is needed: the pointer nears the top of
  // the writing area, keyboard focus enters the bar, or the focusToolbar
  // shortcut runs. A pointer reveal animates; a keyboard reveal is instant.
  const [revealed, setRevealed] = useState(false);
  const [revealByKey, setRevealByKey] = useState(false);
  const revealedRef = useRef(false);
  const hideTimer = useRef<number | undefined>(undefined);
  const panelOpenRef = useRef(false);
  panelOpenRef.current = panel !== null;
  // Only the single-pane bar hides in focus mode: split view's shared bar (toolbarTarget set) stays
  // visible, so neither pane jumps and the bar never covers the pane headers.
  const hidesBar = focusMode && focusHidesToolbar && showToolbar && toolbarTarget === undefined;
  const reveal = useCallback((byKey: boolean) => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = undefined;
    revealedRef.current = true;
    setRevealed(true);
    if (byKey) setRevealByKey(true);
  }, []);
  const scheduleHide = useCallback(() => {
    if (!revealedRef.current || hideTimer.current !== undefined) return;
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = undefined;
      if (panelOpenRef.current) return;
      if (barRef.current?.contains(document.activeElement)) return;
      revealedRef.current = false;
      setRevealed(false);
    }, 600);
  }, []);
  const hideNow = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = undefined;
    revealedRef.current = false;
    setRevealed(false);
  }, []);
  useEffect(() => {
    if (!hidesBar) {
      hideNow();
      setRevealByKey(false);
      return;
    }
    let frame = 0;
    let last: PointerEvent | null = null;
    const onMove = () => {
      frame = 0;
      const bar = barRef.current;
      const host = bar?.parentElement;
      if (!bar || !host || !last) return;
      const rect = host.getBoundingClientRect();
      const nearTop =
        last.clientX >= rect.left &&
        last.clientX <= rect.right &&
        last.clientY >= rect.top &&
        last.clientY <= rect.top + 56;
      const overBar = last.target instanceof Node && bar.contains(last.target);
      if (nearTop || (revealedRef.current && overBar)) {
        setRevealByKey(false);
        reveal(false);
      } else scheduleHide();
    };
    const onPointer = (event: PointerEvent) => {
      last = event;
      if (!frame) frame = requestAnimationFrame(onMove);
    };
    document.addEventListener("pointermove", onPointer);
    return () => {
      document.removeEventListener("pointermove", onPointer);
      cancelAnimationFrame(frame);
      window.clearTimeout(hideTimer.current);
      hideTimer.current = undefined;
    };
  }, [hidesBar, reveal, scheduleHide, hideNow]);
  const focusToolbarNow = () => {
    reveal(true);
    barRef.current
      ?.querySelector<HTMLElement>("button:not(:disabled)")
      ?.focus();
  };
  const focusToolbarRef = useRef(focusToolbarNow);
  focusToolbarRef.current = focusToolbarNow;
  return { hidesBar, revealed, revealByKey, reveal, scheduleHide, hideNow, focusToolbarRef };
}
