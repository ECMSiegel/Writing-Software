// The line being read stays at the same height when panels, zoom or the window change the page: where it is drawn is
// noted while the writer reads and writes, and after a layout change the scroller is moved by what is still missing.
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { drawnSpan } from "../caretScroll";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import { paginationKey } from "./pageState";
import { drawnIn, inFirstLine, lineSpan, topLine } from "./restorePlace";

const INPUT = ["wheel", "pointerdown", "keydown", "touchstart"];
const FRAMES = 30;
/** The keys that move the view and leave the caret where it is. */
const VIEW_KEYS = ["PageUp", "PageDown", "Home", "End"];

/** An element's top and bottom in drawn pixels (WebKit reports a zoomed element's own space). */
const drawnBox = (el: Element) => {
  const r = el.getBoundingClientRect();
  return drawnSpan({ start: r.top, end: r.bottom }, totalZoom(el), reportsUnzoomedRects());
};

/** The top of the visible text: the scroller's top, or the bottom of the ruler strip pinned over it. */
function viewTop(scroller: HTMLElement, viewport: HTMLElement) {
  const top = scroller.getBoundingClientRect().top;
  const strip = viewport.querySelector(".ruler-strip");
  const r = strip ? drawnBox(strip) : null;
  return r && r.end > r.start ? Math.max(top, r.end) : top;
}

/**
 * Puts the line at `line.pos` back `line.y` drawn px below the scroller's top, writing only what is still missing, until
 * two frames in a row need nothing (at most 30 frames, while pages and the fit scale settle). Never an expected amount:
 * the engine may already have moved the view. The writer's own input, or an edit, ends it at once. Returns its stop.
 */
export function holdLine(
  editor: Editor,
  line: { pos: number; y: number } | null,
  scrollBy?: (dy: number) => void,
  done?: () => void,
): () => void {
  const scroller = drawnIn(editor) ? editor.view.dom.closest<HTMLElement>(".writer-scroll") : null;
  if (!line || !scroller) {
    done?.();
    return () => {};
  }
  const by = scrollBy ?? ((dy: number) => { scroller.scrollTop += dy; });
  const input = new AbortController();
  let frame = 0;
  let frames = 0;
  let still = -1; // the first step is taken at once, not in a frame of its own
  const stop = () => {
    if (input.signal.aborted) return;
    input.abort();
    cancelAnimationFrame(frame);
    editor.off("transaction", edited);
    done?.();
  };
  const edited = ({ transaction }: { transaction: Transaction }) => { if (transaction.docChanged) stop(); };
  // On the window: a divider's press is outside the scroller.
  for (const type of INPUT) window.addEventListener(type, stop, { capture: true, passive: true, signal: input.signal });
  editor.on("transaction", edited);
  const step = () => {
    const span = !editor.isDestroyed && drawnIn(editor) ? lineSpan(editor, Math.min(line.pos, editor.state.doc.content.size)) : null;
    if (!span) return stop();
    const dy = (span.start + span.end) / 2 - scroller.getBoundingClientRect().top - line.y;
    if (Math.abs(dy) >= 1) {
      by(dy);
      still = 0;
    } else still++;
    if (++frames < FRAMES && still < 2) frame = requestAnimationFrame(step);
    else stop();
  };
  step();
  return stop;
}

type Anchor = {
  pos: number;
  /** The middle of the line in the window: it stays there also when the scroller's own top moves (Focus mode). */
  y: number;
  /** Where the line is drawn now: `y`, unless the view could not give it that (something covers the place). */
  at: number;
  half: number;
  onScreen: boolean;
  from: number;
  to: number;
};

const middle = (editor: Editor, pos: number) => {
  const line = lineSpan(editor, pos);
  return line && (line.start + line.end) / 2;
};

/** The line being read: the caret's while it is on screen, else the one at the top of the view. None at the very top
 *  unless the caret stands below the first line there (the top stays the top), nor when this editor is not on screen.
 *  `before` is the line noted last. */
