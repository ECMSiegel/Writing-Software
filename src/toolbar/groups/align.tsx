import { AlignCenter, AlignJustify, AlignLeft, AlignRight } from "lucide-react";
import { getAction, runAction } from "../../actions/registry";
import { defineToolbarGroup } from "../core";

const BUTTONS = [
  { id: "format.alignLeft", icon: AlignLeft },
  { id: "format.alignCenter", icon: AlignCenter },
  { id: "format.alignRight", icon: AlignRight },
  { id: "format.alignJustify", icon: AlignJustify },
];

defineToolbarGroup({
  id: "align",
  order: 65,
  overflowRank: 0.2,
  render: (t) => {
    const { ctx, icon } = t;
    return BUTTONS.map((b) =>
      icon({
        label: getAction(b.id)?.label ?? b.id,
        icon: b.icon,
        active: !!getAction(b.id)?.checked?.(ctx),
        run: () => runAction(b.id, ctx),
      }),
    );
  },
});
