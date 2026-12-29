import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useScrollFade } from "../components/scrollFade";
import { X } from "lucide-react";
import { Preview, Cite, CitationOptions } from "./Cite";
import { SourceForm } from "./SourceForm";
import { lookupPrivacy, lookupTakes } from "./lookup";
import { useLookup } from "./useLookup";
import type { ProjectRider } from "../editor/projectRider";
import type { ResearchStep } from "./panel/useResearchPanel";
import { blankSource, citeRider, draftHasText, patchFootnote, patchSource } from "./citationActions";
import { citationParts, footnoteParts } from "./citations";
import { PENDING, citationStyleOf, inlineParts, markKind, noteParts } from "./citationStyle";
import { useApaFormatted } from "./apa/useApaFormatted";
import { citeOfFootnote, previewInput } from "./apa/previewInput";
import { referencePreview } from "./apa/references";
import type { CitationContext } from "./noteForms";
import type { Footnote, ResearchData, Source } from "./types";
import "./citation-card.css";
import "../components/scroll-fade.css";

type Stage = "new" | "preview" | "cited";

/**
 * The floating citation card: one citation at a time. new (look up or enter
 * manually) -> preview (review, Cite here) -> cited (Page, Note form, Add another).
 * With footnoteId it opens straight in "cited" to edit that footnote. All citation
 * logic lives in citationActions / useLookup / SourceForm; this file only sequences it.
 */
