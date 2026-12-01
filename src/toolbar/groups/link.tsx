import { Link as LinkIcon, Unlink } from "lucide-react";
import { runAction } from "../../actions/registry";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "link",
  order: 70,
  overflowRank: 8,
  render: (t) => {
    const { editor, ctx: actionCtx, ic, mp, lab } = t;
    return (
      <>
        <button
          type="button"
          className={ic}
          {...mp}
          title="Add link"
          aria-label="Add link"
          onClick={() => runAction("link", actionCtx)}
        >
          <LinkIcon size={16} aria-hidden="true" />
          {lab("Add link")}
        </button>
        {editor.isActive("link") && (
          <button
            type="button"
            className={ic}
            {...mp}
            title="Remove link"
            aria-label="Remove link"
            onClick={(e) => {
              editor.chain().focus().unsetLink().run();
              if (e.detail > 0) editor.view.focus();
            }}
          >
            <Unlink size={16} aria-hidden="true" />
            {lab("Remove link")}
          </button>
        )}
      </>
    );
  },
});
