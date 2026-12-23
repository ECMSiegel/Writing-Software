import type { KeyboardEvent } from "react";

/** The keys that scroll, and which way: -1 up, 1 down, 0 sideways, which no menu or panel does. */
const SCROLLS: Record<string, number | undefined> = {
  ArrowUp: -1, PageUp: -1, Home: -1, ArrowDown: 1, PageDown: 1, End: 1, ArrowLeft: 0, ArrowRight: 0,
};

/** For an open menu or panel, on a key it has no use for. WebKit sends a key nobody stops on to the text behind,
 *  where it would change the selected words. Keys typed in a field, and Cmd shortcuts, are left alone. */
export function keepKeyFromText(event: KeyboardEvent<HTMLElement>): void {
  if (event.defaultPrevented) return; // dealt with further in: a panel unfolded inside More
  const target = event.target as HTMLElement;
  if (target.isContentEditable || target.matches('textarea, select, input:not([type="checkbox"])')) return;
  const { key } = event;
  // Enter and Space press the control that has the focus; on a menu, panel or list itself they would only reach the text.
  const presses = (key === "Enter" || key === " ") && target.matches("button, a, input");
  // On a Mac Ctrl+H, Ctrl+D and Ctrl+O are Backspace, Delete and a new line; every other Ctrl key is left alone.
  const writes = key === "Backspace" || key === "Delete" || (event.ctrlKey && "hdo".includes(key));
  // WebKit would move the caret with a scroll key, even one held with Cmd: it is always stopped, and scrolled with here.
  const way = key === " " && !presses ? (event.shiftKey ? -1 : 1) : SCROLLS[key];
  const passes = event.metaKey || event.ctrlKey || presses || key === "Tab" || key === "Escape";
  if (writes || way !== undefined || !passes) event.preventDefault();
  if (way && !event.metaKey && !event.altKey && (key === " " || !event.shiftKey)) scrollByKey(key, target, way);
}

/** Scrolls the nearest box around the focus that can still go that way: a list, its panel, or More around the panel. */
function scrollByKey(key: string, target: HTMLElement, way: number): void {
  for (let box: HTMLElement | null = target; box?.closest(".popover"); box = box.parentElement) {
    if (!["auto", "scroll"].includes(getComputedStyle(box).overflowY)) continue;
    const { scrollTop: before, clientHeight: height } = box;
    // The browsers' own steps on a Mac: 40 px for an arrow, all but 40 px (or an eighth) for a page.
    const page = Math.round(Math.max(height * 0.875, height - 40));
    box.scrollTop += way * (key.startsWith("Arrow") ? 40 : key === "Home" || key === "End" ? box.scrollHeight : page);
    if (box.scrollTop !== before) return;
  }
}
