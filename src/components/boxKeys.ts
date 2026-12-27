import type { KeyboardEvent } from "react";

/** An input method's own key. While a word is being composed, Enter accepts the suggestion and Escape drops it, so a box
 *  must not act on them. WebKit sends the key that ends a composition with `isComposing` false and keyCode 229. */
export const composingKey = (event: KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229;

/** The keys of a rename box: Enter keeps the name, Escape drops it and goes no further. A composing key does neither,
 *  and goes no further either: the panel around must not close on the Escape that drops a suggestion. */
export const renameKeys = (keep: () => void, drop: () => void) => (event: KeyboardEvent) => {
  if (composingKey(event)) return event.stopPropagation();
  if (event.key !== "Enter" && event.key !== "Escape") return;
  event.preventDefault();
  if (event.key === "Enter") return keep();
  event.stopPropagation();
  drop();
};
