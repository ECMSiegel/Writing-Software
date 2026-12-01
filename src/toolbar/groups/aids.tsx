import { Focus, SpellCheck } from "lucide-react";
import { ProseIssues } from "../../components/ProseIssues";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "aids",
  order: 130,
  overflowRank: 1,
  render: (t) => {
    const { editor, ic, mp, lab, panel: panelButton, focusMode, onToggleFocusMode, proseCheck, onToggleProseCheck, proseIssues, dismissedIssues, setDismissedIssues, proseRules, setProseRules, prosePending, proseUnavailable, prosePage, setProsePage } = t;
    return (
      <>
        <button
          type="button"
          className={ic}
          {...mp}
          title="Focus mode"
          aria-label="Focus mode"
          aria-pressed={focusMode}
          onClick={() => onToggleFocusMode?.()}
        >
          <Focus size={16} aria-hidden="true" />
          {lab("Focus mode")}
        </button>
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
            <ProseIssues
              issues={proseIssues.filter(
                (issue) => !dismissedIssues.has(issue.id ?? ""),
              )}
              rules={proseRules}
              pending={prosePending}
              unavailable={proseUnavailable}
              page={prosePage}
              excerpt={(issue) =>
                editor.state.doc.textBetween(issue.from, issue.to, " ")
              }
              onRuleChange={(rule, enabled) =>
                setProseRules((current) => ({
                  ...current,
                  [rule]: enabled,
                }))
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