export function CitationCard({
  data, projectId, onChange, onInsertFootnote, footnoteId, citationContext = {}, width, onOpenFullPanel, onClose, placeOf, takeKeyboard,
}: {
  data: ResearchData;
  /** The project `data` belongs to: the card can stay up while another project is opened. */
  projectId: string;
  onChange: (data: ResearchData, undo: ResearchStep) => void;
  onInsertFootnote?: (footnoteId: string, rider: ProjectRider) => boolean;
  /** The writer just asked for the card. One that turns up by itself (a wider window) leaves the keyboard where it is. */
  takeKeyboard: boolean;
  footnoteId?: string;
  citationContext?: CitationContext;
  width: number;
  onOpenFullPanel: (target: { sourceId?: string; footnoteId?: string }) => void;
  onClose: () => void;
  /** RS-9: the title of the section that holds a footnote's marker, if any. */
  placeOf?: (footnoteId: string) => string | undefined;
}) {
  const latest = useRef(data);
  latest.current = data;
  const lookup = useLookup(latest, (change) => onChange(change(latest.current), { label: "Add source", discrete: true }), projectId);
  const [asked, setStage] = useState<Stage>(footnoteId ? "cited" : "new");
  const [sourceId, setSourceId] = useState<string | undefined>();
  const [draft, setDraft] = useState<Source | null>(null);
  const [citedId, setCitedId] = useState<string | undefined>(footnoteId);
  // RS-9: the footnote this card itself just inserted by Cite here (an existing citation it opens on is not one).
  const [insertedId, setInsertedId] = useState<string | undefined>();
  const [announce, setAnnounce] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useScrollFade(body);
  const lookupInput = useRef<HTMLInputElement>(null);
  const focusAfter = useRef<"lookup" | "page" | "title" | null>(takeKeyboard ? (footnoteId ? "page" : "lookup") : null);

  const footnote = citedId ? data.footnotes.find((f) => f.id === citedId) : undefined;
  const chosen = draft && sourceId === draft.id ? draft : data.sources.find((s) => s.id === sourceId);
  // Undo can take the citation's record or its source away: the card then stands as before it was made, and Redo brings it back.
  const stage: Stage = asked === "cited" && footnote ? "cited" : asked !== "new" && chosen ? "preview" : "new";
  const source = stage === "cited" ? data.sources.find((s) => s.id === footnote?.sourceId) : chosen;

  // What was typed and a blank draft belong to the project they were started in: in another one the card starts again.
  const startedIn = useRef(projectId);
  useEffect(() => {
    if (startedIn.current === projectId) return; // at its first drawing the box keeps what the panel had typed
    startedIn.current = projectId;
    lookup.setInput("");
    if (!draft) return;
    setDraft(null); setSourceId(undefined); setStage("new");
  }, [projectId]);

  // A different footnote opens (footnote click while the card is already up): show that one.
  useEffect(() => {
    if (!footnoteId) return;
    setDraft(null);
    setCitedId(footnoteId); setStage("cited"); setAnnounce("Editing citation");
    if (takeKeyboard) focusAfter.current = "page";
    setInsertedId((id) => (id === footnoteId ? id : undefined));
  }, [footnoteId]);

  // Focus placement after each state change. Runs after render so the target exists.
  useEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    const scope = root.current;
    if (!scope) return;
    if (target === "lookup") lookupInput.current?.focus();
    else if (target === "page") requestAnimationFrame(() => scope.querySelector<HTMLElement>(`[id$="-locator"], textarea[aria-label="Footnote text"]`)?.focus());
    else scope.querySelector<HTMLElement>(`[id$="-authors"], [id$="-title"]`)?.focus();
  });

  const notify = (text: string, error = false) => { setAnnounce(""); lookup.notify(text, error); };

  const runLookup = async () => {
    setAnnounce("");
    const id = await lookup.run();
    if (!id) return;
    setSourceId(id); setStage("preview"); focusAfter.current = "title";
  };
  const enterManually = () => {
    const next = blankSource();
    setDraft(next);
    setSourceId(next.id); setStage("preview"); focusAfter.current = "title";
    notify(""); setAnnounce("Enter the details, then choose Cite here");
  };
  const citeHere = () => {
    if (!source || !onInsertFootnote) return;
    const id = crypto.randomUUID();
    if (!onInsertFootnote(id, citeRider(id, source, source === draft))) return;
    setDraft(null);
    setCitedId(id); setInsertedId(id); setStage("cited"); focusAfter.current = "page";
    setAnnounce("Citation inserted. Add a page number if needed.");
  };
  const patchCardSource = (value: Partial<Source>) => {
    if (!source) return;
    const step = { label: "Edit source", group: `source:${source.id}` };
    if (source !== draft) return onChange(patchSource(latest.current, source.id, value), step);
    const next = { ...source, ...value };
    if (!draftHasText(source, value)) return setDraft(next);
    setDraft(null);
    onChange({ ...latest.current, sources: [...latest.current.sources, next] }, step);
  };
  const patchCitation = (value: Partial<Footnote>) => {
    if (!footnote) return;
    onChange(patchFootnote(latest.current, footnote.id, value), "text" in value
      ? { label: "Edit note", group: `note:${footnote.id}` }
      : { label: "Edit citation", group: `citation:${footnote.id}` });
  };
  const addAnother = () => {
    setDraft(null);
    setStage("new"); setSourceId(undefined); setCitedId(undefined); setInsertedId(undefined);
    lookup.setInput(""); notify(""); setAnnounce("Ready for another citation"); focusAfter.current = "lookup";
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    // An open Dropdown menu takes Escape first (it also stops propagation; this guards the portal case).
    if ((event.target as Element).closest?.('[role="listbox"]') || root.current?.querySelector('[aria-expanded="true"]')) return;
    event.preventDefault(); event.stopPropagation(); onClose();
  };

  const context = citedId ? citationContext[citedId] : undefined;
  const isApa = citationStyleOf(data) === "apa";
  const inline = isApa && !!footnote && markKind(footnote, data) === "inline";
  // APA previews ask the engine about this one source alone (no paper around it, so no a/b letters).
  const apaAsk = useMemo(() => {
    if (!isApa || !source) return undefined;
    if (stage === "preview") return previewInput(source, [{ id: "preview", cite: { sourceId: source.id, locator: "", narrative: false } }]);
    if (stage === "cited" && footnote?.sourceId) return previewInput(source, [{ id: footnote.id, cite: citeOfFootnote(footnote, source.id), note: !inline }]);
    return undefined;
  }, [isApa, source, stage, footnote, inline]);
  const apaAnswer = useApaFormatted(apaAsk);
  // The last answer stays visible while the next runs (no "(…)" flicker on each keystroke in Page), but only
  // one about this very source and mark: never draw an answer that belongs to another.
  const markId = stage === "preview" ? "preview" : footnote?.id;
  const apa = apaAsk && apaAnswer && !apaAnswer.failed && markId !== undefined
    && (markId in apaAnswer.inText || markId in apaAnswer.inNote) && referencePreview(apaAnswer, source?.id)
    ? apaAnswer : undefined;
  const apaReference = referencePreview(apa, source?.id) ?? PENDING;
  const citedParts = footnote ? (isApa ? noteParts(footnote, data, undefined, undefined, apa) : footnoteParts(footnote, data, context?.form, context?.locator)) : [];
  // RS-D16: the visible status keeps to lookup progress and errors, and right after this card's own Cite here says where
  // the citation went (RS-9); the step-by-step texts are announced only.
  const place = stage === "cited" && citedId && citedId === insertedId ? placeOf?.(citedId) : undefined;
  const status = lookup.status.text || (place ? `Inserted in ${place}.` : "");
  // The dialog's name follows its heading (RS-D15): "Edit citation" once there is a citation to edit; after Add another
  // the card is an add card again.
  const heading = stage === "cited" ? "Edit citation" : "Add a citation";

  return (
    <div
      ref={root}
      className="citation-card"
      role="dialog"
      aria-label={heading}
      data-stage={stage}
      style={{ width }}
      onKeyDown={onKeyDown}
    >
      <header className="citation-card-head">
        <h2 className="citation-card-title">{heading}</h2>
        <button type="button" className="icon-button slot flush-end" aria-label="Close citation card" title="Close" onClick={onClose}><X size={16} aria-hidden="true" /></button>
      </header>
      <div className="citation-card-body" ref={body}>
        {stage === "new" && (
          <div className="citation-card-section stack gap-3">
            <div className="field">
              <label htmlFor="citation-card-lookup">{lookupTakes[1]}</label>
              <input
                id="citation-card-lookup" ref={lookupInput} type="text" value={lookup.input} disabled={lookup.busy}
                onChange={(e) => lookup.setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void runLookup(); } }}
              />
            </div>
            {import.meta.env.VITE_FOLIO_HOME === "web" && <p className="quiet-note">{lookupPrivacy}</p>}
          </div>
        )}
        {stage === "preview" && source && (
          <div className="citation-card-section stack gap-3">
            <SourceForm source={source} patch={patchCardSource} idPrefix={`card-${source.id}`} onError={notify} variant="card" citationStyle={citationStyleOf(data)} />
            <div className="citation-card-previews stack gap-3">
              {isApa ? <>
                <Preview label="In-text" parts={inlineParts("preview", apa) ?? PENDING} />
                <Preview label="Reference" parts={apaReference} />
              </> : <>
                <Preview label="Note" parts={citationParts(source, "full")} />
                <Preview label="Bibliography" parts={citationParts(source, "bibliography")} />
              </>}
            </div>
          </div>
        )}
        {stage === "cited" && footnote && (
          <div className="citation-card-section stack gap-3">
            {source && <p className="citation-card-source">{source.title.trim() || "Untitled source"}</p>}
            {footnote.sourceId ? (
              <CitationOptions idPrefix={`card-${footnote.id}`} note={footnote} form={context?.form} inline={inline} isApa={isApa} patch={patchCitation} />
            ) : (
              <div className="field">
                <label htmlFor={`card-${footnote.id}-text`}>Footnote text</label>
                <textarea id={`card-${footnote.id}-text`} aria-label="Footnote text" rows={3} value={footnote.text} onChange={(e) => patchCitation({ text: e.target.value })} />
              </div>
            )}
            {isApa && footnote.sourceId ? (
              <div className="citation-card-previews stack gap-3">
                <Preview label="In-text" parts={citedParts} />
                <Preview label="Reference" parts={apaReference} />
              </div>
            ) : citedParts.length > 0 && (
              <div className="preview"><span className="field-label">Preview</span><p className="citation-preview"><Cite parts={citedParts} /></p></div>
            )}
          </div>
        )}
      </div>
      <footer className="citation-card-foot stack gap-1">
        <p role="status" className={"citation-card-status" + (lookup.status.error ? " is-error" : "")}>{status}</p>
        <p className="visually-hidden" aria-live="polite">{announce}</p>
        {stage === "new" && (
          <div className="citation-card-actions">
            <button type="button" className="primary" disabled={lookup.busy || !lookup.input.trim()} onClick={() => void runLookup()}>Look up</button>
            <button type="button" disabled={lookup.busy} onClick={enterManually}>Enter manually</button>
          </div>
        )}
        {stage === "preview" && source && (
          <div className="citation-card-actions">
            <button type="button" className="primary" disabled={!onInsertFootnote} title={onInsertFootnote ? undefined : "Open a section to cite"} onClick={citeHere}>Cite here</button>
            <button type="button" onClick={addAnother}>Start over</button>
          </div>
        )}
        {stage === "preview" && source && !onInsertFootnote && <p className="research-hint touch-reason">Open a section to cite</p>}
        {stage === "cited" && footnote && (
          <div className="citation-card-actions">
            <button type="button" onClick={addAnother}>Add another</button>
            <button type="button" onClick={onClose}>Done</button>
          </div>
        )}
        <button type="button" className="citation-card-link" onClick={() => onOpenFullPanel({ sourceId: source === draft ? undefined : source?.id, footnoteId: stage === "cited" ? citedId : undefined })}>Open full research panel</button>
      </footer>
    </div>
  );
}