function readAnchor(editor: Editor, scroller: HTMLElement, viewport: HTMLElement, before: Anchor | null): Anchor | null {
  if (!scroller.clientHeight) return null;
  const box = scroller.getBoundingClientRect();
  const top = viewTop(scroller, viewport);
  const text = drawnBox(editor.view.dom);
  const { from, to, head } = editor.state.selection;
  const seen = (line: { start: number; end: number } | null) => !!line && (line.start + line.end) / 2 > top && (line.start + line.end) / 2 < box.bottom;
  let pos = head;
  let line = lineSpan(editor, pos);
  // The first section's first line: the caret in another section's stands below it.
  const inTop = () => scroller.querySelector(".ProseMirror") === editor.view.dom && inFirstLine(editor, line);
  if (scroller.scrollTop < 1 && (!seen(line) || inTop())) return null;
  if (!seen(line)) {
    // A line noted before and still where it was is still the one being read. Taking the top line again after a
    // re-wrap would start it elsewhere, and each such step would walk further from the place.
    const at = before ? middle(editor, before.pos) : null;
    if (before && at != null && Math.abs(at - before.at) < 1) return before;
    if (text.end <= top || text.start >= box.bottom) return null;
    pos = topLine(editor, scroller, (top - box.top) / box.height);
    line = lineSpan(editor, pos);
    // Off screen itself only under something taller than the view (a picture), which this editor then spans.
    if (!seen(line) && (text.start > top || text.end < box.bottom)) return null;
  }
  if (!line) return null;
  const y = (line.start + line.end) / 2;
  return { pos, y, at: y, half: (line.end - line.start) / 2, onScreen: seen(line), from, to };
}

/**
 * Keeps the line being read at the same height in the window when the pane's size, the text's width, the zoom or any of
 * `deps` changes. `scrollBy` is the pane's own way of scrolling, where it has one.
 */
