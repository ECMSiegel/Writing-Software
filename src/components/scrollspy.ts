// Scrollspy line navigation for the sidebar's Manuscript rows.
// Reference: https://kit.cuedesign.space/components/scrollspy-line-navigation
// Source repo: https://github.com/aloksivastava1025-prog/cue-foundations (README: MIT)
// owner: free to use (owner statement 2026-10-28: both are free to use). Adapted for Writing Software:
// the one-third-viewport rule and the "last section at the bottom" rule are kept; the scripted
// scroll, the fixed page-level placement, the tooltip and the viewport hiding are dropped (the
// lines live inside the sidebar rows). No new packages.
//
// Wave 5 A3: lines on every Manuscript, Fragments and Research row, magnified by pointer
// proximity (useSpyDock, the formatting bar's dock curve) and filled by scroll progress.
// Which element scrolls the editor (measured 2026-11-01, Chromium 1280x800, step 2 of A3,
// node_modules/.cache/personal-word-beta/ui5-a3/scroller-probe.log): `.writer-scroll` in
// continuous view, in page view and in each split pane; `.editor-viewport.is-paged` never
// scrolls (its scrollHeight equals its clientHeight). A single pane also sits inside
// `.split-pane[data-side="left"]`, so the focused pane's scroller is
// `.split-pane[data-side=<focused>] .writer-scroll`.
import { useEffect, useRef, type RefObject } from "react";
import { DOCK_PEAK, dockScale } from "./dock";
import { prefersReducedMotion } from "../motion";

/** Pointer distance (px) at which a line stops growing: about two and a half rows. */
export const SPY_RADIUS = 84;

/** 0..1 magnification of a line `dyPx` from the pointer: 1 at 0, 0 at or beyond `radius`,
 *  the dock's cosine falloff rescaled from 1..DOCK_PEAK. */
export function spyMagnify(dyPx: number, radius = SPY_RADIUS): number {
  return (dockScale(dyPx, radius) - 1) / (DOCK_PEAK - 1);
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** How far a scroll view is scrolled, 0..1; 1 when nothing scrolls. */
export function scrollProgress(scrollTop: number, clientHeight: number, scrollHeight: number): number {
  const max = scrollHeight - clientHeight;
  return max <= 0 ? 1 : clamp01(scrollTop / max);
}

/** How far the one-third line of the viewport is through a section (0..1). `top` is the
 *  section's top from the top of the view; `atBottom` (scrolled to the end, last section) is 1. */
export function sectionProgress(top: number, height: number, viewportHeight: number, atBottom: boolean): number {
  if (atBottom) return 1;
  const into = viewportHeight / 3 - top;
  if (height <= 0) return into > 0 ? 1 : 0;
  return clamp01(into / height);
}

/**
 * Index of the active section. `tops` are the sections' top edges measured from the top of
 * the scroll view (negative = scrolled past). Active = the last section whose top is at or
 * above one third of the viewport; the last section when scrolled to the bottom; 0 if none.
 */
export function activeIndex(tops: number[], viewportHeight: number, atBottom: boolean): number {
  if (tops.length === 0) return 0;
  if (atBottom) return tops.length - 1;
  const line = viewportHeight / 3;
  let found = 0;
  for (let i = 0; i < tops.length; i++) if (tops[i] <= line) found = i;
  return found;
}

/** The sidebar lines that draw the write progress (SpyRail: the active line of a list group). */
const FILLED_LINES = '.sidebar .spy-rail > button.spy-line[data-state="active"][data-progress]';

/** Draws `progress` on the filled lines directly (SpyRail's `--spy-progress`, to three decimals), skipping a line
 *  that already shows it. */
function paintProgress(progress: number): void {
  const value = progress.toFixed(3);
  for (const line of document.querySelectorAll<HTMLElement>(FILLED_LINES)) {
    if (line.style.getPropertyValue("--spy-progress") !== value) line.style.setProperty("--spy-progress", value);
  }
}

/** How far the focused pane's editor is scrolled (scrollProgress). One passive
 *  capture scroll listener, throttled to a frame; content growth (typing, switching entry or
 *  pane) is caught by a ResizeObserver on the scroller's content and a re-measure per render.
 *  SC-8c: scrolling never sets React state (that redrew the whole app every 0.001). Each measure
 *  writes `--spy-progress` straight onto the filled line, as SpyRail would; the value read at
 *  render is the latest one, so a line React draws anew starts right, and a MutationObserver on
 *  the sidebar re-measures when the sidebar alone draws a rail again (a group shown). `progressOf` (SC-11) gives the
 *  progress for a scroller that has its own rule (the scrolling view's section); null falls back to scrollProgress. */
export function useWriteProgress(
  enabled: boolean,
  getScroller: () => HTMLElement | null,
  progressOf?: (scroller: HTMLElement) => number | null,
): number {
  const progress = useRef(0);
  const latest = useRef(getScroller);
  latest.current = getScroller;
  const rule = useRef(progressOf);
  rule.current = progressOf;
  const remeasure = useRef<() => void>(() => {});
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let observed: Element | null = null;
    let sidebar: Element | null = null;
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => schedule()) : null;
    const mo = typeof MutationObserver === "function" ? new MutationObserver(() => schedule()) : null;
    const measure = () => {
      frame = 0;
      const bar = document.querySelector(".sidebar");
      if (mo && bar && bar !== sidebar) {
        mo.disconnect();
        mo.observe(bar, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state", "data-progress"] });
        sidebar = bar;
      }
      const el = latest.current();
      if (!el) return;
      const content = el.firstElementChild;
      if (ro && content !== observed) {
        if (observed) ro.unobserve(observed);
        if (content) ro.observe(content);
        observed = content;
      }
      progress.current = rule.current?.(el) ?? scrollProgress(el.scrollTop, el.clientHeight, el.scrollHeight);
      paintProgress(progress.current);
    };
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    remeasure.current = schedule;
    measure();
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    return () => {
      remeasure.current = () => {};
      document.removeEventListener("scroll", schedule, { capture: true });
      if (frame) cancelAnimationFrame(frame);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [enabled]);
  // A render may switch the entry or the focused pane: measure again on the next frame.
  useEffect(() => remeasure.current());
  return enabled ? progress.current : 0;
}

const LINES = ".spy-rail > button.spy-line";

/** Pointer distance (px) at which a rail line stops growing: three lines (the rail's pitch is 12 px). */
export const RAIL_RADIUS = 36;

/** A text's first words: whitespace collapsed, at most `max` characters, "..." when cut. */
export function previewText(text: string | undefined, max = 120): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max) + "\u2026" : flat;
}

