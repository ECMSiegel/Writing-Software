import type { Editor } from "@tiptap/react";
import { useState } from "react";
import type { ProseIssue } from "../editor/proseCheck";
import { proseRules } from "../settings/defs/prose";
import { useSetting } from "../settings/store";
import { LanguageViews } from "./LanguageViews";
import { scrollFadeRef } from "./scrollFade";
import { Tabs } from "./Tabs";

export function ProseIssues({
  issues,
  pending,
  unavailable,
  page,
  excerpt,
  onPageChange,
  onSelect,
  onDismiss,
}: {
  issues: ProseIssue[];
  pending: boolean;
  unavailable: boolean;
  page: number;
  excerpt: (issue: ProseIssue) => string;
  onPageChange: (page: number) => void;
  onSelect: (issue: ProseIssue) => void;
  onDismiss: (issue: ProseIssue) => void;
}) {
  const [rules] = useSetting(proseRules);
  const visible = issues.filter(issue => rules[issue.kind]);
  const pageSize = 100;
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const rows = visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  return <section className="prose-issues-panel stack" aria-label="Prose issues">
    <div className="toolbar-field-title row" aria-live="polite">
      {unavailable ? "Prose check is unavailable in this browser." : pending ? "Analyzing prose…" : visible.length === 1 ? "1 issue" : `${visible.length.toLocaleString()} issues`}
    </div>
    <div className="prose-issues stack gap-1" aria-busy={pending} ref={scrollFadeRef}>
      {!unavailable && !pending && rows.map(issue => <div className="row gap-1 prose-issue-row" key={issue.id ?? `${issue.from}-${issue.kind}`}>
        <button type="button" className="row prose-issue-select" title={issue.message} onClick={() => onSelect(issue)}>
          <span>{excerpt(issue)}</span><span>{issue.message}</span>
        </button>
        <button type="button" className="prose-issue-dismiss" aria-label="Dismiss this issue once" title="Dismiss this issue once" onClick={() => onDismiss(issue)}>Dismiss once</button>
      </div>)}
      {!unavailable && !pending && visible.length === 0 && <span className="toolbar-field-title">No issues found.</span>}
    </div>
    {!unavailable && pageCount > 1 && <div className="prose-issue-pagination">
      <button type="button" className="toolbar-text-button" aria-label="Previous issue page" disabled={currentPage === 0} onClick={() => onPageChange(currentPage - 1)}>Previous</button>
      <span aria-live="polite">Page {currentPage + 1} of {pageCount}</span>
      <button type="button" className="toolbar-text-button" aria-label="Next issue page" disabled={currentPage + 1 >= pageCount} onClick={() => onPageChange(currentPage + 1)}>Next</button>
    </div>}
  </section>;
}

type ProseIssuesProps = Parameters<typeof ProseIssues>[0];

/** The Prose check panel body: the issue list ("Checks", as it always was) and the language views ("Views"). */
export function ProsePanel({ editor, ...issueProps }: ProseIssuesProps & { editor: Editor }) {
  const [tab, setTab] = useState("checks");
  return <Tabs tabs={[{ id: "checks", label: "Checks" }, { id: "views", label: "Views" }]} value={tab} onChange={setTab} label="Prose check">
    {tab === "views" ? <LanguageViews editor={editor} /> : <ProseIssues {...issueProps} />}
  </Tabs>;
}
