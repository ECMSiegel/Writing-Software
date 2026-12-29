// Hover that does not stay lit after a finger. (Whether the latest press was a finger: byTouch, components/touchHold.ts.)
//
// Safari and Chrome leave :hover on whatever a finger tapped last. CSS has no way to take a hover rule back, so
// while a finger is what is in use the rules are taken out: ":hover" in every stylesheet becomes a selector that
// matches nothing and weighs the same. A mouse or trackpad puts them back. A computer with no touch screen never
// sends a finger, so nothing here ever runs on it.
//
// A pencil held over the glass (newer iPads) hovers as a mouse does, and lights what a mouse would. What it lit
// stays for its tap, so that the tap lands on what is seen, and goes out when the pencil is taken away. A pencil
// that does not hover is a finger.

/** A finger, or a pencil touching the glass. A pencil held over the glass hovers, as a mouse does. */
export const isFinger = (e: { pointerType: string; buttons: number }): boolean =>
  e.pointerType === "touch" || (e.pointerType === "pen" && e.buttons > 0);

let finger = false;
let hand = false;

/** A finger or a pencil, on the glass or over it. Neither comes near a place or leaves it the way a mouse does,
 *  so nothing opens or shuts for that. */
export const isHand = (e: { pointerType: string }): boolean => e.pointerType === "touch" || e.pointerType === "pen";

/** The same of the pointer that last pressed or moved, for where the event at hand does not say. */
export const byHand = () => hand;

const NEVER = ":not(*, :hover)";
const muted = new Map<CSSStyleRule, string>();

function mute(rules: CSSRuleList): void {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule && rule.selectorText.includes(":hover") && !muted.has(rule)) {
      muted.set(rule, rule.selectorText);
      rule.selectorText = rule.selectorText.split(":hover").join(NEVER);
    }
    if ("cssRules" in rule) mute((rule as CSSGroupingRule).cssRules);
  }
}

function hoverOff(): void {
  for (const sheet of Array.from(document.styleSheets)) {
    // A sheet that may not be read (an extension's, from another address) is left alone.
    try { mute(sheet.cssRules); } catch { /* not ours */ }
  }
}

function hoverOn(): void {
  for (const [rule, selector] of muted) rule.selectorText = selector;
  muted.clear();
}

export function installTouchInput(): void {
  // A pencil that hovers is "over" the glass, or "down" on it from there. One that never has stays "away".
  let pencil: "away" | "over" | "down" = "away";
  const set = (off: boolean, press = false) => {
    // Again on each press: a part of the app loaded since the last one has brought rules of its own.
    if (off === finger && !(off && press)) return;
    finger = off;
    if (off) hoverOff();
    else hoverOn();
  };
  const track = (event: PointerEvent) => {
    const { pointerType, type } = event;
    const off = isFinger(event);
    hand = isHand(event);
    if (pointerType !== "pen") pencil = "away";
    else if (!off) {
      if (type !== "pointermove") return;
      pencil = "over";
    } else if (pencil !== "away") {
      pencil = "down";
      return;
    }
    set(off, type === "pointerdown");
  };
  // Not `pointerover`: a browser sends a mouse's when the page shifts under a pencil.
  for (const type of ["pointerdown", "pointermove"] as const)
    window.addEventListener(type, track, { capture: true, passive: true });
  // Out of the pencil's reach. (Right after a tap, before it has hovered again, this is the tap ending.)
  window.addEventListener("pointerout", (event) => {
    if (pencil !== "over" || event.pointerType !== "pen" || event.relatedTarget) return;
    pencil = "away";
    set(true);
  }, { capture: true, passive: true });
  // A stylesheet that arrives while a finger is in use.
  document.addEventListener("load", (event) => {
    if (finger && event.target instanceof HTMLLinkElement) hoverOff();
  }, true);
}
