import { CheckboxListRow } from "../components/CheckboxListRow";
import { useDragReorder } from "../components/useDragReorder";
import { reorder } from "../components/dragReorder";

/**
 * Settings > Writing > Footer. The chosen items come first, in the order they show in the footer, and can be
 * put in order by dragging the row or by Alt+Up/Down on its checkbox. Items not chosen follow in their default order.
 */
export function FooterItemsList<T extends string>({
  value: chosen,
  all,
  labels,
  set,
}: {
  value: T[];
  all: readonly T[];
  labels: Record<T, string>;
  set: (next: T[]) => void;
}) {
  const off = all.filter((id) => !chosen.includes(id));
  const drag = useDragReorder({
    items: chosen,
    onReorder: (from, to) => set(reorder(chosen, from, to)),
  });

  // A toggled row moves between the chosen and off blocks and is rebuilt: put focus back on its checkbox.
  const toggle = (id: T) => {
    set(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>(`[data-footer-item="${id}"] input`)?.focus(),
    );
  };

  return (
    <div className="stack gap-0 footer-items" role="list">
      {chosen.map((id, index) => (
        <CheckboxListRow
          key={id}
          label={labels[id]}
          checked
          onChange={() => toggle(id)}
          drag={drag.rowProps(index)}
          grip="drag"
          rowProps={{
            ...({ "data-footer-item": id } as object),
            onKeyDown: drag.onArrowKey(index, () => document.querySelector<HTMLInputElement>(`[data-footer-item="${id}"] input`)),
          }}
        />
      ))}
      {off.map((id) => (
        <CheckboxListRow
          key={id}
          label={labels[id]}
          checked={false}
          onChange={() => toggle(id)}
          grip="hidden"
          rowProps={{ ...({ "data-footer-item": id } as object) }}
        />
      ))}
    </div>
  );
}
