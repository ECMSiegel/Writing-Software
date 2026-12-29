import { cloneElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { FocusEvent as ReactFocusEvent, PointerEvent as ReactPointerEvent, ReactElement, Ref } from "react";
import { createPortal } from "react-dom";
import { nearestScrollBoundary } from "./Popover";
import { isFinger } from "../touchInput";
import { addDescribedBy, placeTip, removeDescribedBy, tipAnchor, tipHost, tipOwner, tipWanted } from "./tipPlacement";
import "./overflow-tip.css";

// The one shared tip. It shows `label` at once on keyboard focus and after 500 ms of pointer rest, when the
// child's own text is cut (measured at the moment it would show) or always when `always` is set. With `rowFocus`, key
// focus on any control in the child's parent element shows it too, and the tip is placed below that whole row, never
// on the control. `aria-describedby` goes on the control that has
// keyboard focus, beside the ids it already has, and comes off again when the tip hides. The tip is drawn inside the
// nearest open dialog that holds the child, else in the body. Escape while it shows hides only the tip; but one that is
// only under the pointer, on a control outside what is open, leaves the key to that too.
// A finger has no rest: a hold of the same length shows the tip once the finger lifts, so that it is not in the way of
// a drag or of the menu a hold opens (no tip where one did). It stays until the next touch, and the hold clicks nothing.

const REST_MS = 500;
/** How far a finger may wander and still be holding. */
const HOLD_SLIP = 10;
const menusShown = () => document.querySelectorAll('[role="menu"]').length;

type ChildProps = {
  ref?: Ref<HTMLElement>;
  onPointerEnter?: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove?: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave?: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void;
  onFocus?: (event: ReactFocusEvent<HTMLElement>) => void;
  onBlur?: (event: ReactFocusEvent<HTMLElement>) => void;
};
type Shown = { source: "pointer" | "focus" | "hold"; host: Element };

export function OverflowTip({
  label,
  always = false,
  rowFocus = false,
  cut,
  drawn = false,
  closed = false,
  children,
}: {
  label: string;
  always?: boolean;
  rowFocus?: boolean;
  /** Selector of the parts inside the child that are cut, when the child itself never is (dragged rows: a held
   *  pointer button also hides the tip and starts none). */
  cut?: string;
  /** The child already holds these words, hidden: the tip's are drawn by CSS, so the page's text has them once. */
  drawn?: boolean;
  /** What the control opens is open: no tip, and one that is showing goes, so it neither covers it nor takes Escape. */
  closed?: boolean;
  children: ReactElement<ChildProps>;
}) {
  const id = useId();
  const childRef = useRef<HTMLElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const owner = useRef<Element | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const shownRef = useRef<Shown | null>(null);
  shownRef.current = shown;
  const alwaysRef = useRef(always);
  alwaysRef.current = always;
  const closedRef = useRef(closed);
  closedRef.current = closed;

  const release = useCallback(() => {
    const el = owner.current;
    owner.current = null;
    if (!el) return;
    const next = removeDescribedBy(el.getAttribute("aria-describedby"), id);
    if (next === null) el.removeAttribute("aria-describedby");
    else el.setAttribute("aria-describedby", next);
  }, [id]);
  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    release();
    setShown(null);
  }, [release]);
  useLayoutEffect(() => {
    if (closed) hide();
  }, [closed, hide]);
  const wanted = () => {
    if (closedRef.current) return false;
    const child = childRef.current;
    const parts = !child ? [] : cut ? [...child.querySelectorAll(cut)] : [child];
    return parts.some((el) => tipWanted(alwaysRef.current, el.scrollWidth, el.clientWidth));
  };
  // Focus that arrived by key on the child, or (rowFocus) on a control in its row.
  const keyFocus = useCallback((target: Element, row: boolean) => {
    const child = childRef.current;
    if (!child || !target.matches(":focus-visible")) return;
    const el = tipOwner(target, child, row);
    if (!el || !wanted()) return;
    if (owner.current !== el) {
      release();
      el.setAttribute("aria-describedby", addDescribedBy(el.getAttribute("aria-describedby"), id));
      owner.current = el;
    }
    window.clearTimeout(timer.current);
    setShown({ source: "focus", host: tipHost(child) });
  }, [id, release]);

  const props = children.props;
  const childPropRef = props.ref;
  const setRef = useCallback((node: HTMLElement | null) => {
    childRef.current = node;
    if (typeof childPropRef === "function") childPropRef(node);
    else if (childPropRef) (childPropRef as { current: HTMLElement | null }).current = node;
  }, [childPropRef]);

  // Row focus: listen on the child's parent element.
  useEffect(() => {
    const parent = rowFocus ? childRef.current?.parentElement : null;
    if (!parent) return;
    const onIn = (event: FocusEvent) => {
      // A list the row opened (ListPopover) is no control of the row: no tip over it, and no Escape taken from it.
      const popup = (event.target as Element).closest(".popover");
      if (popup && parent.contains(popup)) return hide();
      keyFocus(event.target as Element, true);
    };
    const onOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      if (next && parent.contains(next)) return;
      if (shownRef.current?.source === "focus") hide();
    };
    parent.addEventListener("focusin", onIn);
    parent.addEventListener("focusout", onOut);
    return () => {
      parent.removeEventListener("focusin", onIn);
      parent.removeEventListener("focusout", onOut);
    };
  }, [rowFocus, keyFocus, hide]);

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    release();
  }, [release]);

  // Placed against the child in window coordinates; reading the tip at 0,0 first finds where its containing block
  // starts, so a transformed or filtered ancestor does not displace it.
  const place = useCallback(() => {
    const tip = tipRef.current;
    const child = childRef.current;
    if (!tip || !child) return;
    tip.style.left = "0px";
    tip.style.top = "0px";
    const origin = tip.getBoundingClientRect();
    const a = child.getBoundingClientRect();
    const row = rowFocus ? child.parentElement?.getBoundingClientRect() ?? null : null;
    const gap = parseFloat(getComputedStyle(child).getPropertyValue("--space-1")) || 4;
    const root = child.ownerDocument.documentElement;
    const host = shown?.host ?? tipHost(child);
    const bounds = host === child.ownerDocument.body
      ? { left: 0, top: 0, width: root.clientWidth, height: root.clientHeight }
      : host.getBoundingClientRect();
    const anchor = tipAnchor({ left: a.left, top: a.top, bottom: a.bottom, width: a.width }, row);
    const at = placeTip(
      {
        left: anchor.left - bounds.left,
        top: anchor.top - bounds.top,
        bottom: anchor.bottom - bounds.top,
        width: anchor.width,
      },
      { width: origin.width, height: origin.height },
      { width: bounds.width, height: bounds.height },
      gap,
    );
    tip.style.left = `${bounds.left + at.left - origin.left}px`;
    tip.style.top = `${bounds.top + at.top - origin.top}px`;
  }, [rowFocus, shown?.host]);
  useLayoutEffect(() => {
    if (shown) place();
  }, [shown, label, place]);

  useEffect(() => {
    if (!shown) return;
    const onScroll = () => {
      const child = childRef.current;
      if (shown.source !== "focus" || !child) return hide();
      // A tip shown by focus follows its child; it hides only once the child has left its scroller's visible box.
      const box = nearestScrollBoundary(child)?.getBoundingClientRect() ?? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
      const r = child.getBoundingClientRect();
      if (r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom) hide();
      else place();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Only under the pointer, as after a click that opened a card or a menu: the key is for what the keyboard is in,
      // unless the control is a part of that. (WebKit leaves the focus on the body after a click on a button.)
      const child = childRef.current;
      const at = document.activeElement === document.body ? child : document.activeElement;
      if (shown.source === "focus" || at?.closest(".popover, [role='dialog']")?.contains(child)) {
        event.preventDefault();
        event.stopPropagation();
      }
      hide();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", onKey, true);
    if (shown.source === "hold") window.addEventListener("pointerdown", hide, true);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", hide, true);
    };
  }, [shown, hide, place]);

  // Pointer rest: the timer starts again while the pointer moves; it shows the tip once the pointer has rested.
  const rest = (buttons: number) => {
    window.clearTimeout(timer.current);
    // The rows with `cut` parts are dragged: with a button held, no tip stays over the drop target.
    if (cut && buttons) return hide();
    timer.current = window.setTimeout(() => {
      const el = childRef.current;
      if (!shownRef.current && el && wanted()) setShown({ source: "pointer", host: tipHost(el) });
    }, REST_MS);
  };

  // The finger's hold, judged when it lifts.
  const hold = (down: ReactPointerEvent<HTMLElement>) => {
    const { pointerId, clientX, clientY, timeStamp } = down;
    const menus = menusShown();
    const noClick = (click: Event) => {
      if (!childRef.current?.contains(click.target as Node)) return;
      click.preventDefault();
      click.stopPropagation();
    };
    const end = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return;
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      if (up.type !== "pointerup" || up.timeStamp - timeStamp < REST_MS) return;
      if (Math.hypot(up.clientX - clientX, up.clientY - clientY) > HOLD_SLIP || menusShown() > menus || !wanted()) return;
      window.addEventListener("click", noClick, { capture: true, once: true });
      // Where no click follows the hold, the next touch must not lose its own.
      window.addEventListener("pointerdown", () => window.removeEventListener("click", noClick, true), { capture: true, once: true });
      setShown({ source: "hold", host: tipHost(childRef.current!) });
    };
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
  };

  const child = cloneElement(children, {
    ref: setRef,
    onPointerEnter: (event: ReactPointerEvent<HTMLElement>) => {
      props.onPointerEnter?.(event);
      if (!isFinger(event)) rest(event.buttons);
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      props.onPointerMove?.(event);
      if (!isFinger(event) && (!shownRef.current || event.buttons)) rest(event.buttons);
    },
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      props.onPointerDown?.(event);
      if (isFinger(event)) hold(event);
    },
    onPointerLeave: (event: ReactPointerEvent<HTMLElement>) => {
      props.onPointerLeave?.(event);
      window.clearTimeout(timer.current);
      if (shownRef.current?.source === "pointer") hide();
    },
    onFocus: (event: ReactFocusEvent<HTMLElement>) => {
      props.onFocus?.(event);
      if (!rowFocus) keyFocus(event.target, false);
    },
    onBlur: (event: ReactFocusEvent<HTMLElement>) => {
      props.onBlur?.(event);
      if (rowFocus) return;
      const next = event.relatedTarget as Node | null;
      if (next && childRef.current?.contains(next)) return;
      if (shownRef.current?.source === "focus") hide();
    },
  });

  return (
    <>
      {child}
      {shown &&
        createPortal(
          <div ref={tipRef} role="tooltip" id={id} className="overflow-tip tip" data-drawn={drawn ? label : undefined}>
            {drawn ? null : label}
          </div>,
          shown.host,
        )}
    </>
  );
}
