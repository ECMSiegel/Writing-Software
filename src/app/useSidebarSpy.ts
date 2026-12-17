import { useRef } from "react";
import type { Entry } from "../model";
import { easedScrollTo, useReadSpy, useWriteProgress } from "../components/scrollspy";
import { viewedProgress } from "../components/sectionView";

export function useSidebarSpy({ mode, sections, writing }: { mode: "write" | "read"; sections: Entry[]; writing: boolean }) {
  // Scrollspy lines (R1): in Read mode the sidebar line of the section being read is
  // active; a line click eases the Read view to that section (instant from a keyboard
  // or under Reduce Motion), and a wheel or touch by the reader cancels the scroll.
  const readScroller = () => document.querySelector<HTMLElement>(".manuscript-read");
  const readSpy = useReadSpy(mode === "read", sections.map((e) => e.id), readScroller);
  const readActiveId = readSpy.id;
  // Wave 5 A3: the active line fills as the focused pane's editor scrolls (Write mode) or
  // as the reader moves through the section (Read mode). `.writer-scroll` is the element
  // that scrolls in every layout (measured; see scrollspy.ts).
  const writeScroller = () =>
    document.querySelector<HTMLElement>(`.split-pane[data-focused] .writer-scroll`) ??
    document.querySelector<HTMLElement>(".writer-scroll");
  // SC-11 (P11): in the scrolling view the line fills through the viewed section, not the whole scroller; this stays
  // the line's only painter in both views.
  const writeProgress = useWriteProgress(writing, writeScroller, viewedProgress);
  const spyProgress = mode === "read" ? readSpy.progress : writeProgress;
  const cancelReadScroll = useRef<() => void>(() => {});
  const scrollToSection = (id: string, viaKeyboard: boolean) => {
    const scroller = readScroller();
    const target = document.getElementById("read-" + id);
    if (!scroller || !target || !scroller.contains(target)) return;
    cancelReadScroll.current();
    const top =
      target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 100;
    const stop = () => cancelReadScroll.current();
    let cancel = () => {};
    cancelReadScroll.current = () => {
      cancel();
      scroller.removeEventListener("wheel", stop);
      scroller.removeEventListener("touchstart", stop);
      cancelReadScroll.current = () => {};
    };
    scroller.addEventListener("wheel", stop, { passive: true });
    scroller.addEventListener("touchstart", stop, { passive: true });
    // The listeners go as soon as the scroll finishes on its own, not only on the next click or wheel.
    cancel = easedScrollTo(scroller, Math.max(0, top), {
      instant: viaKeyboard,
      onDone: () => cancelReadScroll.current(),
    });
  };
  return { readActiveId, spyProgress, scrollToSection };
}
