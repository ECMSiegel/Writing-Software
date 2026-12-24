import { useWriteProgress } from "../components/scrollspy";
import { viewedProgress } from "../components/sectionView";

export function useSidebarSpy({ writing }: { writing: boolean }) {
  // Wave 5 A3: the active line fills as the focused pane's editor scrolls. `.writer-scroll` is the element
  // that scrolls in every layout (measured; see scrollspy.ts).
  const writeScroller = () =>
    document.querySelector<HTMLElement>(`.split-pane[data-focused] .writer-scroll`) ??
    document.querySelector<HTMLElement>(".writer-scroll");
  // SC-11 (P11): in the scrolling view the line fills through the viewed section, not the whole scroller; this stays
  // the line's only painter in both views.
  const spyProgress = useWriteProgress(writing, writeScroller, viewedProgress);
  return { spyProgress };
}
