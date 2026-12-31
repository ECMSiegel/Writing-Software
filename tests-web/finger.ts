import type { Page } from "@playwright/test";

/**
 * One finger, for tests. In Chromium these are real touches (CDP), scrolling and the browser's own long press included.
 * `second` is another finger beside it; with `pen` the hand holds a pen, and a palm is a `finger` of its own. A pen can
 * `hover`: an Apple Pencil over the glass sends moves with no button down.
 *
 * Playwright's WebKit has no touches that move, so there a small stand-in does what Safari on an iPad is documented to
 * do: pointer events and touch events go to the element first touched (a pen's go to what is under it, until something
 * captures it); a move past 10 px that nobody prevents is taken for a scroll (`pointercancel`, then no more pointer
 * events); a finger lifted without a scroll clicks what is under it unless its `touchend` was prevented; there is never a
 * `contextmenu`. Whether Safari also clicks after a LONG touch is not known: `lateClick` says which. It is not Safari.
 *
 * Without `clicks` the browser makes no click of a tap whose `pointerdown` was prevented, in both.
 */
export async function finger(page: Page, { pen = false, lateClick = true, standIn = false, clicks = true } = {}) {
  const chromium = page.context().browser()!.browserType().name() === "chromium";
  if (chromium && !clicks) await page.evaluate(() => {
    let down: PointerEvent | undefined;
    window.addEventListener("pointerdown", (e) => { down = e; }, true);
    // The page's own clicks pass. Its handlers stand on what is inside the window, so this comes before them.
    window.addEventListener("click", (e) => { if (e.isTrusted && down?.defaultPrevented) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  });
  if (chromium && !standIn) {
    const cdp = await page.context().newCDPSession(page);
    if (pen) {
      const send = (type: "mousePressed" | "mouseMoved" | "mouseReleased", down = true) => (x: number, y: number) => cdp.send("Input.dispatchMouseEvent", {
        type, x, y, button: down ? "left" : "none", buttons: down && type !== "mouseReleased" ? 1 : 0, clickCount: down ? 1 : 0, pointerType: "pen",
      });
      return { ...hand(page, send("mousePressed"), send("mouseMoved"), send("mouseReleased")), hover: send("mouseMoved", false) as (x: number, y: number, id?: number) => Promise<unknown>, second: undefined as never };
    }
    const down = new Map<number, { x: number; y: number; id: number }>();
    const send = (type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel", touchPoints = [...down.values()]) =>
      cdp.send("Input.dispatchTouchEvent", { type: type as "touchEnd", touchPoints });
    // At a `touchEnd` the fingers named are the ones that lift.
    const lift = (id: number) => { const point = down.get(id)!; down.delete(id); return send("touchEnd", [point]); };
    const one = (id: number) => hand(page,
      (x, y) => (down.set(id, { x, y, id }), send("touchStart")),
      (x, y) => (down.set(id, { x, y, id }), send("touchMove")),
      () => lift(id),
      () => (down.clear(), send("touchCancel")));
    return { ...one(1), hover: undefined as never, second: one(2) };
  }
  const ios = (id: number) => (kind: "down" | "move" | "up" | "cancel" | "lost" | "unheard", screen: boolean) => (x: number, y: number) => page.evaluate(async ({ id, kind, screen, x, y, pen, lateClick, clicks }) => {
    type Finger = { prevented: boolean; el: Element; captured?: Element; x: number; y: number; screenX: number; screenY: number; at: number; own: boolean; scrolls: boolean; primary: boolean };
    const w = window as unknown as { fingers?: Map<number, Finger>; capture?: (id: number) => void };
    const fingers = (w.fingers ??= new Map());
    const pointer = (type: string) => {
      const f = fingers.get(id)!;
      if (screen) Object.assign(f, { screenX: x, screenY: y });
      const to = f.captured ?? (pen && document.elementFromPoint(x, y)) ?? f.el;
      return !(to || f.el).dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: type !== "pointercancel", composed: true, pointerId: id, pointerType: pen ? "pen" : "touch", isPrimary: f.primary,
        button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
        clientX: x, clientY: y, screenX: f.screenX, screenY: f.screenY,
      }));
    };
    const touch = (type: string) => {
      const f = fingers.get(id)!;
      const event = new Event(type, { bubbles: true, cancelable: !f.scrolls, composed: true });
      Object.defineProperty(event, "touches", { value: [...fingers.keys()].filter((other) => other !== id || !["touchend", "touchcancel"].includes(type)) });
      f.el.dispatchEvent(event);
      return event.defaultPrevented;
    };
    if (kind === "down") {
      const el = document.elementFromPoint(x, y);
      if (!el) throw new Error(`Nothing at ${x}, ${y}`);
      // The browser does not know these pointers, so it cannot capture them.
      const native = w.capture ??= Element.prototype.setPointerCapture;
      Element.prototype.setPointerCapture = function (which) { const f = fingers.get(which); if (f) f.captured = this; else native.call(this, which); };
      // `touch-action` counts as it stands when the finger comes down, for the element and all round it.
      let own = pen && !matchMedia("(any-pointer: coarse)").matches; // a drawing tablet scrolls nothing
      for (let e: Element | null = el; e; e = e.parentElement) own ||= getComputedStyle(e).touchAction === "none";
      // The first of its kind; a pen beside a resting finger may not count as the first of all, so here it does not.
      const primary = ![...fingers.keys()].some((other) => pen || other !== 90);
      fingers.set(id, { prevented: false, el, x, y, screenX: x, screenY: y, at: performance.now(), own, scrolls: false, primary });
      fingers.get(id)!.prevented = pointer("pointerdown");
      touch("touchstart");
      return;
    }
    const f = fingers.get(id)!;
    if (kind === "lost") { fingers.delete(id); return; }
    if (kind === "unheard") { touch("touchend"); fingers.delete(id); return; }
    const strayed = Math.hypot(x - f.x, y - f.y) > 10;
    if (kind === "move") {
      if (f.scrolls) return;
      pointer("pointermove");
      const handled = touch("touchmove") || f.own;
      if (!handled && strayed && screen) {
        f.scrolls = true;
        pointer("pointercancel");
      }
      return;
    }
    if (!f.scrolls) pointer(kind === "up" ? "pointerup" : "pointercancel");
    const handled = touch(kind === "up" ? "touchend" : "touchcancel");
    fingers.delete(id);
    if (kind === "cancel" || handled || f.scrolls || strayed || (!lateClick && performance.now() - f.at > 500) || (!clicks && f.prevented)) return;
    await new Promise((done) => setTimeout(done, 30)); // Safari's click is not of the same moment
    document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: x, clientY: y }));
  }, { id, kind, screen, x, y, pen, lateClick, clicks });
  const one = (id: number) => {
    const send = ios(id);
    return hand(page, send("down", true), send("move", true), send("up", false), send("cancel", false), send("move", false), send("lost", false), send("unheard", false));
  };
  const hover = (x: number, y: number, id = 1) => page.evaluate(({ x, y, id }) => {
    document.elementFromPoint(x, y)!.dispatchEvent(new PointerEvent("pointermove", {
      bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: "pen", isPrimary: true, button: -1, buttons: 0,
      clientX: x, clientY: y, screenX: x, screenY: y,
    }));
  }, { x, y, id });
  return { ...one(pen ? 90 : 77), hover, second: one(78) };
}

type Step = (x: number, y: number) => Promise<unknown>;
function hand(page: Page, down: Step, move: Step, up: Step, cancel: Step = up, creep: Step = move, lost: Step = up, unheard: Step = up) {
  let at = { x: 0, y: 0 };
  const go = (step: Step) => (x: number, y: number) => (at = { x, y }, step(x, y));
  const here = (step: Step) => () => step(at.x, at.y);
  return {
    down: go(down), up: here(up),
    /** The system takes the touch away. */
    cancel: here(cancel),
    /** The page slid under a finger at rest: only its place on the page is another. For the stand-in. */
    creep: go(creep),
    /** It leaves without a word to the page; or only its touch events say so. For the stand-in. */
    lost: here(lost), unheard: here(unheard),
    async slide(x: number, y: number, steps = 8) {
      const from = at;
      for (let i = 1; i <= steps; i++) await go(move)(from.x + ((x - from.x) * i) / steps, from.y + ((y - from.y) * i) / steps);
    },
    async tap(x: number, y: number) { await go(down)(x, y); await here(up)(); },
    /** Down, and still for longer than a hold takes. */
    async hold(x: number, y: number) { await go(down)(x, y); await page.waitForTimeout(700); },
  };
}
