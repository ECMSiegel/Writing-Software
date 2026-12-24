import { Layers } from "lucide-react";
import { getAction, hintFor, runAction } from "../../actions/registry";
import { paragraphRange } from "../../editor/paragraphTarget";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "fragments",
  order: 165,
  overflowRank: "always",
  end: true,
  // A fragment cannot be moved to Fragments, so it gets no button.
  render: ({ editor, ctx, icon, item }) =>
    item.kind === "section" &&
    icon({
      id: "fragments",
      label: getAction("keepAsFragment")!.label,
      hint: hintFor("keepAsFragment"),
      icon: Layers,
      disabled: paragraphRange(editor.state) === null,
      run: () => runAction("keepAsFragment", ctx),
    }),
});
