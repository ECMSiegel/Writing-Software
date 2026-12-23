import { ChevronRight } from "lucide-react";
import { formatDate } from "../../dates";
import { Preview } from "../Cite";
import { citationParts } from "../citations";
import { citationStyleOf, inlineParts } from "../citationStyle";
import { PageCopyView } from "../PageCopyView";
import { SourceForm } from "../SourceForm";
import type { Source } from "../types";
import { renderFootnote, renderQuote } from "./NotesTab";
import { useResearchPanel } from "./useResearchPanel";

/** An open source's body: its citation previews, Cite here, saved copy, Used in and Delete source. */
export function SourceDetail({ source }: { source: Source }) {
  const r = useResearchPanel();
  const { data, isApa, apaPreview, collapsed, toggleCollapsed, project, savedCopySourceId, setSavedCopySourceId, onOpenPdf, onInsertFootnote, citeHere, setCaptureSourceId, setCapturingQuote, patchSource, notify, attachPdfWithDetails, deleteSource, inText, usedInCounts, citationCount } = r;
  const patch = (value: Partial<Source>) => patchSource(source.id, value);
  const footnotes = data.footnotes.filter((f) => f.sourceId === source.id && inText(f));
  const quotes = data.notes.filter((n) => n.sourceId === source.id);
  return (
    <div className="source-body stack gap-4" id={`${source.id}-panel`}>
      <SourceForm source={source} patch={patch} idPrefix={source.id} onError={notify} onAttachPdf={attachPdfWithDetails} onOpenPdf={onOpenPdf} citationStyle={citationStyleOf(data)}>
        <section className="citation-zone stack gap-3" aria-label="Citation">
          <h4 className="research-subhead">Citation</h4>
          <div className="citation-previews stack gap-3">
            {isApa ? <>
              <Preview
                label="In-text"
                parts={inlineParts("in-text", apaPreview) ?? []}
                collapsed={collapsed.note}
                onToggle={() => toggleCollapsed("note")}
              />
              <Preview
                label="Narrative"
                parts={inlineParts("narrative", apaPreview) ?? []}
                collapsed={collapsed.short}
                onToggle={() => toggleCollapsed("short")}
              />
              <Preview
                label="Reference"
                parts={apaPreview?.references.find((entry) => entry.id === source.id)?.parts ?? [{ text: "(…)" }]}
                collapsed={collapsed.bibliography}
                onToggle={() => toggleCollapsed("bibliography")}
              />
            </> : <>
              <Preview
                label="Note"
                parts={citationParts(source, "full")}
                collapsed={collapsed.note}
                onToggle={() => toggleCollapsed("note")}
              />
              <Preview
                label="Shortened note"
                parts={citationParts(source, "short")}
                collapsed={collapsed.short}
                onToggle={() => toggleCollapsed("short")}
              />
              <Preview
                label="Bibliography"
                parts={citationParts(source, "bibliography")}
                collapsed={collapsed.bibliography}
                onToggle={() => toggleCollapsed("bibliography")}
              />
            </>}
          </div>
          <div className="source-actions">
            <button
              type="button"
              disabled={!onInsertFootnote}
              title={onInsertFootnote ? undefined : "Open a section to cite"}
              onClick={() => citeHere(source)}
            >
              Cite here
            </button>
            <button type="button" onClick={() => { setCaptureSourceId(source.id); setCapturingQuote(true); }}>
              Add quote
            </button>
          </div>
        </section>
      </SourceForm>
      {source.snapshot && project && (
        <section className="stack gap-2" aria-label="Saved copy">
          <p className="research-hint">
            Saved copy -- {formatDate(new Date(source.snapshot.fetchedAt), true)}
          </p>
          <button
            type="button"
            aria-expanded={savedCopySourceId === source.id}
            onClick={() => setSavedCopySourceId((current) => current === source.id ? null : source.id)}
          >
            {savedCopySourceId === source.id ? "Close saved copy" : "Open saved copy"}
          </button>
          {savedCopySourceId === source.id && (
            <PageCopyView projectId={project.id} source={source} />
          )}
        </section>
      )}
      <section className="used-in stack gap-3" aria-label="Used in">
        <h4 className="research-subhead">
          <button
            type="button"
            className="research-collapse-toggle cluster gap-1"
            aria-expanded={!collapsed.usedIn}
            onClick={() => toggleCollapsed("usedIn")}
          >
            <span>Used in</span>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </h4>
        {!collapsed.usedIn && <>
          <p className="research-hint">{usedInCounts(footnotes.length, citationCount(footnotes), quotes.length)}</p>
          {quotes.length > 0 && (
            <section className="linked stack gap-3" aria-label="Quotes from this source">
              {quotes.map((note) => renderQuote(r, note))}
            </section>
          )}
          <section className="linked stack gap-3" aria-label={isApa ? "Citations of this source" : "Footnotes from this source"}>
            {footnotes.length === 0 && (
              <p className="research-hint">
                {isApa ? "No citations of this source yet. Use Cite here." : "No footnotes cite this source yet. Use Cite here."}
              </p>
            )}
            {footnotes.map((note) => renderFootnote(r, note))}
          </section>
        </>}
      </section>
      {/* RS-5: Delete source on its own line after Used in, outside its collapsible part, so it is always reachable. */}
      <div className="row"><button type="button" className="is-danger" onClick={() => deleteSource(source)}>Delete source</button></div>
    </div>
  );
}
