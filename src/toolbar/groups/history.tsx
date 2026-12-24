import { Undo2, Redo2 } from "lucide-react";
import { defineToolbarGroup } from "../core";
import { redoAvailable, undoAvailable } from "../../undo/timeline";
import { ToolbarTip } from "../../editor/ToolbarControls";

defineToolbarGroup({
  id: "history",
  order: 10,
  overflowRank: "always",
  fixed: true,
  render: (t) => {
    const { editor, ctx: actionCtx, ic, mp, lab } = t;
    return (
      <>
        <ToolbarTip label="Undo" inMore={t.inMore}>
          <button
            type="button"
            className={ic}
            {...mp}
            aria-label="Undo"
            disabled={!undoAvailable(actionCtx.project?.id)}
            onClick={(e) => {
              actionCtx.performUndo("button");
              if (e.detail > 0 && !document.activeElement?.matches(".writing-surface")) editor.view.focus(); // the undo may have gone to another section
            }}
          >
            <Undo2 size={16} aria-hidden="true" />
            {lab("Undo")}
          </button>
        </ToolbarTip>
        <ToolbarTip label="Redo" inMore={t.inMore}>
          <button
            type="button"
            className={ic}
            {...mp}
            aria-label="Redo"
            disabled={!redoAvailable(actionCtx.project?.id)}
            onClick={(e) => {
              actionCtx.performRedo("button");
              if (e.detail > 0 && !document.activeElement?.matches(".writing-surface")) editor.view.focus(); // the undo may have gone to another section
            }}
          >
            <Redo2 size={16} aria-hidden="true" />
            {lab("Redo")}
          </button>
        </ToolbarTip>
      </>
    );
  },
});