export function useLineHold({ editor, viewport, scrollBy, deps }: {
  editor: Editor | null;
  viewport: RefObject<HTMLElement | null>;
  scrollBy?: (dy: number) => void;
  deps: unknown[];
}): void {
  const scrollByRef = useRef(scrollBy);
  scrollByRef.current = scrollBy;
  const changed = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const view = viewport.current;
    const scroller = view?.closest<HTMLElement>(".writer-scroll");
    if (!editor || editor.isDestroyed || !view || !scroller || !drawnIn(editor)) return;
    const surface = editor.view.dom;
    let anchor: Anchor | null = null;
    let seen = "";
    let own: number | null = null; // the scroll position this hook last wrote
    let holding = false;
    let settling = false; // a layout change was held and nothing was done since: its page breaks may still be coming
    let stop = () => {};
    let frame = 0;
    let gone = false;
    let jumped = false; // the view just went to the caret: until the next frame a layout change only has to leave it in view
    // What a layout change moves. Not the text's height: typing changes that.
    const size = () => `${scroller.clientWidth} ${scroller.clientHeight} ${surface.offsetWidth} ${totalZoom(surface)}`;
    const usable = () => !gone && !editor.isDestroyed && drawnIn(editor);
    // The writer (or the app) moved the caret since the line was noted: that line is no longer the one being read.
    const caretMoved = () => !!anchor && (anchor.from !== editor.state.selection.from || anchor.to !== editor.state.selection.to);
    const movedOn = () => !anchor || caretMoved();
    const record = () => {
      if (!usable()) return;
      jumped = false;
      seen = size();
      anchor = readAnchor(editor, scroller, view, caretMoved() ? null : anchor);
    };
    const by = (dy: number) => {
      if (scrollByRef.current) scrollByRef.current(dy);
      else scroller.scrollTop += dy;
      own = scroller.scrollTop;
    };
    const hold = () => {
      if (!anchor) return record();
      stop();
      if (jumped) anchor = { ...anchor, y: middle(editor, anchor.pos) ?? anchor.y };
      jumped = false;
      seen = size();
      settling = true;
      const box = scroller.getBoundingClientRect();
      // A smaller view must not leave the line below its foot, nor something new at its head cover it. Where it has
      // to move for that, it stays: it does not jump back once the cause is gone.
      if (anchor.onScreen) anchor = { ...anchor, y: Math.max(viewTop(scroller, view) + anchor.half, Math.min(anchor.y, box.bottom - anchor.half)) };
      holding = true;
      stop = holdLine(editor, { pos: anchor.pos, y: anchor.y - box.top }, by, () => {
        holding = false;
        const at = anchor && usable() ? middle(editor, anchor.pos) : null;
        if (anchor && at != null) anchor = { ...anchor, at };
      });
    };
    const check = (force: boolean) => {
      if (!usable()) return;
      if (movedOn()) {
        stop();
        record();
      } else if (force || size() !== seen) hold();
    };
    // A scroll or a selection, once a frame. A size that changed means the layout moved the view, not the writer.
    const read = () => {
      frame = 0;
      if (!usable()) return;
      if (movedOn()) stop();
      else if (size() !== seen) return hold();
      if (!holding) record();
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(read); };
    const onScroll = () => {
      if (own !== null && Math.abs(scroller.scrollTop - own) < 1) return;
      own = null;
      schedule();
    };
    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      if (anchor) {
        const map = (pos: number) => transaction.mapping.map(pos);
        anchor = { ...anchor, pos: map(anchor.pos), from: map(anchor.from), to: map(anchor.to) };
      }
      // The view went (or is about to go) to a caret that is not on the line being held: Find again, an edit far away,
      // the same passage once more. From here on that is the place, though the selection may not have changed.
      if ((transaction.scrolledIntoView || (transaction.selectionSet && !transaction.docChanged)) && anchor?.pos !== editor.state.selection.head) anchor = null;
      if (!transaction.docChanged) {
        // Page view works its breaks out frames after the change, and they move the line again.
        if (settling && transaction.getMeta(paginationKey) && !movedOn()) return hold();
        // The app went elsewhere: a hold still running must not take the view back.
        if (movedOn()) stop();
        // Noted at once: the Find bar opens after the jump, and must not leave the match below the view's foot.
        if (transaction.scrolledIntoView && !anchor) {
          record();
          jumped = true;
        }
        return schedule();
      }
      // Typed: the view as it is now is the truth, unless its size changed a moment ago and no observer has seen it.
      settling = false;
      stop();
      queueMicrotask(() => { cancelAnimationFrame(frame); read(); });
    };
    const onInput = (event: Event) => {
      // The writer moves the view, not the caret: what the layout has moved so far is put back first, then the line is let
      // go. Only here: a wheel over a panel, or Home on a ruler's marker, moves nothing in this view.
      const at = event.target as Node;
      if (event.type === "wheel" ? scroller.contains(at) : VIEW_KEYS.includes((event as KeyboardEvent).key) && (surface.contains(at) || at === document.body)) {
        if (anchor) check(false);
        stop();
        anchor = null;
        schedule();
      }
      settling = false;
    };
    record();
    const input = new AbortController();
    for (const type of INPUT) window.addEventListener(type, onInput, { capture: true, passive: true, signal: input.signal });
    scroller.addEventListener("scroll", onScroll, { passive: true });
    editor.on("transaction", onTransaction);
    const observer = new ResizeObserver(() => check(false));
    observer.observe(scroller);
    observer.observe(surface);
    changed.current = () => check(true);
    return () => {
      gone = true;
      stop();
      input.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", onScroll);
      editor.off("transaction", onTransaction);
      changed.current = () => {};
    };
  }, [editor, viewport]);
  // Before the paint of the commit that made the change.
  useLayoutEffect(() => changed.current(), deps);
}
