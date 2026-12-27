import type { KeyboardEvent as ReactKeyboardEvent } from "react";

/** The keys that scroll, and which way: -1 up, 1 down, 0 sideways, which no menu or panel does. */
const SCROLLS: Record<string, number | undefined> = {
  ArrowUp: -1, PageUp: -1, Home: -1, ArrowDown: 1, PageDown: 1, End: 1, ArrowLeft: 0, ArrowRight: 0,
};

/** The rule: what a key pressed there would do to the text behind. Null: it is left alone altogether, being typed in
 *  a field, dealt with already, or a slider's own. */
function readKey(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "defaultPrevented">, target: HTMLElement) {
  if (event.defaultPrevented) return null; // dealt with further in: a panel unfolded inside More
  if (target.isContentEditable || target.matches('textarea, select, input:not([type="checkbox"], [type="range"], [type="color"], [type="file"])')) return null;
  const { key } = event;
  // Enter and Space press the control that has the focus; on a menu, panel or list itself they would only reach the text.
  const presses = (key === "Enter" && target.matches("button, a, input, summary")) || (key === " " && target.matches('button, summary, input:not([type="range"])'));
  // On a Mac Ctrl+H, Ctrl+D and Ctrl+O are Backspace, Delete and a new line; every other Ctrl key is left alone.
  const writes = key === "Backspace" || key === "Delete" || (event.ctrlKey && "hdo".includes(key));
  const way = key === " " && !presses ? (event.shiftKey ? -1 : 1) : SCROLLS[key];
  if (way !== undefined && key !== " " && target.matches('input[type="range"]')) return null;
  const passes = event.metaKey || event.ctrlKey || presses || key === "Tab" || key === "Escape";
  return { writes, way, passes };
}

/** For an open menu or panel, on a key it has no use for. WebKit sends a key nobody stops on to the text behind,
 *  where it would change the selected words. Keys typed in a field, and Cmd shortcuts, are left alone. */
export function keepKeyFromText(event: ReactKeyboardEvent<HTMLElement>): void {
  const target = event.target as HTMLElement;
  const read = readKey(event, target);
  if (!read) return;
  const { writes, way, passes } = read;
  // WebKit would move the caret with a scroll key, even one held with Cmd: it is always stopped, and scrolled with here.
  if (writes || way !== undefined || !passes) event.preventDefault();
  if (way && !event.metaKey && !event.altKey && (event.key === " " || !event.shiftKey)) scrollByKey(event.key, target, way, ".popover");
}

/** Scrolls the nearest box around the focus that can still go that way: a list, its panel, or what is around the panel
 *  (`within`: never beyond the outermost box of that kind). */
function scrollByKey(key: string, target: HTMLElement, way: number, within = "*"): void {
  const across = key === "ArrowLeft" || key === "ArrowRight";
  for (let box: HTMLElement | null = target; box?.closest(within); box = box.parentElement) {
    if (!["auto", "scroll"].includes(getComputedStyle(box)[across ? "overflowX" : "overflowY"])) continue;
    const { scrollTop: top, scrollLeft: left, clientHeight: height } = box;
    // The browsers' own steps on a Mac: 40 px for an arrow, all but 40 px (or an eighth) for a page.
    const page = Math.round(Math.max(height * 0.875, height - 40));
    const step = way * (key.startsWith("Arrow") ? 40 : key === "Home" || key === "End" ? box.scrollHeight : page);
    box[across ? "scrollLeft" : "scrollTop"] += step;
    if (box.scrollTop !== top || box.scrollLeft !== left) return;
  }
}

/** The same rule for the whole page, started once: a key pressed on a button, or on anything else that takes no
 *  writing, never reaches the writing behind. It listens on the window, after every control has had the key, and
 *  acts only while the page's selection is in writing, so elsewhere every key does what it always did. */
export function guardPageKeys(): void {
  // A key of an input method in a text box is the box's alone: no dialog, search or list may act on the Enter that
  // accepts a suggestion or the Escape that drops one. WebKit sends the last such key with keyCode 229 only.
  // A shortcut held with Cmd or Ctrl is the app's all the same.
  window.addEventListener("keydown", (event) => {
    if ((event.isComposing || event.keyCode === 229) && !event.metaKey && !event.ctrlKey && (event.target as Element).matches?.("input, textarea")) event.stopImmediatePropagation();
  }, true);
  window.addEventListener("keydown", (event) => {
    const target = event.target;
    // The page itself is no control: there, typing goes on into the writing (useSectionScroll.ts counts on it).
    if (event.isComposing || !(target instanceof HTMLElement) || target === document.body) return;
    const read = readKey(event, target);
    const selection = document.getSelection();
    const at = selection?.anchorNode;
    // A caret alone is left as it was: after a click on a row or a button, WebKit lets the writer simply type on.
    if (!read || !selection || selection.isCollapsed || !(at instanceof HTMLElement ? at : at?.parentElement)?.isContentEditable) return;
    const { key } = event;
    const arrow = key.startsWith("Arrow");
    // A scroll key is stopped only where it would take the selected words away: an arrow, or any with Shift. Plain
    // Home, End and Page keys leave them alone, and scroll as they always did.
    const moves = !read.passes && (arrow || (event.shiftKey && read.way !== undefined));
    const types = !read.passes && (key.length === 1 || key === "Enter");
    if (!(read.writes || types || moves)) return;
    event.preventDefault();
    // What the key would have scrolled, had it been let through.
    const way = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : read.way;
    if (way && (arrow || key === " ") && !event.altKey && (key === " " || !event.shiftKey)) scrollByKey(key, target, way);
  });
}
