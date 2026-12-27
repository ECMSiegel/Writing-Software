// Scroll fade for internal scroll regions (UI wave 5, E2). The hook only reports which
// edges have more content beyond them (data-scroll-top / data-scroll-bottom); scroll-fade.css
// turns that into a mask on the region. No state, no re-render: attributes are set directly.
import { useEffect, type RefObject } from "react";

/** Which edges of a scroll view have hidden content beyond them. Sub-pixel scroll
 *  positions count as the edge (1 px of slack). */
export function scrollEdges(scrollTop: number, clientHeight: number, scrollHeight: number): { top: boolean; bottom: boolean } {
  return {
    top: scrollTop > 1,
    bottom: scrollHeight - clientHeight - scrollTop > 1,
  };
}

/** Which edges of a horizontal scroll view have hidden content beyond them (same 1 px slack). */
export function scrollEdgesX(scrollLeft: number, clientWidth: number, scrollWidth: number): { left: boolean; right: boolean } {
  return {
    left: scrollLeft > 1,
    right: scrollWidth - clientWidth - scrollLeft > 1,
  };
}

/** What `watchScrollFade` watches for in a region's content. */
export function scrollFadeObserveOptions(observeHidden: boolean): MutationObserverInit {
  return {
    childList: true,
    subtree: true,
    characterData: true,
    ...(observeHidden ? { attributes: true, attributeFilter: ["hidden"] } : {}),
  };
}

/** Measure `el` now, then at most once a frame after it is scrolled or resized and, when `content` says what to
 *  watch for, after what it holds changes. Returns the cleanup. */
export function watchScroller(el: HTMLElement, measure: () => void, content?: MutationObserverInit): () => void {
  let frame = 0;
  const run = () => { frame = 0; measure(); };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(run); };
  measure();
  el.addEventListener("scroll", schedule, { passive: true });
  const resize = new ResizeObserver(schedule);
  resize.observe(el);
  const mutate = content && new MutationObserver(schedule);
  mutate?.observe(el, content);
  return () => {
    if (frame) cancelAnimationFrame(frame);
    el.removeEventListener("scroll", schedule);
    resize.disconnect();
    mutate?.disconnect();
  };
}

/** Keep the scroll-fade attributes on `el` current: data-scroll-top / data-scroll-bottom for a
 *  vertical view (the default), data-scroll-left / data-scroll-right for a horizontal strip.
 *  Returns the cleanup. `observeHidden` is for a region that holds folds, whose content changes
 *  height when an attribute changes. */
export function watchScrollFade(el: HTMLElement, axis: "y" | "x" = "y", observeHidden = false): () => void {
  const apply = () => {
    if (axis === "x") {
      const edges = scrollEdgesX(el.scrollLeft, el.clientWidth, el.scrollWidth);
      if (edges.left) el.setAttribute("data-scroll-left", "1"); else el.removeAttribute("data-scroll-left");
      if (edges.right) el.setAttribute("data-scroll-right", "1"); else el.removeAttribute("data-scroll-right");
      return;
    }
    const edges = scrollEdges(el.scrollTop, el.clientHeight, el.scrollHeight);
    if (edges.top) el.setAttribute("data-scroll-top", "1"); else el.removeAttribute("data-scroll-top");
    if (edges.bottom) el.setAttribute("data-scroll-bottom", "1"); else el.removeAttribute("data-scroll-bottom");
  };
  // Content growing or shrinking inside the region changes scrollHeight without resizing the region.
  const stop = watchScroller(el, apply, scrollFadeObserveOptions(observeHidden));
  return () => {
    stop();
    el.removeAttribute("data-scroll-top");
    el.removeAttribute("data-scroll-bottom");
    el.removeAttribute("data-scroll-left");
    el.removeAttribute("data-scroll-right");
  };
}

export function useScrollFade(ref: RefObject<HTMLElement | null>, axis: "y" | "x" = "y"): void {
  useEffect(() => (ref.current ? watchScrollFade(ref.current, axis) : undefined), [ref, axis]);
}

/** The same, as a ref callback, for a region that comes and goes with its owner's state (React 19
 *  runs the returned cleanup when the element leaves). One stable function, so it attaches once. */
export const scrollFadeRef = (el: HTMLElement | null) => (el ? watchScrollFade(el) : undefined);
