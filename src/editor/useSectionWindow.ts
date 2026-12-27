import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/react";
import type { Entry } from "../model";
import type { PageLayout, paperGeometry } from "./formatting";
import { liveSections } from "./sectionWindow";
import { anchorCorrection, pickAnchor, type ScrollAnchor } from "./scrollAnchor";
import { pinView, wheelStream } from "../components/sectionView";
import { drawnSpan } from "../caretScroll";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import { drawnIn, lineSpan } from "./restorePlace";

/** Sections beyond those in view that may mount in one frame while the live set fills (SC-8 step 7): one, so each
 *  frame holds one short mount instead of a block of three (SC-8 trace). Sections in view never wait for it. */
const FILL_PER_FRAME = 1;
/** The fill waits this long after the writer's last key. */
const TYPING_PAUSE_MS = 400;
/** SC-23b: a reveal made while the view is still moving (a key's scroll animation, trackpad momentum) undoes the
 *  scrolls that keep coming until none has come for this long, and never longer than HOLD_MAX_MS after the reveal. */
const HOLD_QUIET_MS = 200;
const HOLD_MAX_MS = 3000;
/** The scroller's event after a jump to a section, or a view put back (a section moved in the sidebar). */
const JUMP = "section-jump";

/**
 * The editor whose line `useLineHold` holds. Off the mode (`live` absent) it is the pane's `editor`. In it: the caret's
 * while its line is in view, else the highest one whose text reaches into the view (none such: the window's own anchor
 * holds the view). Picked again on a scroll, a caret move and a jump, but not while a layout change is being put back:
 * that has moved the view for a moment, and another editor would end the hold.
 */
export function useHeldEditor(editor: Editor | null, live: Editor[] | undefined, viewport: RefObject<HTMLElement | null>): Editor | null {
  const [held, setHeld] = useState<Editor | null>(null);
  const latest = useRef({ editor, live });
  latest.current = { editor, live };
  const size = useRef("");
  const waiting = useRef(0);
  const pick = useCallback(function again(asked?: boolean) {
    const { editor, live } = latest.current;
    const scroller = viewport.current?.closest<HTMLElement>(".writer-scroll");
    if (!live || !scroller) return;
    const usable = (e: Editor | null): e is Editor => !!e && !e.isDestroyed && drawnIn(e);
    const shown = live.filter(usable);
    const now = shown[0] ? `${scroller.clientWidth} ${scroller.clientHeight} ${shown[0].view.dom.offsetWidth} ${totalZoom(shown[0].view.dom)}` : "";
    const resized = now !== size.current;
    size.current = now;
    // The view may be displaced until a hold has put it back, before the next paint: look again after that. Two frames: one
    // asked for between frames (a divider let go) runs before that paint. Until then every look keeps the editor, not only
    // the one that saw the new size: the live set can change twice in the same moment.
    if (resized && !asked) {
      cancelAnimationFrame(waiting.current);
      waiting.current = requestAnimationFrame(() => {
        waiting.current = requestAnimationFrame(() => {
          waiting.current = 0;
          again();
        });
      });
    }
    const keep = !asked && waiting.current !== 0;
    const box = scroller.getBoundingClientRect();
    const strip = viewport.current!.querySelector(".ruler-strip")?.getBoundingClientRect();
    const top = strip?.height ? Math.max(box.top, strip.bottom) : box.top;
    const line = usable(editor) ? lineSpan(editor, editor.state.selection.head) : null;
    const mid = line ? (line.start + line.end) / 2 : -Infinity;
    let next = mid > top && mid < box.bottom ? editor : null;
    let highest = Infinity;
    if (!next) for (const e of shown) {
      const r = e.view.dom.getBoundingClientRect();
      const text = drawnSpan({ start: r.top, end: r.bottom }, totalZoom(e.view.dom), reportsUnzoomedRects());
      // More than a few pixels below the top: a sliver of a last line has no line to hold.
      if (text.end > top + 8 && text.start < box.bottom && text.start < highest) [next, highest] = [e, text.start];
    }
    setHeld((was) => (keep && usable(was) ? was : next ?? editor));
  }, [viewport]);
  useLayoutEffect(() => pick(true), [editor, pick]);
  useLayoutEffect(() => pick(), [live, pick]);
  const on = !!live;
  useEffect(() => {
    const scroller = viewport.current?.closest<HTMLElement>(".writer-scroll");
    if (!on || !scroller) return;
    let frame = 0;
    const scrolled = () => { frame ||= requestAnimationFrame(() => { frame = 0; pick(); }); };
    // In this task: a hold still running must end before its next frame takes the view back. Let go first, or a jump to the
    // section already held would change nothing here and leave its hold running. The new pick is drawn at once too: left to
    // the next draw, WebKit lost the place after a jump to the last section.
    const jumped = () => queueMicrotask(() => {
      flushSync(() => setHeld(null));
      flushSync(() => pick(true));
    });
    scroller.addEventListener("scroll", scrolled, { passive: true });
    scroller.addEventListener(JUMP, jumped);
    return () => {
      scroller.removeEventListener("scroll", scrolled);
      scroller.removeEventListener(JUMP, jumped);
      cancelAnimationFrame(frame);
    };
  }, [on, viewport, pick]);
  // A click puts the caret in view with no scroll, after its section became the current one. Listened for only while
  // another section's line is held, so a letter typed costs nothing.
  useEffect(() => {
    if (!on || !editor || editor === held) return;
    const moved = () => pick();
    editor.on("selectionUpdate", moved);
    return () => { editor.off("selectionUpdate", moved); };
  }, [on, editor, held, pick]);
  // No current editor, for a frame while sections are merged: the toolbar is away too, and nothing is held.
  return live ? editor && held : editor;
}

