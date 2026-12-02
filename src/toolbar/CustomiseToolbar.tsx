import { GripVertical } from "lucide-react";
import { useDragReorder } from "../components/useDragReorder";
import { mergedGroupIds } from "./registry";
import { toolbarHidden, toolbarOrder } from "../settings/defs/toolbar";
import { useSetting } from "../settings/store";
import "../components/drag-reorder.css";
import "./toolbar-extra.css";

export const LABELS: Record<string, string> = {
  aids: "Writing aids",
  align: "Alignment",
  colour: "Text colour",
  font: "Font",
  history: "History",
  indent: "Indent",
  insert: "Insert",
  link: "Links",
  lists: "Lists",
  marks: "Marks",
  outline: "Headings",
  paragraph: "Paragraph",
  right: "Comment",
  setup: "Page setup",
  size: "Font size",
  spacing: "Spacing",
  view: "View",
  zoom: "Zoom",
};

/** Never a raw id: an id nobody labelled shows capitalised. */
export function groupLabel(id: string): string {
  return LABELS[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
}

const FIXED_VISIBLE = new Set(["history", "right"]);

export function CustomiseToolbar() {
  const [savedOrder, setOrder] = useSetting(toolbarOrder);
  const [hidden, setHidden] = useSetting(toolbarHidden);
  const order = mergedGroupIds(savedOrder);
  const items = order.map((id) => ({ id }));
  const drag = useDragReorder({
    items,
    onReorder: (from, to) => {
      const next = [...order];
      const [moved] = next.splice(from, 1);
      if (moved) next.splice(to, 0, moved);
      setOrder(next);
    },
  });

  return (
    <div className="toolbar-customise stack gap-2" role="region" aria-label="Customise toolbar">
      <div className="toolbar-customise-list stack gap-2" role="list">
        {order.map((id, index) => {
          const row = drag.rowProps(index);
          const label = groupLabel(id);
          return (
            <div
              key={id}
              role="listitem"
              className="toolbar-group-setting row gap-3"
              data-toolbar-setting-group={id}
              data-drag-index={row["data-drag-index"]}
              data-drag-state={row["data-drag-state"]}
              data-drag-edge={row["data-drag-edge"]}
              style={row.style}
              tabIndex={0}
              aria-label={`${label} toolbar group`}
              onPointerDown={(event) => {
                if ((event.target as HTMLElement).closest("input, label")) return;
                row.onPointerDown(event);
              }}
              onPointerMove={row.onPointerMove}
              onPointerUp={row.onPointerUp}
              onPointerCancel={row.onPointerCancel}
              onKeyDown={(event) => {
                if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
                event.preventDefault();
                const to = index + (event.key === "ArrowUp" ? -1 : 1);
                if (to < 0 || to >= order.length) return;
                const next = [...order];
                const [moved] = next.splice(index, 1);
                if (moved) next.splice(to, 0, moved);
                setOrder(next);
                requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-toolbar-setting-group="${CSS.escape(id)}"]`)?.focus());
              }}
            >
              <GripVertical size={16} aria-hidden="true" />
              <span className="toolbar-group-setting-label">{label}</span>
              <label className="toolbar-group-setting-toggle cluster gap-2">
                <input
                  type="checkbox"
                  aria-label={`Show ${label}`}
                  checked={!hidden.includes(id)}
                  disabled={FIXED_VISIBLE.has(id)}
                  onChange={(event) => setHidden(event.target.checked ? hidden.filter((value) => value !== id) : [...hidden, id])}
                />
                Show
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}
