import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { focusByKey } from "../components/focusByKey";
import { byTouch } from "../components/touchHold";
import { byHand } from "../touchInput";
import type { ToolbarPanel } from "../toolbar/registry";

export function useFocusBarReveal({
  focusMode,
  focusHidesToolbar,
  showToolbar,
  panel,
  barRef,
}: {
  focusMode: boolean;
  focusHidesToolbar: boolean;
  showToolbar: boolean;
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
  // Focus mode hides the bar, split view's shared bar too (owner decision 14, WS-11): only the writer whose
  // showToolbar is true has a bar. In split view it is drawn over the top of the panes when revealed.
  const hidesBar = focusMode && focusHidesToolbar && showToolbar;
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
    // A finger or a pencil comes near only by touching (a pencil passing over while it writes is not asking): a tap
    // near the top shows the bar, a tap elsewhere puts it away. On the click, so that a bar sliding in cannot get
    // under the finger and take the tap.
    const onTap = (event: MouseEvent) => {
      if (event.detail && byTouch()) onPointer(event as PointerEvent);
    };
    const onNear = (event: PointerEvent) => {
      if (!byHand()) onPointer(event);
    };
    document.addEventListener("pointermove", onNear);
    document.addEventListener("click", onTap, true);
    return () => {
      document.removeEventListener("pointermove", onNear);
      document.removeEventListener("click", onTap, true);
      cancelAnimationFrame(frame);
      window.clearTimeout(hideTimer.current);
      hideTimer.current = undefined;
    };
  }, [hidesBar, reveal, scheduleHide, hideNow]);
  const focusToolbarNow = () => {
    reveal(true);
    // KB-21: the bar's one Tab stop (the control last focused in it, else its first).
    const bar = barRef.current;
    focusByKey(bar?.querySelector<HTMLElement>('[tabindex="0"]:not(.popover *)') ?? bar?.querySelector<HTMLElement>("button:not(:disabled)"));
  };
  return { hidesBar, revealed, revealByKey, reveal, scheduleHide, hideNow, focusToolbarNow };
}