type WindowInput = {
  entries: Entry[];
  caretId: string;
  keep: ReadonlySet<string>;
  onLive: (ids: string[]) => void;
  scroller: RefObject<HTMLDivElement | null>;
  layout: PageLayout;
  geometry: ReturnType<typeof paperGeometry>;
  fitScale: number;
  /** The paper's style: its document size (pt), line spacing and paragraph spacing feed the line estimate. */
  paperStyle: CSSProperties;
};

type TrialLog = {
  commits: { at: number; live: string[] }[];
  ready: Record<string, number>;
  mounts: { id: string; requested: number; ready?: number }[];
  scrollWrites: number;
  force: string[] | null;
};
/** VITE_SC_TRIAL=1 builds only (SC-8 and SC-20): the live set's commits, mount times and a forced window. */
function trialLog(): TrialLog | null {
  if (import.meta.env.VITE_SC_TRIAL !== "1") return null;
  const w = window as unknown as { __scWindow?: TrialLog };
  return (w.__scWindow ??= { commits: [], ready: {}, mounts: [], scrollWrites: 0, force: null });
}

// SC-10c: the measured heights outlive a window, so the one that replaces it after a reload (App's remountEditors) starts
// from them. Keyed by the section's content revision and the layout: a text that changed is estimated again.
const measured = new Map<string, number>();

/**
 * SC-8: which sections have a live editor in "Scroll through sections": every section on screen and the protected ones
 * (the caret's, `keep`, a composition, a drag), then nearby ones up to `LIVE_CAP` (owner, 2026-12-16); the rest show a place-holder at the section's
 * last measured height (or an estimate). Heights are measured after layout (a ResizeObserver); the live set is picked
 * on scroll (passive, once a frame). The block at the top of the view is kept in place by one correction once the
 * bodies have drawn (the ResizeObserver frame), never in the commit that changes the live set, and a scroll event
 * that the correction itself caused keeps the anchor (SC-21b). Opening mounts the sections in view and the caret's
 * first; the rest follow a few a frame, never while the writer types or composes.
 */
