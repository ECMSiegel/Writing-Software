import { CheckboxListRow } from "../components/CheckboxListRow";
import { focusByKey } from "../components/focusByKey";
import { useDragReorder } from "../components/useDragReorder";
import { getToolbarGroup, groupShown, mergedGroupIds } from "./registry";
import { toolbarHidden, toolbarOrder } from "../settings/defs/toolbar";
import { useSetting } from "../settings/store";
import "./toolbar-extra.css";

export const LABELS: Record<string, string> = {
  aids: "Writing aids",
  align: "Alignment",
  colour: "Text colour",
  comment: "Comment",
  commentView: "Comment view",
  font: "Font",
  fragments: "Move to Fragments",
  history: "History",
  indent: "Indent",
  insert: "Insert",
  lists: "Lists",
  marks: "Marks",
  outline: "Headings",
  paragraph: "Paragraph",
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
    <div className="toolbar-customise stack gap-0" role="region" aria-label="Customise toolbar">
      <div className="toolbar-customise-list stack gap-0" role="list">
        {order.map((id, index) => {
          const label = groupLabel(id);
          return (
            <CheckboxListRow
              key={id}
              label={label}
              checkboxLabel={`Show ${label}`}
              checked={groupShown(getToolbarGroup(id)!, hidden)}
              disabled={getToolbarGroup(id)?.fixed}
              onChange={() => setHidden(hidden.includes(id) ? hidden.filter((value) => value !== id) : [...hidden, id])}
              drag={drag.rowProps(index)}
              grip="drag"
              rowProps={{
                ...({ "data-toolbar-setting-group": id } as object),
                tabIndex: 0,
                "aria-label": `${label} toolbar group`,
                onKeyDown: (event) => {
                  if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
                  event.preventDefault();
                  const to = index + (event.key === "ArrowUp" ? -1 : 1);
                  if (to < 0 || to >= order.length) return;
                  const next = [...order];
                  const [moved] = next.splice(index, 1);
                  if (moved) next.splice(to, 0, moved);
                  setOrder(next);
                  requestAnimationFrame(() => focusByKey(document.querySelector<HTMLElement>(`[data-toolbar-setting-group="${CSS.escape(id)}"]`)));
                },
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
