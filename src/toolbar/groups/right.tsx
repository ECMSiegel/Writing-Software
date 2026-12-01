import { MessageSquarePlus, Scissors } from "lucide-react";
import { hintForLabel, runAction } from "../../actions/registry";
import { paragraphRange } from "../../editor/paragraphTarget";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "right",
  order: 160,
  overflowRank: "always",
  render: (t) => {
    const { editor, ctx: actionCtx, ic, mp, lab, item } = t;
    return (
      <>
        <button
          type="button"
          className={ic}
          {...mp}
          title="Comment on selection"
          aria-label="Comment on selection"
          disabled={paragraphRange(editor.state) === null}
          onClick={() => runAction("commentOnSelection", actionCtx)}
        >
          <MessageSquarePlus size={16} aria-hidden="true" />
          {lab("Comment on selection")}
        </button>
        {item.kind === "section" && (
          <button
            type="button"
            className={ic + " extract"}
            aria-label="Keep as fragment"
            disabled={paragraphRange(editor.state) === null}
            title={`Move selection to Fragments (${hintForLabel("Keep as fragment")})`}
            onClick={() => runAction("keepAsFragment", actionCtx)}
          >
            <Scissors size={16} aria-hidden="true" />
            <span>Keep as fragment</span>
          </button>
        )}
      </>
    );
  },
});
