// A finger or a pen, told apart: a tap, a scroll, a hold (the menu a right-click opens) and a hold that then moves (a drag).
// Safari on an iPad sends no `contextmenu` for a finger, and takes a finger that moves for a scroll: it sends
// `pointercancel` and no more moves. Only a prevented `touchmove` keeps it from that, so a drag may start after a hold only.
// One gesture at a time: it belongs to the pointer that began it. While it lasts no other pointer is heard, so none can
// move, end or save it. And only a clean release saves: a cancelled touch, or a page that moved underneath, changes nothing.
// A mouse passes through here untouched.
import { fingerHolds, TEXT_AREAS } from "../native/webMenu";

export const HOLD_MS = 500;
/** How far a resting finger may stray; about where Safari itself starts a scroll. */
const STRAY = 10;
/** Sent on the window when a held finger starts to drag: the menu the hold opened goes away. */
export const HOLD_DRAG_EVENT = "personal-word:hold-drag";
/** Text has the system's own hold; a slider or a divider follows the finger from the first pixel; a menu has no menu. */
const NO_HOLD = `${TEXT_AREAS}, [role="menu"], [role="slider"], [role="separator"]`;

/** What follows its pointer from the first pixel. */
const HANDLE = '[role="slider"], [role="separator"], .doc-image-handle';

type Row = { el: HTMLElement; place: DOMPoint; cancel: () => void };
type Press = {
  id: number;
  type: string;
  /** A finger or a pen; everything but `down` and `dragging` is for these only. */
  touch: boolean;
  target: Element;
  x: number;
  y: number;
  screenX: number;
  screenY: number;
  timer?: number;
  /** Still down. */
  down: boolean;
  held: boolean;
  /** Moved after the hold. */
  moved: boolean;
  /** The row of a list that reorders, where it was last seen, and how to give its drag up. */
  row?: Row;
  dragging: boolean;
  /** The end of this press must press nothing. */
  swallow: boolean;
};
/** The latest press, kept after its release until the next one. */
let press: Press | null = null;

type Pointer = Pick<PointerEvent, "pointerId">;
/** A pen on a screen that also takes fingers is one; the pen of a drawing tablet at a computer is a mouse. */
export const isTouch = (e: Pick<PointerEvent, "pointerType">) =>
  e.pointerType === "touch" || (e.pointerType === "pen" && window.matchMedia("(any-pointer: coarse)").matches);

/** Was the latest press a finger or a pen? */
export const byTouch = () => !!press?.touch;

/** A row's box where it rests, not where a drag or a slide (a fold's) still draws it. */
export function boxAtRest(row: Element): DOMRect {
  const box = row.getBoundingClientRect();
  const moved = new DOMMatrixReadOnly(getComputedStyle(row).transform);
  return new DOMRect(box.x - moved.m41, box.y - moved.m42, box.width, box.height);
}
/** Where a row rests on the glass: the on-screen keyboard and a turned iPad move it. Nowhere once it has left the page. */
function placeOf(row: Element): DOMPoint {
  if (!row.isConnected) return new DOMPoint(NaN, NaN);
  const box = boxAtRest(row);
  return new DOMPoint(box.x - (window.visualViewport?.offsetLeft ?? 0), box.y - (window.visualViewport?.offsetTop ?? 0));
}
const hasShifted = ({ el, place }: Row) => {
  const now = placeOf(el);
  return !(Math.hypot(now.x - place.x, now.y - place.y) < STRAY);
};

/** On `pointerdown`: this press may become a drag of `row`, so a held finger does not scroll the page. `cancel` gives the
 *  drag up with nothing changed. */
export function holdDrags(e: Pointer, el: HTMLElement, cancel: () => void): void {
  if (press?.touch && press.id === e.pointerId) press.row = { el, place: placeOf(el), cancel };
}

/** Whether a move of this pointer may drag: a mouse always, a finger only once it was held and has moved since. */
export const mayDrag = (e: Pointer) => !press || (press.id === e.pointerId && (!press.touch || (press.down && press.moved && !!press.row)));

/** The end of this press must not press what is under it. Does nothing for a mouse. */
export function swallowTap(): void {
  if (press?.touch) press.swallow = true;
}

/** Whether the end of the latest press already presses nothing: its hold opened a menu, or it only closed one. */
export const tapSwallowed = () => !!press?.swallow;

/** A drag has started. */
export function dragStarted(): void {
  if (!press) return;
  press.dragging = true;
  if (!press.touch) return;
  swallowTap();
  window.dispatchEvent(new Event(HOLD_DRAG_EVENT));
}

/** The press does nothing more, and the end of a hold presses nothing. */
function giveUp(p: Press): void {
  window.clearTimeout(p.timer);
  if (p.held) p.swallow = true;
  const row = p.row;
  p.row = undefined;
  row?.cancel();
}

