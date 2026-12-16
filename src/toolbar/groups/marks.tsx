import { Bold, Italic, Underline, Strikethrough } from "lucide-react";
import { getAction, labelWithHint, runAction } from "../../actions/registry";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "marks",
  order: 60,
  overflowRank: 14,
  render: (t) => {
    const { editor, ctx: actionCtx, icon } = t;
    const marks = [
      {
        label: labelWithHint("bold"),
        icon: Bold,
        active: editor.isActive("bold"),
        run: () => runAction("bold", actionCtx),
      },
      {
        label: labelWithHint("italic"),
        icon: Italic,
        active: editor.isActive("italic"),
        run: () => runAction("italic", actionCtx),
      },
      {
        label: labelWithHint("underline"),
        icon: Underline,
        active: editor.isActive("underline"),
        run: () => runAction("underline", actionCtx),
      },
      {
        label: getAction("strikethrough")?.label ?? "strikethrough",
        icon: Strikethrough,
        active: editor.isActive("strike"),
        run: () => runAction("strikethrough", actionCtx),
      },
    ];
    return marks.map((mark) => icon(mark));
  },
});
