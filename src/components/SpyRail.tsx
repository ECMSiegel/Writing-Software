// The sidebar line rail (UI wave 6, T7b; owner chose Variant B): one short line per item of a
// group, stacked evenly in the sidebar's right gutter. The open item's line is longer and accent;
// a click, Enter or Space jumps to the item.
import { useLayoutEffect, useRef, type CSSProperties, type MouseEvent, type RefObject } from "react";
import { useRovingLists } from "./rovingList";

export type RailItem = {
  id: string;
  title: string;
  state: "idle" | "open" | "active";
  /** 0..1 scroll progress, drawn on the active line only. */
  progress?: number;
  onActivate: (event: MouseEvent) => void;
};

/** A rail is full when its dashes cannot each have one pitch of its height: a dash's hit area is one pitch tall,
 *  so the two end dashes need their whole pitch too. */
export const railFull = (count: number, height: number, pitch: number) => count * pitch > height;

// #region full-on
// Off until C9, which switches it on for every rail: a long list keeps today's squeezed dashes.
const FULL_RAIL = false;
// #endregion

/** A full rail (`data-full`, layout.css) scrolls; the chosen dash is kept in view by the rail's own scroll, never
 *  `scrollIntoView`, which would move the panel around it too. */
function useFullRail(ref: RefObject<HTMLDivElement | null>, count: number, active: string | undefined) {
  useLayoutEffect(() => {
    const rail = ref.current;
    const box = rail?.parentElement;
    if (!FULL_RAIL || !rail || !box) return;
    const measure = () => {
      const pitch = parseFloat(getComputedStyle(rail).getPropertyValue("--rail-pitch"));
      rail.toggleAttribute("data-full", railFull(count, box.clientHeight, pitch));
      const line = rail.querySelector<HTMLElement>('.spy-line[data-state="active"]');
      if (!line || !rail.hasAttribute("data-full")) return;
      const at = line.getBoundingClientRect().top - rail.getBoundingClientRect().top;
      if (at < pitch || at > rail.clientHeight - pitch) rail.scrollTop += at - rail.clientHeight / 2;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [ref, count, active]);
}

export function SpyRail({ items, label }: { items: RailItem[]; label: string }) {
  const railRef = useRef<HTMLDivElement>(null);
  useFullRail(railRef, items.length, items.find((item) => item.state === "active")?.id);
  // One Tab stop per rail: Up, Down, Home and End move between the lines; the active line is the way in.
  const roving = useRovingLists(railRef, {
    lists: ".spy-rail",
    rows: ".spy-line",
    preferred: (list) => list.querySelector<HTMLElement>('.spy-line[data-state="active"]'),
  });
  return (
    <div
      ref={railRef}
      {...roving}
      className="spy-rail"
      role="group"
      aria-label={label + " lines"}
      style={{ "--spy-n": items.length, "--spy-gaps": Math.max(items.length - 1, 1) } as CSSProperties}
    >
      {items.map((item) => {
        const filled = item.state === "active" && item.progress !== undefined;
        return (
          <button
            key={item.id}
            type="button"
            className="spy-line"
            aria-label={"Go to " + item.title}
            data-row-id={item.id}
            data-state={item.state}
            data-progress={filled ? "" : undefined}
            style={filled ? ({ "--spy-progress": item.progress!.toFixed(3) } as CSSProperties) : undefined}
            onClick={item.onActivate}
          />
        );
      })}
    </div>
  );
}
