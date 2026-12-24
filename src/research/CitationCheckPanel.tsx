import { useId, type CSSProperties } from "react";
import { useOptionalAppContext } from "../actions/context";
import { footnoteLocations, placeLine } from "../derived/footnoteLocations";
import { markKind } from "./citationStyle";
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
  const project = useOptionalAppContext()?.project ?? null;
  const locations = project ? footnoteLocations(project) : null;
  const idPrefix = useId();
  return (
    <ModalFrame title="Check citations before export" onCancel={onCancel}>
      <p className="dialog-body">
        Review these citation issues before you export.
      </p>
      <ul className="stack gap-2" style={{ "--edge": "0px" } as CSSProperties}>
        {issues.map((issue, index) => {
          const labelId = `${idPrefix}-issue-${index}`;
          const where = locations && issue.footnoteId ? locations.get(issue.footnoteId) : undefined;
          const noteRecord = where && project ? project.research?.footnotes.find((f) => f.id === issue.footnoteId) : undefined;
          const word = markKind(noteRecord, project?.research) === "inline" ? "citation" : "note";
          const whereText = where ? placeLine(where, word) : null;
          return (
            <li
              className="row gap-3"
              key={`${issue.kind}-${issue.entryId ?? ""}-${issue.footnoteId ?? issue.sourceId ?? index}`}
            >
              <span className="row-label stack gap-1" id={labelId}>
                <span>{issue.text}</span>
                {whereText && <span className="quiet-note">{whereText}</span>}
              </span>
              {onGo && issue.entryId && issue.footnoteId && (
                <button
                  type="button"
                  className="row-trail"
                  aria-describedby={labelId}
                  onClick={() => onGo(issue)}
                >
                  Go to citation
                </button>
              )}
            </li>
          );
        })}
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
