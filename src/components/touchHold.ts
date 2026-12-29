// A finger or a pen, told apart: a tap, a scroll, a hold (the menu a right-click opens) and a hold that then moves (a drag).
// Safari on an iPad sends no `contextmenu` for a finger, and takes a finger that moves for a scroll: it sends
// `pointercancel` and no more moves. Only a prevented `touchmove` keeps it from that, so a drag may start after a hold only.
// A mouse passes through here untouched.
import { fingerHolds, TEXT_AREAS } from "../native/webMenu";

export const HOLD_MS = 500;
/** How far a resting finger may stray; about where Safari itself starts a scroll. */
const STRAY = 10;
/** Sent on the window when a held finger starts to drag: the menu the hold opened goes away. */
export const HOLD_DRAG_EVENT = "personal-word:hold-drag";
/** Text has the system's own hold; a slider or a divider follows the finger from the first pixel; a menu has no menu. */
const NO_HOLD = `${TEXT_AREAS}, [role="menu"], [role="slider"], [role="separator"]`;

type Press = {
  id: number;
  target: Element;
  x: number;
  y: number;
  timer?: number;
  /** The finger is still down. */
  down: boolean;
  held: boolean;
  /** Moved after the hold. */
  moved: boolean;
  /** A list that reorders has this press. */
  drags: boolean;
  /** The end of this press must press nothing. */
  swallow: boolean;
};
/** The latest press, kept after its release until the next one; null for a mouse. */
let press: Press | null = null;

type Pointer = Pick<PointerEvent, "pointerId" | "pointerType">;
const isTouch = (e: Pointer) => e.pointerType === "touch" || e.pointerType === "pen";

/** Was the latest press a finger or a pen? */
export const byTouch = () => press !== null;

/** On `pointerdown`: this press may become a drag, so a held finger does not scroll the page. */
export function holdDrags(e: Pointer): void {
  if (press?.id === e.pointerId) press.drags = true;
}

/** Whether a move of this pointer may drag: a mouse always, a finger only once it was held and has moved since. */
export const mayDrag = (e: Pointer) => !isTouch(e) || (press?.id === e.pointerId && press.moved);

/** The end of this press must not press what is under it. Does nothing for a mouse. */
export function swallowTap(): void {
  if (press) press.swallow = true;
}

/** A drag has started. Does nothing for a mouse. */
export function dragStarted(): void {
  if (!press) return;
  swallowTap();
  window.dispatchEvent(new Event(HOLD_DRAG_EVENT));
}

/** Whether the hold at `target` is ours: the nearest of the list above and `data-hold` decides. */
const holdable = (target: Element) => target.closest(`${NO_HOLD}, [data-hold]`)?.hasAttribute("data-hold") ?? true;

function hold(p: Press): void {
  p.held = true;
  const event = new MouseEvent("contextmenu", {
    bubbles: true, cancelable: true, composed: true, view: window, button: 2, clientX: p.x, clientY: p.y,
  });
  fingerHolds.add(event);
  p.target.dispatchEvent(event);
  if (event.defaultPrevented) p.swallow = true;
}

export function installTouchHold(): void {
  const on = <K extends keyof WindowEventMap>(type: K, run: (e: WindowEventMap[K]) => void) =>
    window.addEventListener(type, run, { capture: true, passive: false });
  const letGo = () => { window.clearTimeout(press?.timer); if (press) press.down = false; };

  on("pointerdown", (e) => {
    if (isTouch(e) && !e.isPrimary) {
      // A second finger is a pinch, unless the first one already holds something.
      if (!press?.held) window.clearTimeout(press?.timer);
      return;
    }
    window.clearTimeout(press?.timer);
    const target = e.target;
    if (!isTouch(e) || e.button !== 0 || !(target instanceof Element)) { press = null; return; }
    const p: Press = { id: e.pointerId, target, x: e.clientX, y: e.clientY, down: true, held: false, moved: false, drags: false, swallow: false };
    press = p;
    if (holdable(target)) p.timer = window.setTimeout(() => hold(p), HOLD_MS);
  });
  on("pointermove", (e) => {
    if (press?.id !== e.pointerId || !press.down || Math.hypot(e.clientX - press.x, e.clientY - press.y) < STRAY) return;
    if (press.held) press.moved = true;
    else window.clearTimeout(press.timer);
  });
  on("pointerup", (e) => { if (press?.id === e.pointerId) letGo(); });
  on("pointercancel", (e) => { if (press?.id === e.pointerId) letGo(); });
  // Listened for all the time: Safari asks only the listeners that were there when the finger came down.
  on("touchmove", (e) => {
    if (press?.held && (press.drags || press.swallow) && e.cancelable) e.preventDefault();
  });
  // No click, and no focus for what is underneath.
  on("touchend", (e) => { if (press?.swallow && e.cancelable) e.preventDefault(); });
  on("click", (e) => {
    if (!press?.swallow || !e.detail) return; // a key's click has no detail
    e.preventDefault();
    e.stopImmediatePropagation();
  });
  // Android and Windows send one of their own for a finger. Ours takes its place, so there is one menu and one rule.
  on("contextmenu", (e) => {
    if (!press || !e.isTrusted || !(press.down || press.held) || !holdable(press.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (press.held) return;
    window.clearTimeout(press.timer);
    hold(press);
  });
  // A finger drags by the hold above, never by the browser's own drag, which would take the press away.
  on("dragstart", (e) => { if (press?.down && press.drags) e.preventDefault(); });
}
