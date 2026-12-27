/** What a page of the browser version that goes away would lose without a word: work, and words not saved by any queue. */
import { atWork } from "../app/atWork";
import { hasTypedComment } from "../comments/commentViewStore";

/** The boxes whose words only their own button saves. Not those of the two large dialogs: Settings saves as you type. */
const BOXES =
  '[aria-modal="true"]:not(.dialog-grand, .dialog-preview) :is(input, textarea), input[aria-label="Image alternative text"]';
/** What a box held when the keyboard first came to it. React keeps no other trace of that. */
const heldAtFirst = new WeakMap<Element, string>();
// The Mac app loads this file too, and asks nothing of it.
if (import.meta.env.VITE_FOLIO_HOME === "web")
  document.addEventListener("focusin", ({ target }) => {
    const box = target as HTMLInputElement;
    if (typeof box.value === "string" && !heldAtFirst.has(box)) heldAtFirst.set(box, box.value);
  }, true);

export const typedInBox = (): boolean =>
  typeof document !== "undefined" && Array.from(document.querySelectorAll<HTMLInputElement>(BOXES))
    .some((box) => heldAtFirst.has(box) && box.value !== heldAtFirst.get(box));

let removed = false;
/** The writer has confirmed that everything goes: the reload after it asks nothing more. */
export const everythingRemoved = (): void => void (removed = true);

/** Whether closing the page asks first, also while it is held: a hold says nothing of what the writer agreed to lose. */
export const asksToStay = (): boolean => !removed && (atWork() || typedInBox() || hasTypedComment());
