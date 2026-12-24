import { MessageSquarePlus } from "lucide-react";
import { getAction, runAction } from "../../actions/registry";
import { paragraphRange } from "../../editor/paragraphTarget";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "comment",
  order: 160,
  overflowRank: "always",
  end: true,
  render: ({ editor, ctx, icon }) =>
    icon({
      label: getAction("commentOnSelection")!.label,
      icon: MessageSquarePlus,
      disabled: paragraphRange(editor.state) === null,
      run: () => runAction("commentOnSelection", ctx),
    }),
});
