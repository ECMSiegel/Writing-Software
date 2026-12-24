import { Focus, SpellCheck } from "lucide-react";
import { ProsePanel } from "../../components/ProseIssues";
import { ToolbarTip } from "../../editor/ToolbarControls";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "aids",
  order: 130,
  overflowRank: 1,
  render: (t) => {
    const { editor, ic, mp, lab, panel: panelButton, focusMode, onToggleFocusMode, proseCheck, onToggleProseCheck, proseIssues, dismissedIssues, setDismissedIssues, prosePending, proseUnavailable, prosePage, setProsePage } = t;
    return (
      <>
        <ToolbarTip label="Focus mode" inMore={t.inMore}>
          <button
            type="button"
            className={ic}
            {...mp}
            aria-label="Focus mode"
            aria-pressed={focusMode}
            onClick={() => onToggleFocusMode?.()}
          >
            <Focus size={16} aria-hidden="true" />
            {lab("Focus mode")}
          </button>
        </ToolbarTip>
        {panelButton("aids", "Prose check", SpellCheck,
          <div className="toolbar-popover-body panel prose-check-panel">
            <label className="row">
              <span className="row-label">On</span>
              <input
                type="checkbox"
                checked={proseCheck}
                onChange={() => onToggleProseCheck?.()}
              />
            </label>
            <ProsePanel
              editor={editor}
              off={!proseCheck}
              issues={proseIssues.filter(
                (issue) => !dismissedIssues.has(issue.id ?? ""),
              )}
              pending={prosePending}
              unavailable={proseUnavailable}
              page={prosePage}
              excerpt={(issue) =>
                editor.state.doc.textBetween(issue.from, issue.to, " ")
              }
              onPageChange={setProsePage}
              onSelect={(issue) =>
                editor
                  .chain()
                  .focus()
                  .setTextSelection({ from: issue.from, to: issue.to })
                  .scrollIntoView()
                  .run()
              }
              onDismiss={(issue) =>
                setDismissedIssues((current) =>
                  new Set(current).add(issue.id ?? ""),
                )
              }
            />
          </div>)}
      </>
    );
  },
});
