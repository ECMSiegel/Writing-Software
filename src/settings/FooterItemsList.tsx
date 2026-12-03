import { GripVertical } from "lucide-react";
import { useDragReorder } from "../components/useDragReorder";
import "../components/drag-reorder.css";

/**
 * Settings > Writing > Footer. The chosen items come first, in the order they show in the footer, and can be
 * put in order by dragging the row or by Alt+Up/Down on its checkbox. Items not chosen follow in their default order.
 */
export function FooterItemsList<T extends string>({
  value,
  all,
  labels,
  set,
}: {
  value: T[];
  all: readonly T[];
  labels: Record<T, string>;
  set: (next: T[]) => void;
}) {
  const chosen = value;
  const off = all.filter((id) => !chosen.includes(id));
  const drag = useDragReorder({
    items: chosen,
    onReorder: (from, to) => {
      const next = [...chosen];
      const [moved] = next.splice(from, 1);
      if (moved !== undefined) next.splice(to, 0, moved);
      set(next);
    },
  });

  const moveBy = (index: number, step: number) => {
    const to = index + step;
    if (to < 0 || to >= chosen.length) return;
    const next = [...chosen];
    const [moved] = next.splice(index, 1);
    if (moved !== undefined) next.splice(to, 0, moved);
    set(next);
    const id = next[to];
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>(`[data-footer-item="${id}"] input`)?.focus(),
    );
  };

  // A toggled row moves between the chosen and off blocks and is rebuilt: put focus back on its checkbox.
  const toggle = (id: T) => {
    set(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>(`[data-footer-item="${id}"] input`)?.focus(),
    );
  };

  return (
    <div className="stack footer-items" role="list">
      {chosen.map((id, index) => {
        const row = drag.rowProps(index);
        return (
          <div
            key={id}
            role="listitem"
            className="footer-item row gap-3"
            data-footer-item={id}
            data-drag-index={row["data-drag-index"]}
            data-drag-state={row["data-drag-state"]}
            data-drag-edge={row["data-drag-edge"]}
            style={{ ...row.style, cursor: row["data-drag-state"] === "lifted" ? undefined : "grab" }}
            onPointerDown={(event) => {
              if ((event.target as HTMLElement).closest("input")) return;
              row.onPointerDown(event);
            }}
            onPointerMove={row.onPointerMove}
            onPointerUp={row.onPointerUp}
            onPointerCancel={row.onPointerCancel}
            onKeyDown={(event) => {
              if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
              event.preventDefault();
              moveBy(index, event.key === "ArrowUp" ? -1 : 1);
            }}
          >
            <GripVertical size={16} aria-hidden="true" />
            <label className="cluster gap-2">
              <input type="checkbox" checked onChange={() => toggle(id)} />
              {labels[id]}
            </label>
          </div>
        );
      })}
      {off.map((id) => (
        <div key={id} role="listitem" className="footer-item row gap-3" data-footer-item={id}>
          <GripVertical size={16} aria-hidden="true" style={{ visibility: "hidden" }} />
          <label className="cluster gap-2">
            <input type="checkbox" checked={false} onChange={() => toggle(id)} />
            {labels[id]}
          </label>
        </div>
      ))}
    </div>
  );
}
