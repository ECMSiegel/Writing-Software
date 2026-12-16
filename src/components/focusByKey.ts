// KB-1: focus the app moves in answer to a key. It asks the web view to draw the keyboard ring (`focusVisible`):
// macOS WebKit gives a plain script `focus()` no `:focus-visible` after a modifier chord or a pointer press, so the
// control would be focused with no ring. TypeScript's DOM types lack the option, hence the cast.
// An element that already has focus without its ring (React's commit puts focus back on a node it moved, with a plain
// `focus()`, before the app's own refocus runs) is blurred first: focusing the focused element does nothing, so the
// option would be ignored and the element not scrolled into view.
export function focusByKey(el: HTMLElement | null | undefined, options?: { preventScroll?: boolean }): void {
  if (!el) return;
  if (el.ownerDocument?.activeElement === el && !el.matches(":focus-visible")) el.blur();
  el.focus({ ...options, focusVisible: true } as FocusOptions);
}
