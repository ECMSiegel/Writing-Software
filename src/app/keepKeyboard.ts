import { lastInput } from "../inputMode";

const CONTROLS = "button, input:not([type='file']), select, textarea, a[href], [tabindex='0']";
/** Where the keyboard is never put unasked: a red button, and the X that closes the dialog. */
const AVOID = ".text-danger, .destructive, .trash-delete, .dialog-close, :disabled";

/**
 * A control of a dialog that is switched off or taken away while it has the keyboard (Reset, Undo, Delete, Remove)
 * would drop it to the page behind, where the next Tab walks. The nearest control that was around it takes it instead,
 * the one before first, or else the dialog itself (a menu that shut has no such neighbour). `resting`: a busy dialog
 * gives the keyboard back by itself.
 */
export function keepKeyboard(box: HTMLElement, resting: () => boolean): () => void {
  let held: HTMLElement | null = null;
  let around: HTMLElement[] = [];
  const hold = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement) || target === box || !box.contains(target)) return;
    held = target;
    around = [...box.querySelectorAll<HTMLElement>(CONTROLS)];
  };
  const usable = (el: HTMLElement | undefined): el is HTMLElement => !!el?.isConnected && !el.matches(AVOID) && el.getClientRects().length > 0;
  let waiting: number | undefined;
  const check = () => {
    waiting = undefined;
    const lost = held;
    if (!lost || resting() || (lost.isConnected && !lost.matches(":disabled"))) return;
    if (document.activeElement !== lost && document.activeElement !== document.body) return;
    held = null;
    const at = around.indexOf(lost);
    let next: HTMLElement | undefined;
    for (let step = 1; at >= 0 && !next && step < around.length; step++) next = [around[at - step], around[at + step]].find(usable);
    (next ?? box).focus({ focusVisible: lastInput() === "key" } as FocusOptions);
  };
  // In the next frame: a part that moves the keyboard itself, at once or in that frame, has done so by then.
  const changed = new MutationObserver(() => { waiting ??= requestAnimationFrame(check); });
  const onFocus = (event: FocusEvent) => hold(event.target);
  hold(document.activeElement);
  box.addEventListener("focusin", onFocus);
  changed.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
  return () => {
    if (waiting) cancelAnimationFrame(waiting);
    changed.disconnect();
    box.removeEventListener("focusin", onFocus);
  };
}