/** Whether this event has to stay out of the press that is going on. */
function shutOut(e: PointerEvent): boolean {
  const p = press;
  if (!p?.down || !p.target.isConnected) return false;
  // An Apple Pencil over the glass sends moves with no button down, under a number of its own or a trackpad's.
  if (e.type === "pointermove" && e.pointerType === "pen" && !e.buttons && (p.touch || p.type !== "pen")) return true;
  if (p.id === e.pointerId) return false;
  // A new first finger (or pen) means that the old one has gone, however it went.
  if (e.type === "pointerdown" && e.isPrimary && e.pointerType === p.type) return false;
  if (p.dragging || p.target.closest(HANDLE)) return true;
  // A palm beside a pen, and a second finger beside one that holds something.
  return p.touch && e.pointerType === "touch" && (p.type === "pen" || (p.held && (!!p.row || p.swallow)));
}

/** Whether the hold at `target` is ours: the nearest of the list above and `data-hold` decides. */
const holdable = (target: Element) => target.closest(`${NO_HOLD}, [data-hold]`)?.hasAttribute("data-hold") ?? true;

function hold(p: Press): void {
  p.held = true;
  // The menu opens under a pen, and a pen's moves go to what is under it. A finger's stay with what it touched.
  if (p.row && p.type === "pen") p.target.setPointerCapture(p.id);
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
  const onPointer = (type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel", run: (e: PointerEvent) => void) =>
    on(type, (e) => { if (shutOut(e)) e.stopImmediatePropagation(); else run(e); });

  onPointer("pointerdown", (e) => {
    window.clearTimeout(press?.timer);
    if (e.pointerType === "touch" && !e.isPrimary) return; // a second finger is a pinch
    if (press?.down) giveUp(press); // it went without a word
    const target = e.target;
    if (e.button !== 0 || !(target instanceof Element)) { press = null; return; }
    const p: Press = {
      id: e.pointerId, type: e.pointerType, touch: isTouch(e), target, x: e.clientX, y: e.clientY, screenX: e.screenX, screenY: e.screenY,
      down: true, held: false, moved: false, dragging: false, swallow: false,
    };
    press = p;
    if (p.touch && holdable(target)) p.timer = window.setTimeout(() => hold(p), HOLD_MS);
  });
  onPointer("pointermove", (e) => {
    const p = press;
    if (p?.id !== e.pointerId || !p.down) return;
    if (!p.touch) { if (!e.buttons) p.down = false; return; }
    // Both ways of counting: a page that slides under a finger at rest changes `clientX/Y` alone.
    if (!p.moved && Math.min(Math.hypot(e.clientX - p.x, e.clientY - p.y), Math.hypot(e.screenX - p.screenX, e.screenY - p.screenY)) < STRAY) return;
    if (!p.held) { window.clearTimeout(p.timer); return; }
    // The row went away from under the finger during the hold: it would lift one row and stand on another.
    if (!p.moved && p.row && hasShifted(p.row)) giveUp(p);
    p.moved = true;
    if (p.row) p.row.place = placeOf(p.row.el);
  });
  const letGo = (e: PointerEvent) => {
    const p = press;
    if (p?.id !== e.pointerId) return;
    p.down = false;
    window.clearTimeout(p.timer);
    if (p.moved && p.row && hasShifted(p.row)) giveUp(p);
  };
  onPointer("pointerup", letGo);
  onPointer("pointercancel", letGo);
  // A turned iPad, a window made smaller: what was measured is gone.
  on("resize", () => { if (press?.touch && press.down) giveUp(press); });
  // Listened for all the time: Safari asks only the listeners that were there when the finger came down.
  on("touchmove", (e) => {
    if (press?.held && (press.row || press.swallow) && e.cancelable) e.preventDefault();
  });
  // No click, and no focus for what is underneath.
  on("touchend", (e) => { if (press?.swallow && e.cancelable) e.preventDefault(); });
  on("click", (e) => {
    if (!press?.swallow || !e.detail) return; // a key's click has no detail
    e.preventDefault();
    e.stopImmediatePropagation();
  });
  // A menu asked for by key is no finger's.
  on("keydown", (e) => {
    if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && !press?.down) press = null;
  });
  // Android and Windows send one of their own for a finger. Ours takes its place, so there is one menu and one rule.
  on("contextmenu", (e) => {
    if (!press?.touch || fingerHolds.has(e) || !(press.down || press.held) || !holdable(press.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (press.held) return;
    window.clearTimeout(press.timer);
    hold(press);
  });
  // A finger drags by the hold above, never by the browser's own drag, which would take the press away.
  on("dragstart", (e) => { if (press?.down && press.row) e.preventDefault(); });
}
