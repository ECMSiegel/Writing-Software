// The on-screen keyboard. An iPad lays it over the page and makes only the visual viewport smaller, so the app's own
// height is made smaller here: `--keyboard` is what the keyboard covers (src/styles.css, `--app-height`). Nothing is
// saved, no window "resize" is sent, and the page's width and zoom are never touched.
import type { Editor } from "@tiptap/core";
import { caretIntoView } from "./caretScroll";

/** Less than this is not a keyboard: Safari's own bars, or the strip of keys that goes with a hardware keyboard. */
const LEAST = 120;
/** A hold of the line being read (editor/useLineHold.ts) is over after this many frames, and does not undo a scroll. */
const FRAMES = 5;
/** What is looked at together with a box that is being typed in. */
const AROUND = ".comment-card, .footnote-row, .doc-image";

/** How much of the page the keyboard covers, in the page's own px: pinching the page larger is no keyboard. */
export function covered(page: number, view: { height: number; scale: number }): number {
  const under = Math.round(page - view.height * view.scale);
  return under > LEAST ? under : 0;
}

/** What the keyboard covers now. */
export let keyboard = 0;
let follows = false;
const heard = new Set<() => void>();

/** Runs when the keyboard has come, gone or changed, and when what is typed in has been brought above it. A pinch is none. */
export function onKeyboard(run: () => void): () => void {
  heard.add(run);
  return () => { heard.delete(run); };
}

/** The page's size, the keyboard's part too. By touch it is the root's: a pinch makes WebKit's own `innerHeight` smaller. */
export function pageSize(): { width: number; height: number } {
  const root = document.documentElement;
  return follows ? { width: root.clientWidth, height: root.clientHeight } : { width: window.innerWidth, height: window.innerHeight };
}

/** Scrolls what is being typed in out from under the keyboard, where that is still needed. */
function reveal() {
  const at = document.activeElement as (HTMLElement & { editor?: Editor }) | null;
  if (at?.editor) caretIntoView(at.editor.view);
  else if (at?.matches("input, textarea")) (at.closest(AROUND) ?? at).scrollIntoView({ block: "nearest" });
}

export function followKeyboard(): void {
  const view = window.visualViewport;
  if (!view || !navigator.maxTouchPoints) return;
  follows = true;
  const root = document.documentElement;
  const tell = () => heard.forEach((run) => run());
  let frame = 0;
  const later = (frames: number) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (frames) return later(frames - 1);
      reveal();
      tell();
    });
  };
  const follow = () => {
    const next = covered(root.clientHeight, view);
    // Safari has pushed the whole page up to show the line behind the keyboard, and the toolbar with it. The page makes
    // the room itself. Not while it is enlarged: then the writer has moved it.
    if ((next || keyboard) && view.scale < 1.001 && (view.offsetTop > 0 || window.scrollY > 0)) window.scrollTo(0, 0);
    // A pinch gives the same number again, give or take the rounding.
    if (next === keyboard || (next && Math.abs(next - keyboard) < 3)) return;
    keyboard = next;
    if (next) root.style.setProperty("--keyboard", `${next}px`);
    else root.style.removeProperty("--keyboard");
    tell();
    if (next) later(FRAMES);
  };
  view.addEventListener("resize", follow);
  view.addEventListener("scroll", follow);
  // From the text into a box, with the keyboard already there.
  document.addEventListener("focusin", (event) => {
    if (keyboard && (event.target as Element).matches("input, textarea")) later(FRAMES);
  });
}
