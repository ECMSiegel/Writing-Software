import type { Page } from "@playwright/test";

/**
 * One finger, for tests. In Chromium these are real touches (CDP), scrolling and the browser's own long press included.
 *
 * Playwright's WebKit has no touches that move, so there a small stand-in does what Safari on an iPad is documented to
 * do: pointer events and touch events go to the element first touched; a move past 10 px that nobody prevents is taken
 * for a scroll (`pointercancel`, then no more pointer events); a finger lifted without a scroll clicks what is under it,
 * however long it rested, unless its `touchend` was prevented; there is never a `contextmenu`. It is not Safari.
 */
export async function finger(page: Page) {
  let at = { x: 0, y: 0 };
  if (page.context().browser()!.browserType().name() === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd") =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: at.x, y: at.y }] });
    return hand(page, (x, y) => (at = { x, y }, send("touchStart")), (x, y) => (at = { x, y }, send("touchMove")), () => send("touchEnd"), () => at);
  }
  const ios = (kind: "down" | "move" | "up", x: number, y: number) => page.evaluate(({ kind, x, y }) => {
    const w = window as unknown as { finger?: { el: Element; x: number; y: number; own: boolean; scrolls: boolean } };
    const pointer = (type: string) => w.finger!.el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: type !== "pointercancel", composed: true, pointerId: 77, pointerType: "touch", isPrimary: true,
      button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1, clientX: x, clientY: y,
    }));
    const touch = (type: string) => {
      const event = new Event(type, { bubbles: true, cancelable: !w.finger!.scrolls, composed: true });
      w.finger!.el.dispatchEvent(event);
      return event.defaultPrevented;
    };
    if (kind === "down") {
      const el = document.elementFromPoint(x, y);
      if (!el) throw new Error(`Nothing at ${x}, ${y}`);
      // No element captures a pointer the browser does not know.
      el.closest("body")!.querySelectorAll("*").forEach((e) => { e.setPointerCapture = () => {}; });
      // `touch-action` counts as it stands when the finger comes down, for the element and all round it.
      let own = false;
      for (let e: Element | null = el; e; e = e.parentElement) own ||= getComputedStyle(e).touchAction === "none";
      w.finger = { el, x, y, own, scrolls: false };
      pointer("pointerdown");
      touch("touchstart");
    } else if (kind === "move") {
      if (w.finger!.scrolls) return;
      pointer("pointermove");
      const handled = touch("touchmove") || w.finger!.own;
      if (!handled && Math.hypot(x - w.finger!.x, y - w.finger!.y) > 10) {
        w.finger!.scrolls = true;
        pointer("pointercancel");
      }
    } else {
      if (!w.finger!.scrolls) pointer("pointerup");
      if (touch("touchend") || w.finger!.scrolls) return;
      const under = document.elementFromPoint(x, y);
      const strayed = Math.hypot(x - w.finger!.x, y - w.finger!.y) > 10;
      if (under && !strayed) under.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: x, clientY: y }));
    }
  }, { kind, x, y });
  return hand(page, (x, y) => (at = { x, y }, ios("down", x, y)), (x, y) => (at = { x, y }, ios("move", x, y)), () => ios("up", at.x, at.y), () => at);
}

type Step = (x: number, y: number) => Promise<unknown>;
function hand(page: Page, down: Step, move: Step, up: () => Promise<unknown>, at: () => { x: number; y: number }) {
  const slide = async (x: number, y: number, steps = 8) => {
    const from = at();
    for (let i = 1; i <= steps; i++) await move(from.x + ((x - from.x) * i) / steps, from.y + ((y - from.y) * i) / steps);
  };
  return {
    down, slide, up,
    async tap(x: number, y: number) { await down(x, y); await up(); },
    /** Down, and still for longer than a hold takes. */
    async hold(x: number, y: number) { await down(x, y); await page.waitForTimeout(700); },
  };
}
