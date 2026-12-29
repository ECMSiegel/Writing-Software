import type { ReactNode } from "react";
import { Dropdown, type DropdownOption } from "../../components/Dropdown";
import { FoldSection } from "../../components/FoldSection";
import { CitationOptions, Field, Preview } from "../Cite";
import { footnoteParts } from "../citations";
import { firstWords, sourceSummary } from "../citationActions";
import { markKind } from "../citationStyle";
import type { Footnote, ResearchNote } from "../types";
import { useResearchPanel, type ResearchPanelValue } from "./useResearchPanel";

const quoteKindOptions: DropdownOption<ResearchNote["kind"]>[] = [
  { value: "quote", label: "Direct quote" },
  { value: "paraphrase", label: "Paraphrase" },
];

/** One footnote or citation row. Used by the Notes tab and by a source's "Used in" list. */
export function renderFootnote(r: ResearchPanelValue, note: Footnote, extraActions?: ReactNode) {
  const { data, isApa, citationContext, footnoteLocations, onGoToFootnote, patchFootnote } = r;
  const linked = Boolean(note.sourceId);
  const context = citationContext[note.id];
  const where = footnoteLocations?.get(note.id);
  const parts = footnoteParts(note, data, context?.form, context?.locator);
  // Under APA a note that carries a source has no Note form (Chicago's idea) and its preview is the paper's in-text citation.
  const apaLinked = isApa && linked;
  // RS-4: under APA an in-text citation is a "Citation"; a note with words of its own stays a "Footnote".
  const word = markKind(note, data) === "inline" ? "Citation" : "Footnote";
  // RS-13 (RS-D21): in a section holding more than one marker, the place line and Go to name which one this is.
  const place = where && where.count > 1 ? `${markKind(note, data) === "inline" ? "citation" : "note"} ${where.nth} of ${where.count}` : "";
  return (
    <div className="footnote-item stack gap-2" key={note.id} data-research-row={note.id} data-research-title={note.text.trim() ? `${word}: ${firstWords(note.text)}` : word}>
      <span className="field-label">
        {word}
        {note.text.trim() ? ` -- ${firstWords(note.text)}` : ""}
      </span>
      {where && (
        <div className="footnote-where cluster gap-3">
          <span className="research-hint">in {where.title}{place && ` -- ${place}`}</span>
          {onGoToFootnote && <button type="button" aria-label={place ? `Go to ${place} in ${where.title}` : undefined} onClick={() => onGoToFootnote(note.id)}>Go to</button>}
        </div>
      )}
      {!(apaLinked && markKind(note, data) === "inline") && (
        <textarea
          aria-label="Footnote text"
          data-research-id={note.id}
          rows={2}
          value={note.text}
          onFocus={() => { r.noteSession.current += 1; r.noteSessions.current.set(note.id, r.noteSession.current); }}
          onChange={(e) => patchFootnote(note.id, { text: e.target.value })}
        />
      )}
      {linked && (
        <div className="footnote-options">
          <CitationOptions
            idPrefix={note.id}
            note={note}
            form={context?.form}
            inline={markKind(note, data) === "inline"}
            isApa={isApa}
            patch={(value) => patchFootnote(note.id, value)}
          />
        </div>
      )}
      {parts.length > 0 && !apaLinked && <Preview label="Preview" parts={parts} />}
      {(linked || extraActions) && (
        <div className="item-actions">
          {linked && (
            <button
              type="button"
              onClick={() => patchFootnote(note.id, { sourceId: undefined })}
            >
              Unlink source
            </button>
          )}
          {extraActions}
        </div>
      )}
    </div>
  );
}

/** One row of a source's quotes and paraphrases, with its kind, text, page, Insert and Delete. A note of the writer's own
 * that was attached to the source stands here too, as a note: its words are not the source's, so there is no Insert. */
