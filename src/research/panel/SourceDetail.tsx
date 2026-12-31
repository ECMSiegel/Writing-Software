import { FoldSection } from "../../components/FoldSection";
import { formatDate } from "../../dates";
import { referencePreview } from "../apa/references";
import { Preview } from "../Cite";
import { citationParts, type CitationPart } from "../citations";
import { citationStyleOf, inlineParts } from "../citationStyle";
import { PageCopyView } from "../PageCopyView";
import { SourceForm } from "../SourceForm";
import type { Source } from "../types";
import { renderFootnote, renderQuote } from "./NotesTab";
import { quotesAmong, useResearchPanel } from "./useResearchPanel";

/** An open source's body: its citation previews, Cite here, saved copy, Used in and Delete source. */
export function SourceDetail({ source }: { source: Source }) {
  const r = useResearchPanel();
  const { data, isApa, apaPreview, collapsed, toggleCollapsed, project, savedCopySourceId, setSavedCopySourceId, onOpenPdf, onInsertFootnote, citeHere, setCaptureSourceId, setCapturingQuote, patchSource, commitDraft, draft, notify, attachPdfWithDetails, deleteSource, inText, usedInCounts, citationCount } = r;
  const patch = (value: Partial<Source>) => patchSource(source.id, value);
  const linked = data.footnotes.filter((f) => f.sourceId === source.id);
  const footnotes = linked.filter(inText);
  // Their marks went with a deleted passage: not counted as used, but they hold the source until they are unlinked.
  const lost = linked.filter((f) => !inText(f));
  const notes = data.notes.filter((n) => n.sourceId === source.id);
  const preview = (label: string, foldKey: string, parts: CitationPart[]) =>
    <Preview label={label} parts={parts} collapsed={collapsed[foldKey]} onToggle={() => toggleCollapsed(foldKey)} />;
  return (
    <div className="source-body stack gap-4" id={`${source.id}-panel`}>
      <SourceForm source={source} patch={patch} idPrefix={source.id} onError={notify} onAttachPdf={attachPdfWithDetails} beforeAttach={() => { if (draft?.id === source.id) commitDraft(); }} onOpenPdf={onOpenPdf} citationStyle={citationStyleOf(data)}
        details={{ open: !collapsed.details, onOpenChange: () => toggleCollapsed("details") }}>
        <section className="citation-zone stack gap-3" aria-label="Citation">
          <h4 className="research-subhead">Citation</h4>
          <div className="citation-previews stack gap-3">
            {isApa ? <>
              {preview("In-text", "note", inlineParts("in-text", apaPreview) ?? [])}
              {preview("Narrative", "short", inlineParts("narrative", apaPreview) ?? [])}
              {preview("Reference", "bibliography", referencePreview(apaPreview, source.id) ?? [{ text: "(…)" }])}
            </> : <>
              {preview("Note", "note", citationParts(source, "full"))}
              {preview("Shortened note", "short", citationParts(source, "short"))}
              {preview("Bibliography", "bibliography", citationParts(source, "bibliography"))}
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
          {!onInsertFootnote && <p className="research-hint touch-reason">Open a section to cite</p>}
        </section>
      </SourceForm>
      {source.snapshot && project && (
        <section className="stack gap-2" aria-label="Saved copy">
          <p className="research-hint">
            Saved copy -- {formatDate(new Date(source.snapshot.fetchedAt), true)}
          </p>
          <div className="row">
            <button
              type="button"
              aria-expanded={savedCopySourceId === source.id}
              onClick={() => setSavedCopySourceId((current) => current === source.id ? null : source.id)}
            >
              {savedCopySourceId === source.id ? "Close saved copy" : "Open saved copy"}
            </button>
          </div>
          {savedCopySourceId === source.id && (
            <PageCopyView projectId={project.id} source={source} />
          )}
        </section>
      )}
      <section className="used-in stack gap-3" aria-label="Used in">
        <FoldSection
          id="usedIn"
          title="Used in"
          open={!collapsed.usedIn}
          onOpenChange={() => toggleCollapsed("usedIn")}
          headingLevel={3}
        >
          <div className="stack gap-3">
            <p className="research-hint">{usedInCounts(footnotes.length, citationCount(footnotes), quotesAmong(notes))}</p>
            {notes.length > 0 && (
              <section className="linked stack gap-3" aria-label="Quotes and notes from this source">
                {notes.map((note) => renderQuote(r, note))}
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
            {lost.length > 0 && (
              <section className="linked stack gap-3" aria-label="Not in the text">
                <p className="research-hint">Not in the text -- the mark was deleted. Unlink the source to be able to delete it.</p>
                {lost.map((note) => renderFootnote(r, note))}
              </section>
            )}
          </div>
        </FoldSection>
      </section>
      {/* RS-5: Delete source on its own line after Used in, outside its collapsible part, so it is always reachable. */}
      <div className="row"><button type="button" className="is-danger" onClick={() => deleteSource(source)}>Delete source</button></div>
    </div>
  );
}
