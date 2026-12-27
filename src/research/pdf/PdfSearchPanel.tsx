import { useEffect, useRef, useState } from "react";
import type { Project } from "../../model";
import { loadDocumentText } from "./documentText";
import type { PdfJump } from "./jump";
import { holders, MAX_HITS_IN_ALL, MAX_HITS_PER_PDF, searchProject, type SearchGroup } from "./projectSearch";
import "./pdf.css";

const UNREADABLE = { "cannot-read": "could not be read", "not-stored": "not stored", "no-reader": "the PDF reader did not start" };

/** "Search all PDFs": a phrase, searched in every PDF of the project one at a time; a result opens that PDF beside the editor at the hit. */
export function PdfSearchPanel({ project, onShowInPdf }: {
  project: Project;
  onShowInPdf?: (holderId: string, jump: PdfJump) => void;
}) {
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<SearchGroup[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const job = useRef<AbortController | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  useEffect(() => () => job.current?.abort(), []);

  const search = async () => {
    if (query.trim() === "") return;
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const current = projectRef.current;
    const total = holders(current).length;
    setGroups(null);
    setProgress({ done: 0, total });
    const result = await searchProject(current, (assetId) => loadDocumentText(current.id, assetId, { signal: controller.signal }), query, {
      signal: controller.signal,
      onProgress: (done) => !controller.signal.aborted && setProgress({ done, total }),
    });
    if (controller.signal.aborted) return;
    job.current = null;
    setProgress(null);
    setGroups(result.groups);
  };
  const cancel = () => {
    job.current?.abort();
    job.current = null;
    setProgress(null);
  };

  const shown = groups?.reduce((sum, g) => sum + g.hits.length, 0) ?? 0;
  return (
    <section className="pdf-search stack gap-4" aria-label="PDF search">
      <h3 className="research-subhead">Search all PDFs</h3>
      <div className="cluster gap-2" role="search">
        <input
          className="pdf-find-input"
          aria-label="Search all PDFs"
          placeholder="Search all PDFs"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (!progress) void search();
            }
          }}
        />
        <button type="button" disabled={progress !== null || query.trim() === ""} onClick={() => void search()}>Search</button>
        {progress ? <button type="button" onClick={cancel}>Cancel</button> : null}
      </div>
      {progress ? <p role="status" className="research-hint">Searching {Math.min(progress.done + 1, progress.total)} of {progress.total} {progress.total === 1 ? "PDF" : "PDFs"}</p> : null}
      {groups && groups.length === 0 ? <p role="status" className="research-hint">No matches</p> : null}
      {groups && groups.length > 0 ? (
        <ul className="pdf-list stack gap-4">
          {groups.map((group) => (
            <li key={group.holderId} className="stack gap-2" data-search-group={group.holderId}>
              <strong>{group.name}{group.unreadable ? ` -- ${UNREADABLE[group.unreadable]}` : ""}</strong>
              {group.hits.length > 0 ? (
                <ul className="pdf-list stack gap-2">
                  {group.hits.map((hit, i) => (
                    <li key={i} className="stack">
                      <button
                        type="button"
                        onClick={() => onShowInPdf?.(group.holderId, { holderId: group.holderId, page: hit.page, mark: { variant: hit.variant, start: hit.start, end: hit.end } })}
                      >
                        Page {hit.label} -- {hit.snippet}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {group.truncated ? <span className="research-hint">Showing the first {MAX_HITS_PER_PDF}</span> : null}
            </li>
          ))}
          {shown >= MAX_HITS_IN_ALL ? <li className="research-hint">Showing the first {MAX_HITS_IN_ALL.toLocaleString("en-US")} matches; the search stopped there.</li> : null}
        </ul>
      ) : null}
    </section>
  );
}
