import { List, ListOrdered, Quote } from "lucide-react";
import { getAction, runAction, visibleLabel } from "../../actions/registry";
import { defineToolbarGroup } from "../core";
import { ToolbarMenu } from "../ToolbarMenu";

const ROWS = [
  { id: "bulletList", icon: List },
  { id: "orderedList", icon: ListOrdered },
  { id: "blockquote", icon: Quote },
];

defineToolbarGroup({
  id: "lists",
  order: 90,
  overflowRank: 7,
  render: (t) => {
    const { editor, ctx: actionCtx } = t;
    return (
      <ToolbarMenu
        t={t}
        label="Lists"
        icon={List}
        role="menu"
        iconColumn
        rows={ROWS.map((r) => {
          const actionLabel = getAction(r.id)?.label ?? r.id;
          return {
            id: r.id,
            label: visibleLabel(actionLabel),
            ariaLabel: actionLabel,
            icon: r.icon,
            checked: editor.isActive(r.id),
            run: () => runAction(r.id, actionCtx),
          };
        })}
      />
    );
  },
});
