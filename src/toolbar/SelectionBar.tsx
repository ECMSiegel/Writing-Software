import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bold, Italic, Underline, Link as LinkIcon, Highlighter, MessageSquare } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { getAction, runAction } from "../actions/registry";
import type { AppContext } from "../actions/context";
import { Popover } from "../components/Popover";
import { useDock } from "../components/dock";
import "./toolbar-extra.css";

/** Space between the bar and the selected text, above or below it. */
const GAP = 8;

export function SelectionBar({ editor, ctx }: { editor: Editor; ctx: AppContext }) {
  const anchor = useRef<HTMLSpanElement | null>(null);
  const dock = useRef<HTMLDivElement | null>(null);
  const { selection } = editor.state;
  const [, setTick] = useState(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useDock(dock, selection.empty ? "" : `${selection.from}:${selection.to}`);
  // The bar follows its selection when the page scrolls or the window resizes.
  useEffect(() => {
    const scroller = editor.view.dom.closest(".writer-scroll");
    const again = () => setTick((n) => n + 1);
    scroller?.addEventListener("scroll", again, { passive: true });
    window.addEventListener("resize", again);
    return () => {
      scroller?.removeEventListener("scroll", again);
      window.removeEventListener("resize", again);
    };
  }, [editor]);
  // Place by the bar's real size, not a guess.
  useLayoutEffect(() => {
    const width = dock.current?.offsetWidth ?? 0;
    const height = dock.current?.offsetHeight ?? 0;
    if (width && (width !== size.width || height !== size.height)) setSize({ width, height });
  });
  if (selection.empty || typeof window === "undefined") return null;

  let rect: { left: number; top: number };
  try {
    const start = editor.view.coordsAtPos(selection.from);
    const end = editor.view.coordsAtPos(selection.to);
    // The room the bar may use: the visible part of this pane's scroller.
    const s = editor.view.dom.closest(".writer-scroll")?.getBoundingClientRect();
    const room = {
      left: Math.max(0, s?.left ?? 0),
      top: Math.max(0, s?.top ?? 0),
      right: Math.min(window.innerWidth, s?.right ?? window.innerWidth),
      bottom: Math.min(window.innerHeight, s?.bottom ?? window.innerHeight),
    };
    const top = Math.min(start.top, end.top);
    const bottom = Math.max(start.bottom, end.bottom);
    if (bottom < room.top || top > room.bottom) return null;
    const barWidth = size.width || 98;
    const barHeight = size.height || 36;
    // Above the selection when it fits, else below it; never on it. A selection
    // that leaves no room either side (taller than the visible area) gets no bar.
    let barTop = top - GAP - barHeight;
    if (barTop < room.top) barTop = bottom + GAP;
    if (barTop + barHeight > room.bottom) return null;
    const center = (start.left + end.left) / 2;
    rect = {
      left: Math.max(room.left + 8, Math.min(room.right - barWidth - 8, center - barWidth / 2)),
      top: barTop,
    };
  } catch {
    return null;
  }

  const buttons = [
    { id: "bold", icon: Bold },
    { id: "italic", icon: Italic },
    { id: "underline", icon: Underline },
    { id: "link", icon: LinkIcon },
    ...(getAction("highlight") ? [{ id: "highlight", icon: Highlighter }] : []),
    { id: "commentOnSelection", icon: MessageSquare },
  ]
    .map((item) => ({ ...item, action: getAction(item.id) }))
    .filter((item) => item.action && (item.action.enabled?.(ctx) ?? true));

  return (
    <span
      ref={anchor}
      className="toolbar-selection-anchor"
      style={{ left: rect.left, top: rect.top }}
    >
      <Popover
        open
        anchor={anchor}
        role="toolbar"
        label="Selection formatting"
        className="format-bar toolbar-popover toolbar-selection-popover cluster gap-1"
        ref={dock}
      >
        {buttons.map(({ id, icon: Icon, action }) => action && (
          <button
            key={id}
            type="button"
            className="toolbar-icon"
            aria-label={action.label}
            title={action.label}
            aria-pressed={action.checked?.(ctx) ?? false}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runAction(id, ctx)}
          >
            <Icon size={16} aria-hidden="true" />
          </button>
        ))}
      </Popover>
    </span>
  );
}