export function renderQuote(r: ResearchPanelValue, note: ResearchNote) {
  const { onInsertNote, patchNote, deleteNote } = r;
  const own = note.kind === "personal";
  return (
    <div className="linked-item stack gap-2" key={note.id}>
      <div className="field">
        <span className="field-label">Kind</span>
        <Dropdown<ResearchNote["kind"]>
          label="Quote or paraphrase"
          value={note.kind}
          width="100%"
          options={own ? [{ value: "personal", label: "Note" }, ...quoteKindOptions] : quoteKindOptions}
          onChange={(kind) => patchNote(note.id, { kind })}
        />
      </div>
      <textarea
        aria-label={own ? "Note" : "Quote text"}
        data-research-id={note.id}
        rows={3}
        placeholder={own ? "Write a note" : "Quoted or paraphrased text"}
        value={note.text}
        onChange={(e) => patchNote(note.id, { text: e.target.value })}
      />
      <Field
        id={`${note.id}-locator`}
        label="Page"
        value={note.locator ?? ""}
        onChange={(locator) => patchNote(note.id, { locator })}
      />
      <div className="item-actions">
        {!own && (
          <button
            type="button"
            disabled={!onInsertNote || !note.text.trim()}
            onClick={() => onInsertNote?.(note)}
          >
            Insert quote + cite
          </button>
        )}
        <button
          type="button"
          className="is-danger"
          onClick={() => deleteNote(note.id)}
        >
          {own ? "Delete note" : "Delete quote"}
        </button>
      </div>
    </div>
  );
}

/** The Notes tab: loose notes, each optionally attached to a source, then the text-only footnotes, each group under a folding heading. */
export function NotesTab() {
  const r = useResearchPanel();
  const { addNote, looseNotes, textOnly, data, onInsertFootnote, insertTextOnly, onDeleteTextOnlyFootnote, patchNote, deleteNote, collapsed, toggleCollapsed } = r;
  return (
    <>
      <div className="research-actions note-actions">
        <button type="button" onClick={addNote}>
          Add note
        </button>
      </div>
      {looseNotes.length === 0 && textOnly.length === 0 && (
        <p className="research-hint">No notes yet.</p>
      )}
      {looseNotes.length > 0 && (
        <>
          <hr className="research-rule" />
          <FoldSection id="looseNotes" title="Notes" open={!collapsed.looseNotes} onOpenChange={() => toggleCollapsed("looseNotes")}>
            <div className="note-list stack gap-5">
              {looseNotes.map((note) => (
                <div className="note-item stack gap-2" key={note.id} data-research-row={note.id} data-research-title={note.text.trim() ? `Note: ${firstWords(note.text)}` : "Note"}>
                  <div className="field">
                    <label htmlFor={`note-${note.id}-text`}>Note</label>
                    <textarea
                      id={`note-${note.id}-text`}
                      data-research-id={note.id}
                      rows={3}
                      placeholder="Write a note"
                      value={note.text}
                      onChange={(e) => patchNote(note.id, { text: e.target.value })}
                    />
                  </div>
                  <div className="note-row">
                    <div className="field note-source-field">
                      <span className="field-label">Attach to source</span>
                      <Dropdown<string>
                        label="Attach to source"
                        value={note.sourceId ?? ""}
                        width="100%"
                        options={[
                          { value: "", label: "No source" },
                          ...data.sources.map((s) => ({
                            value: s.id,
                            label: sourceSummary(s),
                          })),
                        ]}
                        onChange={(value) =>
                          patchNote(note.id, { sourceId: value || undefined })
                        }
                      />
                    </div>
                    <div className="item-actions">
                      <button
                        type="button"
                        className="is-danger"
                        onClick={() => deleteNote(note.id)}
                      >
                        Delete note
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </FoldSection>
        </>
      )}
      <hr className="research-rule" />
      <FoldSection id="textOnlyNotes" title="Text-only notes" railId="group:text-only-notes" open={!collapsed.textOnlyNotes} onOpenChange={() => toggleCollapsed("textOnlyNotes")}>
        <div className="stack gap-3">
          <div className="research-actions">
            <button
              type="button"
              disabled={!onInsertFootnote}
              title={onInsertFootnote ? undefined : "Open a section to cite"}
              onClick={insertTextOnly}
            >
              Insert footnote at cursor
            </button>
          </div>
          {textOnly.map((note) =>
            renderFootnote(
              r,
              note,
              onDeleteTextOnlyFootnote && (
                <button
                  type="button"
                  className="is-danger"
                  onClick={() => onDeleteTextOnlyFootnote(note.id)}
                >
                  Delete footnote
                </button>
              ),
            ),
          )}
        </div>
      </FoldSection>
    </>
  );
}
