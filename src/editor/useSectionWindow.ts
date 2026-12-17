import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Entry } from "../model";
import type { PageLayout, paperGeometry } from "./formatting";
import { liveSections } from "./sectionWindow";
import { anchorCorrection, pickAnchor, type ScrollAnchor } from "./scrollAnchor";

/** Sections beyond those in view that may mount in one frame while the live set fills (SC-8 step 7): one, so each
 *  frame holds one short mount instead of a block of three (SC-8 trace). Sections in view never wait for it. */
const FILL_PER_FRAME = 1;
/** The fill waits this long after the writer's last key. */
const TYPING_PAUSE_MS = 400;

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
  const heights = useRef(new Map<string, number>());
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
  const heightOf = (e: Entry) => heights.current.get(keyOf(e)) ?? estimate(e);

  const slots = useRef(new Map<string, HTMLDivElement>());
  const editors = useRef(new Map<string, Editor>());
  const anchor = useRef<ScrollAnchor | null>(null);
  const ownScrollTop = useRef<number | null>(null);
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
          heights.current.set(keyRef.current(entry), slot.getBoundingClientRect().height);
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

  // Puts the anchor back once the bodies it depends on have drawn (called from the ResizeObserver only).
  const correct = useCallback(() => {
    const el = scroller.current;
    const a = anchor.current;
    if (!el || !a) return;
    const slot = slots.current.get(a.id);
    if (!slot) return;
    const newTop = slot.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    const delta = anchorCorrection(a, newTop, el.scrollTop);
    if (Math.abs(delta) <= 0.5) return;
    el.scrollTop += delta;
    ownScrollTop.current = el.scrollTop;
    const log = trialLog();
    if (log) log.scrollWrites += 1;
  }, [scroller]);

  // Made in an effect (and so made again after StrictMode's replay), observing every slot already attached.
  const observer = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver((items) => {
      for (const item of items) {
        const slot = item.target as HTMLElement;
        const id = slot.dataset.entry;
        const entry = id ? latest.current.entries.find((e) => e.id === id) : undefined;
        if (entry && liveRef.current.includes(entry.id) && !slot.querySelector(".section-placeholder")) {
          heights.current.set(keyRef.current(entry), slot.getBoundingClientRect().height);
        }
      }
      correct();
      schedule();
    });
    observer.current = ro;
    for (const el of slots.current.values()) ro.observe(el);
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
      if (!own) anchor.current = pickAnchor(slotTops(), el.scrollTop);
      schedule();
    };
    const onKey = () => { lastKey.current = performance.now(); };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("keydown", onKey, true);
    anchor.current = pickAnchor(slotTops(), el.scrollTop);
    schedule();
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("keydown", onKey, true);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.clearTimeout(timer.current);
    };
  }, [scroller, slotTops, schedule]);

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
          observer.current?.observe(el);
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

  return { live: new Set(live), heightOf, slotRef, noteEditor };
}
