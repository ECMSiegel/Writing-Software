import type { CSSProperties } from "react";
import { SpyRail } from "../components/SpyRail";
import { Cite } from "./Cite";
import { citationGuidance } from "./citations";
import { listTitle } from "./citationStyle";
import { CaptureQuote } from "./CaptureQuote";
import { FolderSources } from "./FolderSources.tsx";
import { PdfSearchPanel } from "./pdf/PdfSearchPanel";
import { QuoteCheckPanel } from "./pdf/QuoteCheckPanel";
import { requestPdfJump, type PdfJump } from "./pdf/jump";
import type { ResearchNote } from "./types";
import { ResearchPanelContext, useResearchState, type ResearchPanelProps } from "./panel/useResearchPanel";
import { AddSource } from "./panel/AddSource";
import { PdfList } from "./panel/PdfList";
import { SourceList } from "./panel/SourceList";
import { CitationsAndNotes } from "./panel/CitationsAndNotes";
import { NotesTab } from "./panel/NotesTab";
import "./research.css";
import "../components/drag-reorder.css";
import "../components/scroll-fade.css";

export { sourceSummary } from "./citationActions";
export type { ResearchTab } from "./panel/useResearchPanel";

/** The Research panel's shell: its tabs, the rail, and the body for the chosen tab. The parts read one shared state. */
export function ResearchPanel(props: ResearchPanelProps) {
  const r = useResearchState(props);
  const { project, data, tab, setTab, hasPdfs, panel, body, rail, latest, onChange, setOpenId, entries, isApa } = r;
  const showInPdf = (holderId: string, jump: PdfJump) => {
    requestPdfJump(jump);
    r.onOpenPdf?.(holderId);
  };
  return (
    <ResearchPanelContext.Provider value={r}>
    <section
      className="research-panel stack gap-4"
      aria-label="Research workspace"
      ref={panel}
    >
      <nav className="research-tabs bar bar-wrap gap-4" aria-label="Research sections">
        {(
          [
            ["sources", "Sources"],
            ["notes", "Notes"],
            ...(project ? [["folder", "From this folder"] as const] : []),
            ...(project && hasPdfs ? [["pdfs", "PDFs"] as const] : []),
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            data-label={label} data-tab={value}
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="research-stage stack gap-0">
      {rail.items.length > 0 && (
        <div className="rail-anchor research-rail">
          <div className="rail-box research-rail-box measured-block" style={{ "--measured-height": `${rail.height}px` } as CSSProperties}>
            <SpyRail items={rail.items} label="Research" />
          </div>
        </div>
      )}
      <div className="research-body panel-body stack gap-4 has-rail" ref={body}>
      {tab === "folder" && project ? (
        <FolderSources
          project={project}
          onAdd={(source) => {
            onChange({ ...latest.current, sources: [...latest.current.sources, source] }, { label: "Add source", discrete: true });
            setTab("sources");
            setOpenId(source.id);
          }}
        />
      ) : tab === "pdfs" && project ? (
        <>
          <PdfSearchPanel project={project} onShowInPdf={showInPdf} />
          <QuoteCheckPanel project={project} onGoToFootnote={r.onGoToFootnote} onShowInPdf={showInPdf} />
        </>
      ) : tab === "sources" ? (
        <>
          <AddSource />
          <PdfList />
          <SourceList />
          {r.capturingQuote && <CaptureQuote
            sources={r.draft ? [...data.sources, r.draft] : data.sources}
            initialSourceId={r.captureSourceId}
            onCancel={() => r.setCapturingQuote(false)}
            onSave={(quote, insert) => {
              const note: ResearchNote = { id: crypto.randomUUID(), kind: "quote", text: quote.text, sourceId: quote.sourceId, locator: quote.locator };
              if (r.draft?.id === quote.sourceId) r.commitDraft();
              onChange({ ...latest.current, notes: [...latest.current.notes, note] }, { label: "Add quote", discrete: true });
              r.setCapturingQuote(false); if (insert) r.onCaptureQuote?.(note, true);
            }}
          />}
          <hr className="research-rule" />
          <details className="research-bibliography">
            <summary>{listTitle(data)}</summary>
            {entries.length ? (
              <ol>
                {entries.map((entry) =>
                  entry.heading ? (
                    <li key={entry.id} className="bibliography-heading">
                      {entry.text}
                    </li>
                  ) : (
                    <li key={entry.id}>
                      <Cite parts={entry.parts} />
                    </li>
                  ),
                )}
              </ol>
            ) : (
              <p className="research-hint">
                Sources cited in footnotes appear here.
              </p>
            )}
          </details>
        </>
      ) : (
        <NotesTab />
      )}
      <CitationsAndNotes />
      {isApa ? (
        <p className="research-help">
          Citations follow APA 7 (student paper). Instructor requirements take precedence.
        </p>
      ) : (
        <p className="research-help">
          Chicago 18 --{" "}
          <a href={citationGuidance.citation} target="_blank" rel="noreferrer">
            citation guide
          </a>
          {" "}--{" "}
          <a href={citationGuidance.layout} target="_blank" rel="noreferrer">
            Student paper layout
          </a>
        </p>
      )}
      </div>
      </div>
    </section>
    </ResearchPanelContext.Provider>
  );
}
