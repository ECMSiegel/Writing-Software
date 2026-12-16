import type { CSSProperties } from "react";
import type { CitationCheckIssue } from "./citationCheck";
import { ModalFrame } from "../app/ProjectDialogs";

export function CitationCheckPanel({
  issues,
  onGo,
  onExportAnyway,
  onCancel,
}: {
  issues: CitationCheckIssue[];
  onGo?: (issue: CitationCheckIssue) => void;
  onExportAnyway: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalFrame title="Check citations before export" onCancel={onCancel}>
      <p className="dialog-body">
        Review these citation issues before you export.
      </p>
      <ul className="stack gap-2" style={{ "--edge": "0px" } as CSSProperties}>
        {issues.map((issue, index) => (
          <li
            className="row gap-3"
            key={`${issue.kind}-${issue.entryId ?? ""}-${issue.footnoteId ?? issue.sourceId ?? index}`}
          >
            <span className="row-label">{issue.text}</span>
            {onGo && issue.entryId && issue.footnoteId && (
              <button type="button" className="row-trail" onClick={() => onGo(issue)}>
                Go to citation
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="dialog-actions cluster gap-4">
        <button type="button" onClick={onExportAnyway}>
          Export anyway
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </ModalFrame>
  );
}
