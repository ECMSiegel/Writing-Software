import { useEffect, useId, useRef, useState } from "react";
import type { Project } from "../../model";
import { footnotePlace, placeLine } from "../../derived/footnoteLocations";
import { sourceSummary } from "../citationActions";
import { markKind } from "../citationStyle";
import { loadDocumentText } from "./documentText";
import type { PdfJump } from "./jump";
import { findQuotations } from "./quoteFind";
import { runQuoteCheck, type QuoteCheckReport, type QuoteRow } from "./quoteCheck";
import "./pdf.css";

const STATUS: Record<string, string> = {
  exact: "Exact -- the words match",
  marked: "Matches, with your omissions or brackets",
  close: "Close, but different",
  "not-found": "Not found in this PDF. The PDF's text may be out of order, for example on two-column pages, so check the page yourself.",
  "no-text": "This PDF has no text the app can read (a scan?), so its quotations cannot be checked.",
};
const UNREADABLE = {
  "no-reader": "The PDF reader did not start, so quotations cannot be checked.",
  "cannot-read": "This PDF could not be read, so its quotations cannot be checked. The file may be damaged or locked with a password.",
  "not-stored": "This PDF is not stored in this project, so its quotations cannot be checked.",
};

const shorten = (text: string) => (text.length > 120 ? `${text.slice(0, 120)}…` : text);

function pageNote(result: QuoteRow["result"]): string {
  if (result.kind === "unreadable" || !result.pageNote || !result.found) return "";
  if (result.pageNote === "same") return "Cited page matches";
  if (result.pageNote === "not-cited") return "No page cited";
  return `Cited page ${result.citedLabel ?? ""}; the words are on page ${result.found.label}`;
}

/** The close row: the quotation with the words that differ, yours struck through and the PDF's in bold. */
function Diff({ diff }: { diff: NonNullable<Extract<QuoteRow["result"], { diff?: unknown }>["diff"]> }) {
  return (
    <p className="quote-check-diff">
      {diff.map((part, i) => (
        <span key={i}>
          {i > 0 ? " " : ""}
          {part.op === "same" ? part.mine : null}
          {part.op === "changed" || part.op === "removed" ? <del>{part.mine}</del> : null}
          {part.op === "changed" ? " " : null}
          {part.op === "changed" || part.op === "added" ? <strong>{part.pdf}</strong> : null}
        </span>
      ))}
    </p>
  );
}

export function QuoteCheckPanel({ project, onGoToFootnote, onShowInPdf }: {
  project: Project;
  onGoToFootnote?: (footnoteId: string, entryId?: string) => void;
  onShowInPdf?: (holderId: string, jump: PdfJump) => void;
}) {
  const [report, setReport] = useState<(QuoteCheckReport & { revision: number }) | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const job = useRef<AbortController | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  useEffect(() => () => job.current?.abort(), []);

  const check = async () => {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const current = projectRef.current;
    const total = new Set(findQuotations(current).quotations.map((q) => q.assetId)).size;
    setReport(null);
    setProgress({ done: 0, total });
    const result = await runQuoteCheck(current, (assetId) => loadDocumentText(current.id, assetId, { signal: controller.signal }), {
      signal: controller.signal,
      onProgress: (done) => !controller.signal.aborted && setProgress({ done, total }),
    });
    if (controller.signal.aborted) return;
    job.current = null;
    setProgress(null);
    setReport({ ...result, revision: current.revision });
  };
  const cancel = () => {
    job.current?.abort();
    job.current = null;
    setProgress(null);
  };

  const stale = report !== null && report.revision !== project.revision;
  const skipped = report?.skipped ?? 0;
  const idPrefix = useId();
  return (
    <section className="quote-check stack gap-4" aria-label="Check quotations">
      <h3 className="research-subhead">Quotations</h3>
      <div className="cluster gap-2">
        <button type="button" disabled={progress !== null} onClick={() => void check()}>Check quotations</button>
        {progress ? <button type="button" onClick={cancel}>Cancel</button> : null}
      </div>
      {progress ? <p role="status" className="research-hint">Checking {Math.min(progress.done + 1, progress.total)} of {progress.total} {progress.total === 1 ? "PDF" : "PDFs"}</p> : null}
      {stale ? <p role="status" className="research-hint">The manuscript changed since this check.</p> : null}
      {report && !stale ? (
        <>
          {report.rows.length === 0 ? <p className="research-hint">No quotations that cite a source with a PDF were found.</p> : null}
          {skipped > 0 ? <p className="research-hint">{skipped === 1 ? "1 citation was not a quotation and was skipped" : `${skipped} citations were not quotations and were skipped`}</p> : null}
          <ul className="pdf-list stack gap-2">
            {report.rows.map(({ quotation, result }, index) => {
              const found = result.kind === "unreadable" ? undefined : result.found;
              const source = (project.research?.sources ?? []).find((s) => s.id === quotation.sourceId);
              const heading = source ? `${quotation.entryTitle} -- ${sourceSummary(source)}` : quotation.entryTitle;
              const where = footnotePlace(project, quotation.footnoteId, quotation.entryId);
              const noteRecord = where ? project.research?.footnotes.find((f) => f.id === quotation.footnoteId) : undefined;
              const word = markKind(noteRecord, project.research) === "inline" ? "citation" : "note";
              const whereText = where ? placeLine(where, word) : null;
              const placeId = `${idPrefix}-place-${index}`;
              const note = pageNote(result);
              const wrongPage = result.kind !== "unreadable" && result.pageNote === "differs";
              return (
                <li key={index} className="stack gap-2" data-quote-row={quotation.footnoteId}>
                  <strong>{heading}</strong>
                  {whereText ? <span className="quiet-note" id={placeId}>{whereText}</span> : null}
                  <span className="quote-check-quote">{shorten(quotation.text)}</span>
                  {wrongPage ? (
                    <>
                      <strong>{note}</strong>
                      <span>Change the Page in the citation.</span>
                    </>
                  ) : null}
                  <span>{result.kind === "unreadable" ? UNREADABLE[result.reason] : STATUS[result.kind]}</span>
                  {result.kind === "close" && result.diff ? <Diff diff={result.diff} /> : null}
                  {(result.kind === "marked" || result.kind === "close") && result.notes.length > 0 ? <span className="research-hint">{result.notes.join(" ")}</span> : null}
                  {!wrongPage && note ? <span className="research-hint">{note}</span> : null}
                  <div className="cluster gap-2">
                    {onGoToFootnote ? <button type="button" aria-describedby={whereText ? placeId : undefined} onClick={() => onGoToFootnote(quotation.footnoteId, quotation.entryId)}>Go to citation</button> : null}
                    {found && onShowInPdf ? (
                      <button type="button" onClick={() => onShowInPdf(quotation.sourceId, { holderId: quotation.sourceId, page: found.page, mark: { variant: found.variant, start: found.start, end: found.end } })}>Show in PDF</button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </section>
  );
}
