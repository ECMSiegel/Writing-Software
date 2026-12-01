import { List, ListOrdered, Quote } from "lucide-react";
import { getAction, runAction } from "../../actions/registry";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "lists",
  order: 90,
  overflowRank: 7,
  render: (t) => {
    const { editor, ctx: actionCtx, icon } = t;
    const lists = [
      {
        label: getAction("bulletList")?.label ?? "bulletList",
        icon: List,
        active: editor.isActive("bulletList"),
        run: () => runAction("bulletList", actionCtx),
      },
      {
        label: getAction("orderedList")?.label ?? "orderedList",
        icon: ListOrdered,
        active: editor.isActive("orderedList"),
        run: () => runAction("orderedList", actionCtx),
      },
      {
        label: getAction("blockquote")?.label ?? "blockquote",
        icon: Quote,
        active: editor.isActive("blockquote"),
        run: () => runAction("blockquote", actionCtx),
      },
    ];
    return lists.map((list) => icon(list));
  },
});
