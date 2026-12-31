import { CheckboxListRow } from "../components/CheckboxListRow";
import { reorder } from "../components/dragReorder";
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
  palette: "Command palette",
  paragraph: "Paragraph",
  size: "Font size",
  spacing: "Spacing",
  zoom: "Zoom",
};

export function CustomiseToolbar() {
  const [savedOrder, setOrder] = useSetting(toolbarOrder);
  const [hidden, setHidden] = useSetting(toolbarHidden);
  const order = mergedGroupIds(savedOrder);
  const items = order.map((id) => ({ id }));
  const drag = useDragReorder({ items, onReorder: (from, to) => setOrder(reorder(order, from, to)) });

  return (
    <div className="toolbar-customise stack gap-0" role="region" aria-label="Customise toolbar">
      <div className="toolbar-customise-list stack gap-0" role="list">
        {order.map((id, index) => {
          const label = LABELS[id];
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
                onKeyDown: drag.onArrowKey(index, () => document.querySelector<HTMLElement>(`[data-toolbar-setting-group="${CSS.escape(id)}"]`)),
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
