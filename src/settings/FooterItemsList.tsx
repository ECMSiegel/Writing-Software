import { CheckboxListRow } from "../components/CheckboxListRow";
import { useDragReorder } from "../components/useDragReorder";
import { focusByKey } from "../components/focusByKey";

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
    requestAnimationFrame(() => focusByKey(document.querySelector<HTMLInputElement>(`[data-footer-item="${id}"] input`)));
  };

  // A toggled row moves between the chosen and off blocks and is rebuilt: put focus back on its checkbox.
  const toggle = (id: T) => {
    set(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>(`[data-footer-item="${id}"] input`)?.focus(),
    );
  };

  return (
    <div className="stack gap-1 footer-items" role="list">
      {chosen.map((id, index) => (
        <CheckboxListRow
          key={id}
          label={labels[id]}
          checked
          onChange={() => toggle(id)}
          drag={drag.rowProps(index)}
          grip="show"
          rowProps={{
            ...({ "data-footer-item": id } as object),
            onKeyDown: (event) => {
              if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
              event.preventDefault();
              moveBy(index, event.key === "ArrowUp" ? -1 : 1);
            },
          }}
        />
      ))}
      {off.map((id) => (
        <CheckboxListRow
          key={id}
          label={labels[id]}
          checked={false}
          onChange={() => toggle(id)}
          grip="reserve"
          rowProps={{ ...({ "data-footer-item": id } as object) }}
        />
      ))}
    </div>
  );
}
