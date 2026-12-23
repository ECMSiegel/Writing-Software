import { AlignCenter, AlignJustify, AlignLeft, AlignRight } from "lucide-react";
import { getAction, runAction, visibleLabel } from "../../actions/registry";
import { defineToolbarGroup } from "../core";
import { ToolbarMenu } from "../ToolbarMenu";

const ROWS = [
  { id: "format.alignLeft", icon: AlignLeft },
  { id: "format.alignCenter", icon: AlignCenter },
  { id: "format.alignRight", icon: AlignRight },
  { id: "format.alignJustify", icon: AlignJustify },
];

// One icon-only "Align" button showing the current paragraph's alignment; its menu lists the four align actions.
defineToolbarGroup({
  id: "align",
  order: 65,
  overflowRank: 0.2,
  render: (t) => {
    const current = ROWS.find((r) => getAction(r.id)?.checked?.(t.ctx)) ?? ROWS[0];
    return (
      <ToolbarMenu
        t={t}
        label="Align"
        icon={current.icon}
        role="menu"
        rows={ROWS.map((r) => ({
          id: r.id,
          label: visibleLabel(getAction(r.id)?.label ?? r.id),
          icon: r.icon,
          checked: r === current,
          run: () => runAction(r.id, t.ctx),
        }))}
      />
    );
  },
});
