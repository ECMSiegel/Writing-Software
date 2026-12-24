import { MessageSquare } from "lucide-react";
import { getAction, hintFor, runAction } from "../../actions/registry";
import { useCommentView } from "../../comments/commentViewStore";
import { defineToolbarGroup, type ToolbarContext } from "../core";

/** Its own component, so that the button is pressed or not as soon as the view is. */
function CommentViewButton({ t }: { t: ToolbarContext }) {
  const { on } = useCommentView();
  return t.icon({
    label: getAction("toggleCommentView")!.label,
    icon: MessageSquare,
    active: on,
    hint: hintFor("toggleCommentView"),
    run: () => runAction("toggleCommentView", t.ctx),
  });
}

defineToolbarGroup({
  id: "commentView",
  order: 145,
  overflowRank: 3,
  optional: true,
  render: (t) => <CommentViewButton t={t} />,
});
