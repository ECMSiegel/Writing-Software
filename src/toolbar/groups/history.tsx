import { Undo2, Redo2 } from "lucide-react";
import { runAction } from "../../actions/registry";
import { defineToolbarGroup } from "../core";
import { canRedo, canUndo } from "../../undo/stack";

defineToolbarGroup({
  id: "history",
  order: 10,
  overflowRank: "always",
  render: (t) => {
    const { editor, ctx: actionCtx, ic, mp, lab } = t;
    return (
      <>
        <button
          type="button"
          className={ic}
          {...mp}
          title="Undo"
          aria-label="Undo"
          disabled={!editor.can().undo() && !canUndo(actionCtx.project?.id, actionCtx.project?.revision)}
          onClick={(e) => {
            runAction("edit.undo", actionCtx);
            if (e.detail > 0) editor.view.focus();
          }}
        >
          <Undo2 size={16} aria-hidden="true" />
          {lab("Undo")}
        </button>
        <button
          type="button"
          className={ic}
          {...mp}
          title="Redo"
          aria-label="Redo"
          disabled={!editor.can().redo() && !canRedo(actionCtx.project?.id, actionCtx.project?.revision)}
          onClick={(e) => {
            runAction("redo", actionCtx);
            if (e.detail > 0) editor.view.focus();
          }}
        >
          <Redo2 size={16} aria-hidden="true" />
          {lab("Redo")}
        </button>
      </>
    );
  },
});
