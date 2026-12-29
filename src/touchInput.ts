// Which pointer is in use, finger or mouse, and hover that does not stay lit.
//
// Safari and Chrome leave :hover on whatever a finger tapped last. CSS has no way to take a hover rule back, so
// while a finger is what is in use the rules are taken out: ":hover" in every stylesheet becomes a selector that
// matches nothing and weighs the same. A mouse or trackpad puts them back. A computer with no touch screen never
// sends a finger, so nothing here ever runs on it.

/** A finger, or a pencil touching the glass. A pencil held over the glass hovers, as a mouse does. */
export const isFinger = (e: { pointerType: string; buttons: number }): boolean =>
  e.pointerType === "touch" || (e.pointerType === "pen" && e.buttons > 0);

let finger = false;
/** True while the pointer last used was a finger (or a pencil). */
export const byTouch = (): boolean => finger;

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
  const track = (event: PointerEvent) => {
    const now = isFinger(event);
    // Again on each press: a part of the app loaded since the last one has brought rules of its own.
    if (now === finger && !(now && event.type === "pointerdown")) return;
    finger = now;
    if (now) hoverOff();
    else hoverOn();
  };
  for (const type of ["pointerover", "pointerdown", "pointermove"] as const)
    window.addEventListener(type, track, { capture: true, passive: true });
  // A stylesheet that arrives while a finger is in use.
  document.addEventListener("load", (event) => {
    if (finger && event.target instanceof HTMLLinkElement) hoverOff();
  }, true);
}
