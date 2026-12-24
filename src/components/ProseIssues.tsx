import type { Editor } from "@tiptap/react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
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
  off,
  page,
  excerpt,
  onPageChange,
  onSelect,
  onDismiss,
  scrollTop,
  onScroll,
}: {
  issues: ProseIssue[];
  pending: boolean;
  unavailable: boolean;
  off?: boolean;
  page: number;
  excerpt: (issue: ProseIssue) => string;
  onPageChange: (page: number) => void;
  onSelect: (issue: ProseIssue) => void;
  onDismiss: (issue: ProseIssue) => void;
  scrollTop?: number;
  onScroll?: (top: number) => void;
}) {
  const [rules] = useSetting(proseRules);
  const visible = issues.filter(issue => rules[issue.kind]);
  const pageSize = 100;
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const rows = visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const list = useRef<HTMLDivElement | null>(null);
  const listRef = useCallback((el: HTMLDivElement | null) => {
    list.current = el;
    return scrollFadeRef(el);
  }, []);
  // Reopened, the list returns to where it was once its rows are drawn (there and back, TB-7).
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (restored.current || off || !list.current || pending || rows.length === 0) return;
    restored.current = true;
    if (scrollTop) list.current.scrollTop = scrollTop;
  }, [off, pending, rows.length, scrollTop]);

  return <section className="prose-issues-panel stack" aria-label="Prose issues">
    <div className="toolbar-field-title row" aria-live="polite">
      {off ? "Prose check is off." : unavailable ? "Prose check is unavailable in this browser." : pending ? "Analysing prose…" : visible.length === 1 ? "1 issue" : `${visible.length.toLocaleString()} issues`}
    </div>
    <div className="prose-issues stack gap-0" aria-busy={pending} ref={listRef} onScroll={onScroll && (e => onScroll(e.currentTarget.scrollTop))}>
      {!off && !unavailable && !pending && rows.map(issue => <div className="row gap-1 prose-issue-row" key={issue.id ?? `${issue.from}-${issue.kind}`}>
        <button type="button" className="row prose-issue-select" title={issue.message} onClick={() => onSelect(issue)}>
          <span>{excerpt(issue)}</span><span>{issue.message}</span>
        </button>
        <button type="button" className="prose-issue-dismiss" aria-label="Dismiss this issue once" title="Dismiss this issue once" onClick={() => onDismiss(issue)}>Dismiss once</button>
      </div>)}
      {!off && !unavailable && !pending && visible.length === 0 && <span className="toolbar-field-title">No issues found.</span>}
    </div>
    {!off && !unavailable && pageCount > 1 && <div className="prose-issue-pagination">
      <button type="button" className="toolbar-text-button" aria-label="Previous issue page" disabled={currentPage === 0} onClick={() => onPageChange(currentPage - 1)}>Previous</button>
      <span aria-live="polite">Page {currentPage + 1} of {pageCount}</span>
      <button type="button" className="toolbar-text-button" aria-label="Next issue page" disabled={currentPage + 1 >= pageCount} onClick={() => onPageChange(currentPage + 1)}>Next</button>
    </div>}
  </section>;
}

type ProseIssuesProps = Parameters<typeof ProseIssues>[0];

/** Where each editor's issue list was scrolled, so closing and reopening Prose check (which unmounts the panel)
    comes back to the same place. In memory only: nothing is saved. */
const listScroll = new WeakMap<Editor, number>();

/** The Prose check panel body: the issue list ("Checks", as it always was) and the language views ("Views"). */
export function ProsePanel({ editor, ...issueProps }: ProseIssuesProps & { editor: Editor }) {
  const [tab, setTab] = useState("checks");
  return <Tabs tabs={[{ id: "checks", label: "Checks" }, { id: "views", label: "Views" }]} value={tab} onChange={setTab} label="Prose check">
    {tab === "views" ? <LanguageViews editor={editor} /> : <ProseIssues {...issueProps} scrollTop={listScroll.get(editor)} onScroll={top => listScroll.set(editor, top)} />}
  </Tabs>;
}