/** Keyboard focus: the focused line peaks, its neighbours step down by distance in the rail. */
function keyboardMagnify(rowDistance: number): number {
  const d = Math.abs(rowDistance);
  return d === 0 ? 1 : d === 1 ? 0.5 : d === 2 ? 0.2 : 0;
}

/** The rail line a focused element stands for: the line itself, or the row button with its id. */
function lineFor(container: HTMLElement, target: HTMLElement | null): HTMLElement | null {
  if (!target) return null;
  if (target.matches(LINES)) return target;
  const id = target.matches(".entry-main[data-row-id]") ? target.getAttribute("data-row-id") : null;
  if (!id) return null;
  const group = target.closest(".sidebar-group");
  return (
    Array.from((group ?? container).querySelectorAll<HTMLElement>(LINES)).find(
      (l) => l.getAttribute("data-row-id") === id,
    ) ?? null
  );
}

/** Proximity magnify for the sidebar's rail lines: writes `--spy-mag` (0..1) on the lines of the
 *  rail under the pointer (spyMagnify, RAIL_RADIUS); a row under the pointer counts as its own
 *  line, so hovering a row magnifies that row's line exactly as the pointer on the line would. Keyboard focus on a line or its row sets
 *  1 / 0.5 / 0.2 by distance in the rail at once (`data-spy-key` turns the transition off).
 *  Touch and Reduce Motion: nothing is written. */
export function useSpyDock(container: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let frame = 0;
    // `line` is set when a row stands in for the pointer: its line's centre is the pointer's y.
    let pointer: { y: number; rail: Element; line?: HTMLElement } | null = null;
    const lines = () => Array.from(el.querySelectorAll<HTMLElement>(LINES));
    const reset = () => {
      for (const line of lines()) line.style.removeProperty("--spy-mag");
    };
    const flush = () => {
      frame = 0;
      if (!pointer) return;
      const anchor = pointer.line?.getBoundingClientRect();
      const y = anchor ? anchor.top + anchor.height / 2 : pointer.y;
      for (const line of lines()) {
        if (line.parentElement !== pointer.rail) {
          line.style.removeProperty("--spy-mag");
          continue;
        }
        const r = line.getBoundingClientRect();
        if (!r.height) continue;
        // The line's resting centre: a transform does not move its layout box's centre.
        line.style.setProperty("--spy-mag", spyMagnify(y - (r.top + r.height / 2), RAIL_RADIUS).toFixed(3));
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const clearPointer = () => {
      pointer = null;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (!el.hasAttribute("data-spy-key")) reset();
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || prefersReducedMotion()) return;
      const target = e.target as Element | null;
      const rail = target?.closest?.(".spy-rail") ?? null;
      // Over a row (not the rail), its own line stands in for the pointer: the rail magnifies
      // exactly as if the pointer were on that line, and the anchor keeps it there on scroll.
      const row = rail ? null : (target?.closest?.(".entry-main[data-row-id]") as HTMLElement | null | undefined);
      const rowLine = row ? lineFor(el, row) : null;
      const rowRail = rowLine?.parentElement ?? null;
      if (rowLine && rowRail && el.contains(rowRail)) {
        el.removeAttribute("data-spy-key");
        pointer = { y: e.clientY, rail: rowRail, line: rowLine };
        schedule();
        return;
      }
      if (!rail || !el.contains(rail)) {
        if (pointer) clearPointer();
        return;
      }
      el.removeAttribute("data-spy-key");
      pointer = { y: e.clientY, rail };
      schedule();
    };
    const onScroll = () => {
      if (pointer) schedule();
    };
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (prefersReducedMotion() || !target?.matches?.(":focus-visible")) return;
      const own = lineFor(el, target);
      if (!own?.parentElement) return;
      const list = Array.from(own.parentElement.children).filter((c) => c.matches(".spy-line")) as HTMLElement[];
      const at = list.indexOf(own);
      if (at < 0) return;
      pointer = null;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      el.setAttribute("data-spy-key", "");
      for (const line of lines()) line.style.removeProperty("--spy-mag");
      list.forEach((line, i) => line.style.setProperty("--spy-mag", keyboardMagnify(i - at).toString()));
    };
    const onFocusOut = (e: FocusEvent) => {
      if (!el.hasAttribute("data-spy-key")) return;
      const next = e.relatedTarget as HTMLElement | null;
      if (next && el.contains(next) && lineFor(el, next)) return;
      el.removeAttribute("data-spy-key");
      reset();
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", clearPointer);
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", clearPointer);
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
      if (frame) cancelAnimationFrame(frame);
      el.removeAttribute("data-spy-key");
      reset();
    };
  }, [container]);
}
