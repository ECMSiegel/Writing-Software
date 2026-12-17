// The sidebar line rail (UI wave 6, T7b; owner chose Variant B): one short line per item of a
// group, stacked evenly in the sidebar's right gutter. The open item's line is longer and accent;
// a click, Enter or Space jumps to the item.
import { useRef, type CSSProperties, type MouseEvent } from "react";
import { useRovingLists } from "./rovingList";

export type RailItem = {
  id: string;
  title: string;
  state: "idle" | "open" | "active";
  /** 0..1 scroll progress, drawn on the active line only. */
  progress?: number;
  onActivate: (event: MouseEvent) => void;
};

export function SpyRail({ items, label }: { items: RailItem[]; label: string }) {
  const railRef = useRef<HTMLDivElement>(null);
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