export function useSectionWindow(input: WindowInput) {
  const { entries, layout, geometry, fitScale, scroller } = input;
  const latest = useRef(input);
  latest.current = input;
  const ids = entries.map((e) => e.id);
  const idsKey = ids.join(",");
  const zoom = (layout.zoom / 100) * (layout.mode === "pages" ? fitScale : 1);
  const keyOf = (e: Entry) => `${e.id}|${e.contentRevision ?? 0}|${layout.mode}|${layout.zoom}|${fitScale}`;
  const keyRef = useRef(keyOf);
  keyRef.current = keyOf;
  // A section never measured: one sheet in Page view, its lines in continuous view (SC-2's estimates), at the zoom.
  // Continuous: its lines at the document's size and spacing (no minimum height in the mode, SC-8b), the space after
  // each paragraph when the paragraph look adds one, plus the paper's 32 px foot.
  const look = input.paperStyle as Record<string, string | number | undefined>;
  const sizePx = ((parseFloat(String(look["--document-size"])) || 14) * 4) / 3;
  const linePx = sizePx * (Number(look["--document-line"]) || 1.5);
  const afterParagraph = look["--paragraph-margin"] ? sizePx : 0;
  const estimate = (e: Entry) => {
    if (layout.mode === "pages") return geometry.height * zoom;
    const perLine = Math.max(20, Math.floor(geometry.contentWidth / 8));
    const paragraphs = (e.text ?? "").split("\n");
    const lines = Math.max(1, paragraphs.reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0));
    return (lines * linePx + paragraphs.length * afterParagraph + 32) * zoom;
  };
  const heightOf = (e: Entry) => measured.get(keyOf(e)) ?? estimate(e);

  const slots = useRef(new Map<string, HTMLDivElement>());
  const editors = useRef(new Map<string, Editor>());
  const anchor = useRef<ScrollAnchor | null>(null);
  const ownScrollTop = useRef<number | null>(null);
  // The scroll position at which the anchor's offset was last true. What the view has scrolled since is the reader's,
  // so a correction puts back only what changed above the anchor and keeps that (SC-23b).
  const anchorTop = useRef(0);
  // The furthest the scroll range has reached since the last scroll event: only a range that got shorter cuts the scroll.
  const furthest = useRef(0);
  const seeRange = (el: HTMLElement) => { furthest.current = Math.max(furthest.current, el.scrollHeight - el.clientHeight); };
  // The anchor's section while it was named by the line being put back, not picked by the boxes (`aim`).
  const named = useRef<string | undefined>(undefined);
  // Each slot's height when the anchor was last put back or picked. A difference is a resize that the ResizeObserver
  // has not reported yet (a body drawn between frames); nothing else that moves the anchor shows here.
  const sizes = useRef(new Map<string, number>());
  // SC-23b: when the view last moved by a scroll that was not the window's own, and the hold of the last reveal
  // (when it began and when it last undid a scroll; null once the writer acts or the view is quiet).
  const lastMoved = useRef(-Infinity);
  const hold = useRef<{ from: number; last: number } | null>(null);
  // No key yet: -Infinity, since performance.now() counts from the page's load and 0 would read as "just typed".
  const lastKey = useRef(-Infinity);
  const frame = useRef(0);
  const timer = useRef(0);

  // First commit: the sections in view (by estimate, from the top) and the caret's; the rest fill in afterwards.
  const [live, setLive] = useState<string[]>(() => {
    const viewHeight = window.innerHeight;
    let top = 0;
    const out: string[] = [];
    for (const e of entries) {
      const h = heightOf(e);
      if ((top < viewHeight && top + h > 0) || e.id === input.caretId || input.keep.has(e.id)) out.push(e.id);
      top += h + 32;
    }
    return out; // never cut: a section on screen is always live (owner, 2026-12-16)
  });
  const liveRef = useRef(live);
  liveRef.current = live;
  // Where the view stands just before the commit that changes the live set (see the layout effect on `live`).
  const drawnLive = useRef(live);
  const beforeCommit = useRef<number | null>(null);
  if (drawnLive.current !== live) beforeCommit.current = scroller.current?.scrollTop ?? null;

  const slotTops = useCallback(() => {
    const el = scroller.current!;
    const base = el.getBoundingClientRect().top - el.scrollTop;
    const out: { id: string; top: number; bottom: number }[] = [];
    for (const id of latest.current.entries.map((e) => e.id)) {
      const slot = slots.current.get(id);
      if (!slot) continue;
      const r = slot.getBoundingClientRect();
      out.push({ id, top: r.top - base, bottom: r.bottom - base });
    }
    return out;
  }, [scroller]);

  const recompute = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const { caretId, keep } = latest.current;
    const protect = new Set(keep);
    for (const [id, editor] of editors.current) {
      if (!editor.isDestroyed && (editor.view.composing || editor.view.dragging)) protect.add(id);
    }
    const rects = slotTops();
    const viewTop = el.scrollTop;
    const viewBottom = viewTop + el.clientHeight;
    const forced = trialLog()?.force;
    const target = forced
      ? rects.map((r) => r.id).filter((id) => forced.includes(id) || protect.has(id) || id === caretId)
      : liveSections({
          ids: rects.map((r) => r.id), tops: rects.map((r) => r.top), heights: rects.map((r) => r.bottom - r.top),
          viewTop, viewHeight: el.clientHeight, caretId: caretId || null, keep: protect,
        });
    const now = liveRef.current;
    const rectOf = new Map(rects.map((r) => [r.id, r]));
    const urgent = (id: string) => {
      const r = rectOf.get(id);
      return id === caretId || protect.has(id) || (!!r && r.bottom > viewTop && r.top < viewBottom);
    };
    const distance = (id: string) => {
      const r = rectOf.get(id)!;
      return r.bottom <= viewTop ? viewTop - r.bottom : r.top >= viewBottom ? r.top - viewBottom : 0;
    };
    const add = target.filter((id) => !now.includes(id));
    const typing = performance.now() - lastKey.current < TYPING_PAUSE_MS || [...editors.current.values()].some((e) => !e.isDestroyed && e.view.composing);
    const waiting = add.filter((id) => !urgent(id)).sort((a, b) => distance(a) - distance(b));
    const allowed = new Set([...add.filter(urgent), ...(typing ? [] : waiting.slice(0, FILL_PER_FRAME))]);
    const next = target.filter((id) => now.includes(id) || allowed.has(id));
    const log = trialLog();
    if (log) for (const id of allowed) log.mounts.push({ id, requested: performance.now() });
    if (next.length !== now.length || next.some((id, i) => id !== now[i])) {
      // A section leaving keeps its height as drawn now (an edit that did not resize it changed its cache key).
      for (const id of now) {
        const slot = slots.current.get(id);
        const entry = latest.current.entries.find((e) => e.id === id);
        if (!next.includes(id) && slot && entry && !slot.querySelector(".section-placeholder"))
          measured.set(keyRef.current(entry), slot.getBoundingClientRect().height);
      }
      liveRef.current = next;
      setLive(next);
    }
    const pending = add.length - allowed.size;
    if (pending > 0) {
      if (typing) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(schedule, TYPING_PAUSE_MS);
      } else schedule();
    }
  }, [scroller, slotTops]);

  const schedule = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      recompute();
    });
  }, [recompute]);

  // Puts the anchor back once the bodies it depends on have drawn (the ResizeObserver), in the commit that adds, removes
  // or moves a section, and while a reveal is held: the change above it since it was picked, never the reader's own
  // scrolling.
  const correct = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    seeRange(el);
    sizes.current = new Map(slotTops().map((r) => [r.id, r.bottom - r.top]));
    const a = anchor.current;
    if (!a) return;
    const slot = slots.current.get(a.id);
    if (!slot) return;
    const newTop = slot.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    // Past the end of the range (what is below shrank), the browser's clamp is not the reader's scrolling.
    const delta = anchorCorrection(a, newTop, Math.min(anchorTop.current, el.scrollHeight - el.clientHeight));
    // In a commit that changes the live set too, its guard below must not take this move for the browser's clamp.
    if (beforeCommit.current !== null) beforeCommit.current += newTop - a.offset - anchorTop.current;
    anchorTop.current = newTop - a.offset;
    if (Math.abs(delta) <= 0.5) return;
    el.scrollTop += delta;
    ownScrollTop.current = el.scrollTop;
    const log = trialLog();
    if (log) log.scrollWrites += 1;
  }, [scroller, slotTops]);

  /** The anchor for the view as it is now: the section the boxes show at its top. While the section `of`, or one above it
   *  in the view, waits for its body or its page count, it is `of` itself: its text may run over the slots below, and one
   *  of those as the anchor would take that text's own growth for growth above. */
  const aim = useCallback((of?: string) => {
    const el = scroller.current!;
    const rects = slotTops();
    const own = rects.findIndex((r) => r.id === of);
    const waits = rects.slice(0, own + 1).some((r) => (r.id === of || r.bottom > el.scrollTop) &&
      slots.current.get(r.id)!.matches(".measured-block, :has(> .section-placeholder)"));
    sizes.current = new Map(rects.map((r) => [r.id, r.bottom - r.top]));
    named.current = waits ? of : undefined;
    anchor.current = waits ? { id: rects[own].id, offset: rects[own].top - el.scrollTop } : pickAnchor(rects, el.scrollTop);
    anchorTop.current = el.scrollTop;
    seeRange(el);
  }, [scroller, slotTops]);
  /** A body was counted, or the writer acts in the section `at`: a named anchor is chosen again, once what grew above it is put back. */
  const settle = useCallback((at = named.current) => {
    if (!named.current || !scroller.current) return;
    correct();
    aim(at);
  }, [scroller, correct, aim]);

  /**
   * SC-23's one scroll: the section's top to the view's top, clamped to the scroll range. The anchor becomes that
   * section where it landed, so the correction above holds it there while the sections around it mount, until the
   * reader scrolls (a scroll event the reader makes picks a new anchor). If the view was still moving when it came,
   * the scrolls that keep coming are undone until the writer acts (SC-23b).
   */
  const scrollToTop = useCallback((id: string, pin = true) => {
    const el = scroller.current;
    const slot = slots.current.get(id);
    if (!el || !slot) return;
    if (pin) pinView(el, id); // SC-11b: the revealed section is the viewed one until the reader scrolls (not an arrow's, SC-12)
    const before = el.scrollTop;
    // The first section's top is the manuscript's: the very top, with the space above the paper.
    el.scrollTop = id === latest.current.entries[0]?.id ? 0 : slot.getBoundingClientRect().top - el.getBoundingClientRect().top + before;
    anchor.current = { id, offset: slot.getBoundingClientRect().top - el.getBoundingClientRect().top };
    named.current = undefined;
    anchorTop.current = el.scrollTop;
    seeRange(el);
    const now = performance.now();
    hold.current = now - lastMoved.current < HOLD_QUIET_MS ? { from: now, last: now } : null;
    if (el.scrollTop !== before) {
      ownScrollTop.current = el.scrollTop;
      const log = trialLog();
      if (log) log.scrollWrites += 1;
    }
    // A live set picked while the view was still elsewhere, not yet drawn and without this section, is replaced at once:
    // drawn after the jump, it would take away the section jumped to, and the caret with it.
    if (!liveRef.current.includes(id)) recompute();
    el.dispatchEvent(new Event(JUMP));
    schedule();
  }, [scroller, schedule, recompute]);

  /** SC-12: the window's own scroll by `delta` (an arrow key's caret brought into view). The anchor is picked again where
   *  the view lands, so neither the correction nor a hold puts it back. `of`: the section whose line is being put back. */
  const scrollBy = useCallback((delta: number, of?: string) => {
    const el = scroller.current;
    if (!el) return;
    const before = el.scrollTop;
    el.scrollTop = before + delta;
    if (el.scrollTop === before) return;
    ownScrollTop.current = el.scrollTop;
    aim(of);
    const log = trialLog();
    if (log) log.scrollWrites += 1;
    schedule();
  }, [scroller, aim, schedule]);

  /** SC-12: makes `id` live at once (an arrow crossing into a place-holder). Its body, its editor and their
   *  registration are made before this returns, so the key after the arrow meets them. Called from a key's handler,
   *  never while React renders. */
  const mountNow = useCallback((id: string) => {
    if (liveRef.current.includes(id) || !slots.current.has(id)) return;
    const next = latest.current.entries.map((e) => e.id).filter((x) => x === id || liveRef.current.includes(x));
    liveRef.current = next;
    flushSync(() => setLive(next));
  }, []);

  // SC-10: the shell itself can remount. Capture the same anchor used by the window's
  // own corrections, and adopt it in the new window before further corrections run.
  const captureAnchor = useCallback(() => {
    const el = scroller.current;
    return el ? pickAnchor(slotTops(), el.scrollTop) : null;
  }, [scroller, slotTops]);
  // SC-10b: the sections drawn in the view and their tops against the view's top, so a remount can keep them live
  // through its first commit; `text` marks one whose text reaches into the view.
  const inView = useCallback((): (ScrollAnchor & { text: boolean })[] => {
    const el = scroller.current;
    if (!el) return [];
    const top = el.scrollTop;
    const viewTop = el.getBoundingClientRect().top;
    const reaches = (id: string) => [...(slots.current.get(id)?.querySelector(".ProseMirror")?.children ?? [])]
      .some((b) => { const r = b.getBoundingClientRect(); return r.height > 0 && r.bottom > viewTop + 1; });
    return slotTops().filter((r) => r.bottom > top && r.top < top + el.clientHeight)
      .map((r) => ({ id: r.id, offset: r.top - top, text: reaches(r.id) }));
  }, [scroller, slotTops]);
  const restoreAnchor = useCallback((a: ScrollAnchor) => {
    const el = scroller.current;
    const slot = slots.current.get(a.id);
    if (!el || !slot) return;
    const delta = slot.getBoundingClientRect().top - el.getBoundingClientRect().top - a.offset;
    el.scrollTop += delta;
    anchor.current = a;
    named.current = undefined;
    anchorTop.current = el.scrollTop;
    seeRange(el);
    ownScrollTop.current = el.scrollTop;
    hold.current = null;
    el.dispatchEvent(new Event(JUMP));
    schedule();
  }, [scroller, schedule]);

  // Made in an effect (and so made again after StrictMode's replay), observing every slot already attached.
  const observer = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver((items) => {
      for (const item of items) {
        const slot = item.target as HTMLElement;
        const id = slot.dataset.entry;
        const entry = id ? latest.current.entries.find((e) => e.id === id) : undefined;
        if (entry && liveRef.current.includes(entry.id) && !slot.querySelector(".section-placeholder")) {
          measured.set(keyRef.current(entry), slot.getBoundingClientRect().height);
        }
      }
      correct();
      schedule();
    });
    observer.current = ro;
    // Border box: a slot's padding or border is part of the layout above the anchor too.
    for (const el of slots.current.values()) ro.observe(el, { box: "border-box" });
    // The scroller too: a smaller window shows fewer sections, and the set falls back to the cap at once (SC-8b).
    if (scroller.current) ro.observe(scroller.current);
    return () => {
      ro.disconnect();
      if (observer.current === ro) observer.current = null;
    };
  }, [correct, schedule, scroller]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => {
      const own = ownScrollTop.current !== null && Math.abs(el.scrollTop - ownScrollTop.current) < 1;
      ownScrollTop.current = null;
      const end = el.scrollHeight - el.clientHeight;
      const shorter = end < furthest.current;
      furthest.current = end;
      if (!own && shorter && anchorTop.current > end + 1 && el.scrollTop >= end - 1) {
        // The range got shorter past the view and the browser cut the scroll there: not the reader's scrolling.
        correct();
      } else if (!own) {
        const now = performance.now();
        const h = hold.current;
        if (h && now - h.last < HOLD_QUIET_MS && now - h.from < HOLD_MAX_MS) {
          // Still the scroll that was moving when a section was revealed: the section goes back where it landed.
          // The view is still moving, so a reveal made now is held too (the newest click wins).
          h.last = now;
          lastMoved.current = now;
          anchorTop.current = el.scrollTop;
          correct();
        } else {
          hold.current = null;
          lastMoved.current = now;
          // A slot's resize above the anchor that the ResizeObserver has not put back yet (a body drawn between
          // frames) is put back first, so the new anchor does not take it in as if the reader had scrolled it.
          // Nothing else is: any other change was drawn when it came, and putting it back now would move the view.
          const rects = slotTops();
          const at = anchor.current ? rects.findIndex((r) => r.id === anchor.current!.id) : -1;
          let grew = 0;
          for (const r of rects.slice(0, Math.max(0, at))) {
            const was = sizes.current.get(r.id);
            if (was !== undefined) grew += r.bottom - r.top - was;
          }
          if (Math.abs(grew) > 0.5) {
            el.scrollTop += grew;
            ownScrollTop.current = el.scrollTop;
            const log = trialLog();
            if (log) log.scrollWrites += 1;
          }
          aim();
        }
      }
      schedule();
    };
    // The writer's own input ends a hold at once: a key, a press (a scrollbar drag included), a touch, or a wheel that
    // starts a new stream, after a gap or stronger than the event before (momentum only decays).
    const release = (e: Event) => {
      hold.current = null;
      settle((e.target as Element).closest<HTMLElement>(".section-slot")?.dataset.entry);
    };
    const onKey = (e: Event) => { lastKey.current = performance.now(); release(e); };
    const continues = wheelStream();
    const onWheel = (e: WheelEvent) => { if (!continues(e)) hold.current = null; };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("keydown", onKey, true);
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("pointerdown", release, true);
    el.addEventListener("touchstart", release, { passive: true, capture: true });
    anchor.current = pickAnchor(slotTops(), el.scrollTop);
    anchorTop.current = el.scrollTop;
    seeRange(el);
    schedule();
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("keydown", onKey, true);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", release, true);
      el.removeEventListener("touchstart", release, true);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.clearTimeout(timer.current);
    };
  }, [scroller, slotTops, schedule, correct, aim, settle]);

  // Bodies mounting together are empty for a moment inside their commit. Where something measures the page then, the
  // browser clamps the scroll position to the shorter range (WebKit, near the manuscript's end), and the clamp's scroll
  // event would be taken as the reader's: the view goes back before it is drawn.
  useLayoutEffect(() => {
    drawnLive.current = live;
    const el = scroller.current;
    const was = beforeCommit.current;
    beforeCommit.current = null;
    if (!el || was === null || el.scrollTop >= was - 1) return;
    el.scrollTop = was;
    ownScrollTop.current = el.scrollTop;
  }, [live, scroller]);

  // A section added, removed or moved changes the layout above the anchor without a slot resizing: it is put back in
  // the commit that makes it, before it is drawn. When the anchor's own section went, the one now at the top is the anchor.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && anchor.current && !slots.current.has(anchor.current.id)) {
      anchor.current = pickAnchor(slotTops(), el.scrollTop);
      anchorTop.current = el.scrollTop;
    }
    correct();
  }, [idsKey, scroller, slotTops, correct]);

  // A change of the sections, the caret, the protected ids or the zoom: pick the live set again.
  useEffect(() => { schedule(); }, [idsKey, input.caretId, input.keep, zoom, layout.mode, schedule]);

  useEffect(() => {
    latest.current.onLive(live);
    const log = trialLog();
    if (log) log.commits.push({ at: performance.now(), live });
  }, [live]);

  // One ref callback per section for its life, so a render does not detach and re-observe every slot.
  const slotRefs = useRef(new Map<string, (el: HTMLDivElement | null) => void>());
  const slotRef = (id: string) => {
    let ref = slotRefs.current.get(id);
    if (!ref) {
      ref = (el) => {
        const old = slots.current.get(id);
        if (old && old !== el) observer.current?.unobserve(old);
        if (el) {
          slots.current.set(id, el);
          observer.current?.observe(el, { box: "border-box" });
        } else slots.current.delete(id);
      };
      slotRefs.current.set(id, ref);
    }
    return ref;
  };
  const noteEditor = useCallback((id: string, editor: Editor | null) => {
    if (editor) editors.current.set(id, editor);
    else editors.current.delete(id);
    const log = trialLog();
    if (log && editor) {
      log.ready[id] ??= performance.now();
      const mount = [...log.mounts].reverse().find((m) => m.id === id && m.ready === undefined);
      if (mount) mount.ready = performance.now();
    }
  }, []);

  return { live: new Set(live), heightOf, slotRef, noteEditor, scrollToTop, scrollBy, mountNow, captureAnchor, restoreAnchor, inView, settle };
}
