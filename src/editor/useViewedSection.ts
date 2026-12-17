import { useLayoutEffect, useRef, type RefObject } from "react";
import { pinAway, unpinView, viewedSlot, wheelStream } from "../components/sectionView";
import { pageAtMiddle } from "./currentPage";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import type { BodyMap } from "./bodyRegistry";
import type { PageLayout, paperGeometry } from "./formatting";
import type { ScrollProps } from "./SectionSlots";

/** Measure the section at the top third and the page at the middle of the view. Neither changes the caret. The
 *  progress through the section is painted on the sidebar line by useWriteProgress (same rule, sectionView.ts); this
 *  reports only the id and the page, and only when one of them changes, so scrolling does not redraw App. */
export function useViewedSection({ scroller, scroll, bodies, layout, geometry, fitScale }: {
  scroller: RefObject<HTMLDivElement | null>;
  scroll?: ScrollProps;
  bodies: BodyMap;
  layout: PageLayout;
  geometry: ReturnType<typeof paperGeometry>;
  fitScale: number;
}) {
  const latest = useRef({ scroll, bodies, layout, geometry, fitScale });
  latest.current = { scroll, bodies, layout, geometry, fitScale };
  const measureRef = useRef<() => void>(() => {});
  const enabled = !!scroll;
  const ids = scroll?.entries.map((entry) => entry.id).join("\\u0000") ?? "";
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!enabled || !el) return;
    let frame = 0;
    let sent = "";
    const measure = () => {
      frame = 0;
      const state = latest.current;
      const entries = state.scroll?.entries;
      const seen = viewedSlot(el);
      if (!entries?.length || !seen || seen.tops.length !== entries.length) return;
      // The whole manuscript fits (nothing scrolls): the viewed section is the caret's (T1059 ruling 3).
      const caretIndex = entries.findIndex((entry) => entry.id === state.scroll?.caretId);
      startWatch();
      const index = el.scrollHeight <= el.clientHeight && caretIndex >= 0 ? caretIndex : seen.index;
      const id = entries[index].id;
      const total = state.bodies[id]?.sheets ?? 1;
      const pitch = (state.geometry.height + state.geometry.gap) * (state.layout.zoom / 100) * state.fitScale;
      const current = state.layout.mode === "pages" ? pageAtMiddle(-seen.tops[index], el.clientHeight, pitch, total) : 1;
      const key = `${id} ${current} ${total}`;
      if (key === sent) return;
      sent = key;
      state.scroll?.onViewSection(id, seen.progress, { current, total });
    };
    // SC-11b: a scroll that follows the reader's own input (wheel, touch, a key, the scroll bar) ends a reveal's pin;
    // the window's own corrections, loading sections and momentum left over from before the reveal do not.
    const continues = wheelStream();
    let inputAt = -Infinity;
    let held = false; // a scroll-bar drag sends nothing between the press and the release
    const input = (event: Event) => {
      if (event.type === "wheel" && continues(event as WheelEvent)) return;
      inputAt = performance.now();
      if (event.type === "pointerdown") held = true;
    };
    // The pinned section pushed out of the view: watched frame by frame until it is back or the pin ends.
    let watch = 0;
    const startWatch = () => {
      if (watch || pinAway(el, 0, 0) === null) return;
      let last = performance.now();
      let away = 0;
      const tick = (now: number) => {
        const seen = pinAway(el, away, Math.max(0, now - last));
        last = now;
        watch = 0;
        if (typeof seen === "number") { away = seen; watch = requestAnimationFrame(tick); }
        else if (seen === "ended") measure();
      };
      watch = requestAnimationFrame(tick);
    };
    const release = () => { held = false; };
    const schedule = () => {
      if (held || performance.now() - inputAt < 400) unpinView(el, inputAt);
      if (!frame) frame = requestAnimationFrame(measure);
    };
    // Typing after a manual scroll returns to the caret, but only when the caret is out of sight (T1059 ruling 2):
    // with the caret anywhere on screen the view never moves. Whether it is out is read here, before the editor's own
    // scroll, and held across the key's keydown and beforeinput. ProseMirror alone scrolls only to the nearest edge,
    // which can leave the next section at the top-third line, so the caret is then placed just above that line.
    let caretFrame = 0;
    let caretOut = false;
    const returnToCaret = (event: Event) => {
      const state = latest.current;
      const id = state.scroll?.caretId;
      const editor = id ? state.bodies[id]?.editor : null;
      if (!editor || editor.isDestroyed || state.scroll?.viewId === id ||
          !(event.target instanceof Node) || !editor.view.dom.contains(event.target)) return;
      if (event instanceof KeyboardEvent &&
          (event.metaKey || event.ctrlKey || event.altKey || (event.key.length !== 1 && !["Enter", "Backspace", "Delete"].includes(event.key)))) return;
      const zoom = reportsUnzoomedRects() ? totalZoom(editor.view.dom) : 1;
      const caret = editor.view.coordsAtPos(editor.state.selection.head);
      const view = el.getBoundingClientRect();
      caretOut ||= caret.bottom * zoom <= view.top || caret.top * zoom >= view.bottom;
      if (!caretOut) return;
      if (caretFrame) cancelAnimationFrame(caretFrame);
      caretFrame = requestAnimationFrame(() => {
        caretFrame = 0;
        caretOut = false;
        if (editor.isDestroyed || !editor.view.hasFocus()) return;
        const now = editor.view.coordsAtPos(editor.state.selection.head);
        const line = el.getBoundingClientRect().top + el.clientHeight / 4;
        el.scrollTop += now.top * zoom - line;
      });
    };
    const inputs = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    for (const type of inputs) el.addEventListener(type, input, { capture: true, passive: true });
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, release, true);
    el.addEventListener("keydown", returnToCaret, true);
    el.addEventListener("beforeinput", returnToCaret, true);
    measureRef.current = measure;
    measure();
    el.addEventListener("scroll", schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    const content = el.querySelector(".section-scroll");
    if (content) observer.observe(content);
    return () => {
      measureRef.current = () => {};
      el.removeEventListener("scroll", schedule);
      for (const type of inputs) el.removeEventListener(type, input, { capture: true });
      for (const type of ["pointerup", "pointercancel"]) window.removeEventListener(type, release, true);
      el.removeEventListener("keydown", returnToCaret, true);
      el.removeEventListener("beforeinput", returnToCaret, true);
      cancelAnimationFrame(caretFrame);
      cancelAnimationFrame(watch);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [scroller, enabled, ids]);
  const caretId = scroll?.caretId;
  useLayoutEffect(() => { measureRef.current(); }, [bodies, layout.mode, layout.zoom, geometry.height, geometry.gap, fitScale, caretId]);
}
