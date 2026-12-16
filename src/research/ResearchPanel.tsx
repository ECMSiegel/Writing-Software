import { FilePicker } from "../components/controls/FilePicker";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { SpyRail } from "../components/SpyRail";
import { useResearchRail } from "./useResearchRail";
import { formatDate } from "../dates";
import type { Project } from "../model";
import { useLookup } from "./useLookup";
import { PdfSearchPanel } from "./pdf/PdfSearchPanel";
import { QuoteCheckPanel } from "./pdf/QuoteCheckPanel";
import { requestPdfJump, type PdfJump } from "./pdf/jump";
import { Cite, Field, Preview } from "./Cite";
import { firstWords, kindLabels, sourceSummary, addCitation, addManualSource, patchResearchNote, patchSource as patchSourceData, patchFootnote as patchFootnoteData, removeSource } from "./citationActions";
export { sourceSummary } from "./citationActions";
import { ChevronRight } from "lucide-react";
import { Dropdown, type DropdownOption } from "../components/Dropdown";
import { keyboardMove } from "../components/dragReorder";
import { useDragReorder } from "../components/useDragReorder";
import {
  bibliography,
  citationGuidance,
  citationParts,
  footnoteParts,
} from "./citations";
import type { BibliographyItem } from "./bibliography";
import { citationStyleOf, inlineParts, listTitle, markKind } from "./citationStyle";
import { useApaFormatted } from "./apa/useApaFormatted";
import { previewInput } from "./apa/previewInput";
import { SourceForm, acceptPdf } from "./SourceForm";
import { parseCslJson, type CslImportResult } from "./cslImport";
import { parseBibtex } from "./bibtexImport";
import { parseRis } from "./risImport";
import { parseEndnoteXml } from "./endnoteImport";
import { parseEnw } from "./enwImport";
import { lookupIdentifier } from "./lookup";
import { pdfDetails } from "./pdfDetails";
// The explicit .tsx keeps this from resolving to the lower-case helper folderSources.ts beside it (same as Outline.tsx in ProjectLibrary.tsx).
import { FolderSources } from "./FolderSources.tsx";
import { PageCopyView } from "./PageCopyView";
import { pollZoteroUpdates, refreshFromZotero, zoteroStatusText } from "./zotero";
import { CaptureQuote } from "./CaptureQuote";
import { MAX_MANUSCRIPT_BYTES } from "../import/manuscript";
import type { CitationPolicy, NoteForm } from "./types";
import type { CitationContext } from "./noteForms";
import {
  type Footnote,
  type ResearchData,
  type ResearchNote,
  type Source,
} from "./types";
import "./research.css";
import "../components/drag-reorder.css";
import "../components/scroll-fade.css";
import { watchScrollFade } from "../components/scrollFade";
import { readCollapsed, writeCollapsed, type ResearchCollapseState } from "./collapsePreferences";
import { useSourceIdentity, type SourceIdentity } from "./useSourceIdentity";
import type { FootnoteLocation } from "../derived/footnoteLocations";
import { SourceTitleTip } from "./SourceTitleTip";

export type ResearchTab = "sources" | "notes" | "folder" | "pdfs";
const emptyResearchData: ResearchData = { sources: [], notes: [], footnotes: [] };
const ZOTERO_HINT = "In Zotero, enable the local API in Settings > Advanced before refreshing.";

const quoteKindOptions: DropdownOption<ResearchNote["kind"]>[] = [
  { value: "quote", label: "Direct quote" },
  { value: "paraphrase", label: "Paraphrase" },
];

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;
const LOOKUP_PRIVACY =
  "Look up sends only this identifier to Crossref, Open Library, or the website.";

export function ResearchPanel({
  data = emptyResearchData,
  onChange,
  onInsertFootnote,
  onInsertNote,
  initialTab = "sources",
  focusFootnoteId,
  focusSourceId,
  citationContext = {},
  onImportCsl,
  onCaptureQuote,
  bibliography: bibliographyProp,
  onAttachPdf,
  onUploadPdf,
  onOpenPdf,
  footnoteLocations,
  onGoToFootnote,
  onFlush,
  onDeleteTextOnlyFootnote,
  onReorderSources,
  project,
  onIdentity,
}: {
  data?: ResearchData;
  /** `undo`, when given, makes the change one step of the project's Undo (a note's typing: FX-7). */
  onChange: (data: ResearchData, undo?: { label: string; group: string }) => void;
  onInsertFootnote?: (id: string) => void;
  onInsertNote?: (note: ResearchNote) => void;
  initialTab?: ResearchTab | "footnotes";
  /** Opens Sources at the footnote's source and focuses its text. */
  focusFootnoteId?: string;
  /** Opens Sources with this source expanded and scrolled into view. */
  focusSourceId?: string;
  citationContext?: CitationContext;
  onImportCsl?: (result: CslImportResult) => void;
  onCaptureQuote?: (note: ResearchNote, insert: boolean) => void;
  bibliography?: BibliographyItem[];
  onAttachPdf?: (sourceId: string, file: File) => Promise<void>;
  /** Stores a PDF in Research without a source. */
  onUploadPdf?: (file: File) => Promise<void>;
  onOpenPdf?: (sourceId: string) => void;
  footnoteLocations?: ReadonlyMap<string, FootnoteLocation>;
  onGoToFootnote?: (footnoteId: string) => void;
  /** Waits until the project is saved (the save queue's flush); a website's page copy is only kept after that. */
  onFlush?: () => Promise<void>;
  /** Asks, then deletes a text-only footnote with its marker in the document. */
  onDeleteTextOnlyFootnote?: (footnoteId: string) => void;
  onReorderSources?: (id: string, toIndex: number) => void;
  /** Supplied by the app when this panel can show read-only sibling sources and saved page copies. */
  project?: Project;
  /** RS-12: the open source's name while its row is scrolled out above the body (null otherwise), for the header. */
  onIdentity?: (identity: SourceIdentity | null) => void;
}) {
  const [tab, setTab] = useState<ResearchTab>(
    initialTab === "notes" ? "notes" : "sources",
  );
  const showInPdf = (holderId: string, jump: PdfJump) => {
    requestPdfJump(jump);
    onOpenPdf?.(holderId);
  };
  const hasPdfs = data.sources.some((source) => source.pdf) || (data.pdfs ?? []).length > 0;
  useEffect(() => {
    if (tab === "pdfs" && !hasPdfs) setTab("sources");
  }, [tab, hasPdfs]);
  const [collapsed, setCollapsed] = useState<ResearchCollapseState>(() => {
    try {
      return readCollapsed(window.localStorage);
    } catch {
      return { note: false, short: false, bibliography: false, usedIn: false };
    }
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const isApa = citationStyleOf(data) === "apa";
  // APA: the open source's In-text, Narrative and Reference previews come from the engine, asked about that source alone.
  const openSource = openId ? data.sources.find((source) => source.id === openId) : undefined;
  const apaAsk = useMemo(() => {
    if (!isApa || !openSource) return undefined;
    const cite = { sourceId: openSource.id, locator: "" };
    return previewInput(openSource, [
      { id: "in-text", cite: { ...cite, narrative: false } },
      { id: "narrative", cite: { ...cite, narrative: true } },
    ]);
  }, [isApa, openSource]);
  const apaAnswer = useApaFormatted(apaAsk);
  // The last answer stays up while the next runs, but never one about another source.
  const apaPreview = apaAnswer && !apaAnswer.failed && openSource && "in-text" in apaAnswer.inText
    && apaAnswer.references.some((entry) => entry.id === openSource.id) ? apaAnswer : undefined;
  const [savedCopySourceId, setSavedCopySourceId] = useState<string | null>(null);
  const [doiOffer, setDoiOffer] = useState<{ sourceId: string; doi: string; text: string } | null>(null);
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  // A note box's editing session: counted up each time a box gains focus, so its typing is one Undo
  // step per note and per session (two notes typed in one after the other stay two steps).
  const noteSession = useRef(0);
  const noteSessions = useRef(new Map<string, number>());
  const [captureSourceId, setCaptureSourceId] = useState<string | undefined>();
  const [capturingQuote, setCapturingQuote] = useState(false);
  const lookupTipId = useId();
  const zoteroTipId = useId();
  const [zoteroTipShown, setZoteroTipShown] = useState(false);
  const [lookupTipShown, setLookupTipShown] = useState(false);
  const [zoteroConnected, setZoteroConnected] = useState(false);
  const [zoteroLoading, setZoteroLoading] = useState(false);
  const [zoteroMessage, setZoteroMessage] = useState<string>("");
  const zoteroVersion = data.zoteroVersion;
  const [sourceAnnouncement, setSourceAnnouncement] = useState("");
  const importFile = useRef<HTMLInputElement>(null);
  const pdfFile = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const identity = useSourceIdentity({ body, tab, source: openSource });
  // Reported when that one object changes (it is kept the same while nothing about it changes), and null on unmount.
  useEffect(() => {
    onIdentity?.(identity);
    return () => onIdentity?.(null);
  }, [identity]); // eslint-disable-line react-hooks/exhaustive-deps
  const sourceAnnouncementFrame = useRef(0);
  const pendingSourceFocus = useRef<string | null>(null);
  // Only `.research-body` scrolls (the title, tabs and close button stay fixed above it), so the fade goes on that.
  useEffect(() => {
    const scroller = body.current;
    return scroller ? watchScrollFade(scroller) : undefined;
  }, []);
  const latest = useRef(data);
  latest.current = data;
  // Reads Zotero once: only what changed since the stored version, or everything (which also finds removed items).
  const refreshZotero = async (full: boolean) => {
    setZoteroLoading(true);
    setZoteroMessage("Reading Zotero…");
    try {
      const { result, zotero } = await refreshFromZotero(latest.current.sources, { since: latest.current.zoteroVersion, full });
      setZoteroMessage(zoteroStatusText(zotero));
      if (result && onImportCsl) onImportCsl(result);
    } catch (err) {
      setZoteroMessage(err instanceof Error ? err.message : "Failed to refresh from Zotero.");
    }
    setZoteroLoading(false);
  };
  // While connected, look for changes in the background; nothing is applied until the writer refreshes.
  useEffect(() => {
    if (!zoteroConnected) return;
    const abort = new AbortController();
    void pollZoteroUpdates({
      resource: "users/0/items", since: zoteroVersion, signal: abort.signal,
      onUpdate: () => setZoteroMessage("Zotero has changes -- choose Refresh from Zotero to review them."),
    });
    return () => abort.abort();
  }, [zoteroConnected, zoteroVersion, project?.id]);
  const sourceIds = data.sources.map((source) => source.id);
  // RS-2: a rail line opens its source (set, never toggled, so another open source closes as on a row click);
  // footnote, note and group lines only scroll.
  const rail = useResearchRail(body, (id) => { if (sourceIds.includes(id)) setOpenId(id); });
  const sourceDrag = useDragReorder({
    items: data.sources,
    onReorder: (from, to) => {
      const source = data.sources[from];
      if (source) onReorderSources?.(source.id, to);
    },
  });
  const lookup = useLookup(latest, onChange, project?.id, onFlush);
  const { input, setInput, busy, status, notify, run: runLookup } = lookup;

  useEffect(() => {
    if (!focusFootnoteId) return;
    const note = latest.current.footnotes.find((f) => f.id === focusFootnoteId);
    setTab("sources");
    setOpenId(note?.sourceId ?? null);
    setPendingFocus(focusFootnoteId);
  }, [focusFootnoteId]);

  useEffect(() => {
    if (!focusSourceId) return;
    setTab("sources");
    setOpenId(focusSourceId);
  }, [focusSourceId]);

  useEffect(() => {
    if (!focusSourceId || openId !== focusSourceId || tab !== "sources") return;
    panel.current
      ?.querySelector(`#${CSS.escape(focusSourceId + "-panel")}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [focusSourceId, openId, tab]);

  useEffect(() => {
    if (!pendingFocus) return;
    const field = panel.current?.querySelector<HTMLTextAreaElement>(
      `[data-research-id="${CSS.escape(pendingFocus)}"]`,
    );
    if (!field) {
      const row = panel.current?.querySelector(`[data-research-row="${CSS.escape(pendingFocus)}"]`);
      if (row) setPendingFocus(null);
      return;
    }
    field.scrollIntoView({ block: "nearest" });
    field.focus();
    setPendingFocus(null);
  }, [pendingFocus, tab, openId, data, footnoteLocations]);

  useEffect(() => {
    const id = pendingSourceFocus.current;
    if (!id) return;
    pendingSourceFocus.current = null;
    panel.current
      ?.querySelector<HTMLButtonElement>(`button.source-toggle.row[aria-controls="${CSS.escape(id + "-panel")}"]`)
      ?.focus();
  });

  useEffect(() => () => cancelAnimationFrame(sourceAnnouncementFrame.current), []);


  const patchSource = (id: string, patch: Partial<Source>) => onChange(patchSourceData(data, id, patch));
  const patchNote = (id: string, patch: Partial<ResearchNote>) => onChange(patchResearchNote(data, id, patch));
  const patchFootnote = (id: string, patch: Partial<Footnote>) =>
    "text" in patch
      ? onChange(patchFootnoteData(data, id, patch), { label: "Edit note", group: `note:${id}:${noteSessions.current.get(id) ?? 0}` })
      : onChange(patchFootnoteData(data, id, patch));
  const deleteNote = (id: string) => onChange({ ...data, notes: data.notes.filter((n) => n.id !== id) });

  const toggleCollapsed = (key: keyof ResearchCollapseState) => {
    const next = { ...collapsed, [key]: !collapsed[key] };
    setCollapsed(next);
    try {
      writeCollapsed(window.localStorage, next);
    } catch {
      // Storage can be unavailable; the preference still works for this session.
    }
  };

  const announceSourceMove = (text: string) => {
    cancelAnimationFrame(sourceAnnouncementFrame.current);
    setSourceAnnouncement("");
    sourceAnnouncementFrame.current = requestAnimationFrame(() => setSourceAnnouncement(text));
  };

  const moveSourceBy = (direction: -1 | 1, id: string, title: string) => {
    if (!onReorderSources) return;
    const index = sourceIds.indexOf(id);
    const nextId = sourceIds[index + direction];
    if (nextId === undefined) {
      announceSourceMove(`${title} is already ${direction < 0 ? "first" : "last"}`);
      return;
    }
    const to = sourceIds.indexOf(nextId);
    onReorderSources(id, to);
    pendingSourceFocus.current = id;
    announceSourceMove(`Moved ${title} to position ${to + 1} of ${sourceIds.length}`);
  };

  const lookupSource = async () => {
    const id = await runLookup();
    if (id) setOpenId(id);
  };

  const attachPdfWithDetails = async (sourceId: string, file: File) => {
    let details: Awaited<ReturnType<typeof pdfDetails>> = {};
    try {
      details = await pdfDetails(new Uint8Array(await file.arrayBuffer()));
    } catch {
      // Attaching a readable PDF does not depend on optional metadata being readable.
    }
    const source = latest.current.sources.find((item) => item.id === sourceId);
    if (!source) {
      await onAttachPdf?.(sourceId, file);
      return;
    }
    const patch: Partial<Source> = {};
    if (!source.title.trim() && details.title) patch.title = details.title;
    if (!source.authors.some((author) => author.trim()) && details.authors?.length)
      patch.authors = details.authors;
    if (!source.doi && details.doi) {
      patch.doi = details.doi;
    }
    // pdfDetails deliberately reads a publication date, never the file creation date.
    if (!source.year && details.year) patch.year = details.year;
    // A panel that closed while the PDF was read holds an old copy of the research: it writes nothing.
    if (Object.keys(patch).length && lookup.mounted.current) {
      onChange(patchSourceData(latest.current, sourceId, patch));
      const text = details.doi
        ? "PDF details added. Review them or look up the DOI to fill empty fields."
        : "PDF details added. Review them before citing.";
      notify(text);
      setDoiOffer(details.doi ? { sourceId, doi: details.doi, text } : null);
    }
    // Apply source metadata first so the app's async attachment mutation builds on it.
    await onAttachPdf?.(sourceId, file);
  };

  const lookupDoiForSource = async (offer: { sourceId: string; doi: string }) => {
    setDoiOffer(null);
    notify("Looking up...");
    try {
      const found = (await lookupIdentifier(offer.doi)).source;
      const source = latest.current.sources.find((item) => item.id === offer.sourceId);
      if (!source || !lookup.mounted.current) return;
      // Only fields that are still empty: whatever the user typed or the PDF supplied stays.
      const patch: Partial<Source> = {};
      for (const key of ["title", "publisher", "year", "journal", "volume", "issue", "pages", "url", "container", "publishedDate", "lookupNote"] as const) {
        if (!source[key]?.toString().trim() && found[key]) patch[key] = found[key];
      }
      if (!source.authors.some((author) => author.trim()) && found.authors.length) patch.authors = found.authors;
      if (Object.keys(patch).length) onChange(patchSourceData(latest.current, offer.sourceId, patch));
      notify(Object.keys(patch).length ? "Filled the empty fields -- review the details" : "Nothing new to fill -- every field already has a value");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Lookup failed", true);
    }
  };

  const addManual = () => {
    const { data: next, id } = addManualSource(data);
    onChange(next); setOpenId(id); notify("");
  };

  const deleteSource = (source: Source) => {
    const result = removeSource(data, source.id);
    if ("error" in result) { notify(result.error, true); return; }
    onChange(result.data); setOpenId(null); notify("");
  };

  const citeHere = (source: Source) => {
    const { data: next, footnoteId: id } = addCitation(data, source.id);
    onChange(next); onInsertFootnote?.(id); setPendingFocus(id);
  };

  const insertTextOnly = () => {
    const { data: next, footnoteId: id } = addCitation(data, undefined);
    onChange(next); onInsertFootnote?.(id); setPendingFocus(id);
  };

  const addNote = () => {
    const id = crypto.randomUUID();
    onChange({ ...data, notes: [...data.notes, { id, kind: "personal", text: "" }] });
    setPendingFocus(id);
  };

  // A citation taken back (Undo) leaves its record without a mark; Redo brings the mark back with the same id, so the record is kept but not listed or counted.
  const inText = (f: Footnote) => !footnoteLocations || footnoteLocations.has(f.id);

  // RS-4 (RS-D7): under APA an in-text citation counts as a citation and a note with words as a footnote (shown
  // only when there is one); Chicago reads as before.
  const citationCount = (notes: Footnote[]) => (isApa ? notes.filter((note) => markKind(note, data) === "inline").length : 0);
  const usedInCounts = (all: number, citations: number, quotes: number) =>
    isApa
      ? [plural(citations, "citation"), ...(all > citations ? [plural(all - citations, "footnote")] : []), plural(quotes, "quote")].join(", ")
      : `${plural(all, "footnote")}, ${plural(quotes, "quote")}`;
  const renderFootnote = (note: Footnote, extraActions?: ReactNode) => {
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
            onFocus={() => { noteSession.current += 1; noteSessions.current.set(note.id, noteSession.current); }}
            onChange={(e) => patchFootnote(note.id, { text: e.target.value })}
          />
        )}
        {linked && (
          <div className="footnote-options">
            <Field
              id={`${note.id}-locator`}
              label="Page"
              value={note.locator ?? ""}
              onChange={(locator) => patchFootnote(note.id, { locator })}
            />
            {markKind(note, data) === "inline" && (
              <label className="check cluster gap-2">
                <input type="checkbox" checked={note.narrative === true} onChange={(event) => patchFootnote(note.id, { narrative: event.target.checked ? true : undefined })} />
                Narrative (Author (year))
              </label>
            )}
            {!apaLinked && <div className="field">
              <span className="field-label">Note form</span>
              <Dropdown<NoteForm>
                label="Note form"
                value={note.form ?? (note.shortened ? "short" : "auto")}
                width="100%"
                options={[
                  { value: "auto", label: `Automatic (${context?.form === "ibid" ? "Ibid." : context?.form ?? "full"})` },
                  { value: "full", label: "Always full" },
                  { value: "short", label: "Always short" },
                ]}
                onChange={(form) => {
                  patchFootnote(note.id, { form, shortened: undefined });
                }}
              />
            </div>}
          </div>
        )}
        {parts.length > 0 && !apaLinked && (
          <div className="cite-preview">
            <span className="field-label">Preview</span>
            <p className="citation-preview">
              <Cite parts={parts} />
            </p>
          </div>
        )}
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
  };

  const renderQuote = (note: ResearchNote) => (
    <div className="linked-item stack gap-2" key={note.id}>
      <div className="field">
        <span className="field-label">Kind</span>
        <Dropdown<ResearchNote["kind"]>
          label="Quote or paraphrase"
          value={note.kind}
          width="100%"
          options={quoteKindOptions}
          onChange={(kind) => patchNote(note.id, { kind })}
        />
      </div>
      <textarea
        aria-label="Quote text"
        data-research-id={note.id}
        rows={3}
        placeholder="Quoted or paraphrased text"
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
        <button
          type="button"
          disabled={!onInsertNote || !note.text.trim()}
          onClick={() => onInsertNote?.(note)}
        >
          Insert quote + cite
        </button>
        <button
          type="button"
          className="is-danger"
          onClick={() => deleteNote(note.id)}
        >
          Delete quote
        </button>
      </div>
    </div>
  );

  const renderSource = (source: Source) => {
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
                {quotes.map(renderQuote)}
              </section>
            )}
            <section className="linked stack gap-3" aria-label={isApa ? "Citations of this source" : "Footnotes from this source"}>
              {footnotes.length === 0 && (
                <p className="research-hint">
                  {isApa ? "No citations of this source yet. Use Cite here." : "No footnotes cite this source yet. Use Cite here."}
                </p>
              )}
              {footnotes.map((note) => renderFootnote(note))}
            </section>
          </>}
        </section>
        {/* RS-5: Delete source on its own line after Used in, outside its collapsible part, so it is always reachable. */}
        <div className="row"><button type="button" className="is-danger" onClick={() => deleteSource(source)}>Delete source</button></div>
      </div>
    );
  };

  const sourceNotes = (source: Source) => {
    const linked = data.footnotes.filter((f) => f.sourceId === source.id && inText(f));
    return { footnotes: linked.length, citations: citationCount(linked), quotes: data.notes.filter((n) => n.sourceId === source.id).length };
  };
  const textOnly = data.footnotes.filter((f) => !f.sourceId);
  const looseNotes = data.notes.filter((n) => !n.sourceId);
  const cited = data.sources.filter((s) =>
    data.footnotes.some((f) => f.sourceId === s.id),
  );
  const entries: BibliographyItem[] =
    bibliographyProp ?? bibliography({ ...data, sources: cited });

  return (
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
            data-label={label}
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="research-stage stack gap-0">
      {rail.items.length > 0 && (
        <div className="research-rail">
          <div className="research-rail-box" style={{ height: rail.height }}>
            <SpyRail items={rail.items} label="Research" />
          </div>
        </div>
      )}
      <div className="research-body stack gap-4 has-rail" ref={body}>
      {tab === "folder" && project ? (
        <FolderSources
          project={project}
          onAdd={(source) => {
            onChange({ ...latest.current, sources: [...latest.current.sources, source] });
            setTab("sources");
            setOpenId(source.id);
          }}
        />
      ) : tab === "pdfs" && project ? (
        <>
          <PdfSearchPanel project={project} onShowInPdf={showInPdf} />
          <QuoteCheckPanel project={project} onGoToFootnote={onGoToFootnote} onShowInPdf={showInPdf} />
        </>
      ) : tab === "sources" ? (
        <>
          <FilePicker
            inputRef={importFile}
            accept=".json,application/json,.bib,.bibtex,text/x-bibtex,.ris,.enw,.xml,application/xml,text/xml"
            label="Zotero CSL JSON file, BibTeX, RIS or EndNote file"
            onFiles={async ([file]) => {
              if (!file) return;
              try {
                if (file.size > MAX_MANUSCRIPT_BYTES) throw new Error("Choose a file no larger than 5 MB.");
                const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
                const lowerName = file.name.toLowerCase();
                const isBib = lowerName.endsWith(".bib") || lowerName.endsWith(".bibtex");
                const isJson = lowerName.endsWith(".json");
                const isRis = lowerName.endsWith(".ris");
                const isEndnote = lowerName.endsWith(".enw") || lowerName.endsWith(".xml");
                const isTagged = lowerName.endsWith(".enw") && !text.replace(/^\uFEFF/, "").trimStart().startsWith("<");
                if (isBib) {
                  const result = parseBibtex(text, latest.current.sources);
                  Object.assign(result, { format: "bibtex" });
                  if (onImportCsl) onImportCsl(result);
                } else if (isRis) {
                  const result = parseRis(text, latest.current.sources);
                  Object.assign(result, { format: "ris" });
                  if (onImportCsl) onImportCsl(result);
                } else if (isEndnote) {
                  const result = isTagged ? parseEnw(text, latest.current.sources) : parseEndnoteXml(text, latest.current.sources);
                  Object.assign(result, { format: "endnote" });
                  if (onImportCsl) onImportCsl(result);
                } else if (isJson) {
                  const result = parseCslJson(text, latest.current.sources);
                  Object.assign(result, { format: "csl" });
                  if (onImportCsl) onImportCsl(result);
                } else {
                  notify("Choose a .json, .bib, .bibtex, .ris, .enw or .xml file.", true);
                }
              } catch (error) {
                const lowerName = file.name.toLowerCase();
                const isBib = lowerName.endsWith(".bib") || lowerName.endsWith(".bibtex");
                notify(
                  error instanceof Error
                    ? error.message
                    : isBib
                      ? "Could not read this BibTeX file."
                      : "Could not read this CSL JSON file.",
                  true,
                );
              }
            }}
          >{() => null}</FilePicker>
          <div className="research-add stack gap-2">
            <div className="research-lookup" style={{ position: "relative" }}>
              <input
                type="text"
                aria-label="DOI, ISBN, or web address"
                placeholder="Paste a DOI, ISBN, or web address"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void lookupSource();
                  }
                }}
              />
              <button
                type="button"
                className="button-primary"
                disabled={busy || !input.trim()}
                onClick={() => void lookupSource()}
                title={LOOKUP_PRIVACY}
                aria-describedby={lookupTipId}
                onFocus={() => setLookupTipShown(true)}
                onBlur={() => setLookupTipShown(false)}
              >
                Look up
              </button>
              <span
                id={lookupTipId}
                role="tooltip"
                className="lookup-tip"
                data-shown={lookupTipShown ? "true" : undefined}
              >
                {LOOKUP_PRIVACY}
              </span>
            </div>
            <p className="research-hint">Lookup needs an internet connection -- everything else works offline.</p>
            {/* RS-6: while a source is open these links are quiet (text colour), so its Cite here is the accent action. */}
            <div className={"research-actions research-actions-grid" + (openId ? " is-quiet" : "")}>
              <button type="button" onClick={() => { setCaptureSourceId(undefined); setCapturingQuote(true); }}>
                Capture quote
              </button>
              <button type="button" onClick={addManual}>
                Enter manually
              </button>
              <button type="button" onClick={() => pdfFile.current?.click()}>
                Upload PDF
              </button>
              <button type="button" onClick={() => importFile.current?.click()}>
                Import file
              </button>
            </div>
            <FilePicker
              inputRef={pdfFile}
              accept=".pdf,application/pdf"
              label="PDF file"
              onFiles={([file]) => {
                if (!file) return;
                const reason = acceptPdf({ name: file.name, size: file.size, type: file.type });
                if (reason) return notify(reason, true);
                notify("");
                void onUploadPdf?.(file);
              }}
            >{() => null}</FilePicker>
            <div className={"zotero-refresh-section" + (openId ? " is-quiet" : "")} style={{ marginTop: 8, position: "relative" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {!zoteroConnected ? (
                  <button
                    type="button"
                    title={ZOTERO_HINT}
                    aria-describedby={zoteroTipId}
                    onFocus={() => setZoteroTipShown(true)}
                    onBlur={() => setZoteroTipShown(false)}
                    onClick={() => {
                      setZoteroConnected(true);
                      setZoteroMessage("Local Zotero refresh enabled -- not yet contacted.");
                    }}
                  >
                    Connect local Zotero
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={zoteroLoading}
                      onClick={() => void refreshZotero(false)}
                    >
                      {zoteroLoading ? "Refreshing…" : "Refresh from Zotero"}
                    </button>
                    <button type="button" disabled={zoteroLoading} onClick={() => void refreshZotero(true)}>Refresh everything</button>
                    <button
                      type="button"
                      disabled={zoteroLoading}
                      onClick={() => {
                        setZoteroConnected(false);
                        setZoteroMessage("Disconnected from local Zotero.");
                      }}
                    >
                      Disconnect
                    </button>
                  </>
                )}
                <span
                  role="status"
                  className="zotero-status"
                  style={{ fontSize: "var(--type-small)", color: "var(--muted)" }}
                >
                  {zoteroMessage || (!zoteroConnected ? "Zotero refresh: disabled" : "Local Zotero refresh enabled -- not yet contacted.")}
                </span>
              </div>
              <span
                id={zoteroTipId}
                role="tooltip"
                className="lookup-tip"
                data-shown={zoteroTipShown ? "true" : undefined}
              >
                {ZOTERO_HINT}
              </span>
            </div>
          </div>
          {(data.sources.length > 0 || (data.pdfs ?? []).length > 0) && <hr className="research-rule" />}
          <p
            role="status"
            className={"research-status" + (status.error ? " is-error" : "")}
          >
            {status.text}
            {doiOffer && doiOffer.text === status.text && (
              <>
                {" "}
                <button type="button" onClick={() => void lookupDoiForSource(doiOffer)}>
                  Look up DOI
                </button>
              </>
            )}
          </p>
          {(data.pdfs ?? []).length > 0 && (
            <section className="research-pdfs stack gap-2">
              <h3 className="research-subhead">PDFs</h3>
              <ul className="pdf-list stack gap-2" aria-label="PDFs">
                {(data.pdfs ?? []).map((pdf) => (
                  <li className="pdf-item stack gap-1" key={pdf.id}>
                    <span className="source-pdf-name">{pdf.name}</span>
                    <span className="item-actions">
                      <button type="button" onClick={() => onOpenPdf?.(pdf.id)}>Open beside</button>
                      <button
                        type="button"
                        className="is-danger"
                        onClick={() => onChange({ ...data, pdfs: (data.pdfs ?? []).filter((p) => p.id !== pdf.id) })}
                      >
                        Remove PDF
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <ul className="source-list">
            {data.sources.map((source, index) => {
              const open = openId === source.id;
              const counts = sourceNotes(source);
              const drag = sourceDrag.rowProps(index);
              return (
                <li
                  className="source-item"
                  key={source.id}
                  data-research-row={source.id}
                  data-research-title={sourceSummary(source)}
                  {...drag}
                  onPointerDown={(event) => {
                    const target = event.target;
                    if (!onReorderSources || !(target instanceof Element) || !target.closest("button.source-toggle.row[aria-controls]")) return;
                    drag.onPointerDown(event);
                  }}
                >
                  <SourceTitleTip label={sourceSummary(source)}>
                  <button
                    type="button"
                    className="source-toggle row"
                    aria-expanded={open}
                    aria-controls={`${source.id}-panel`}
                    onClick={() => setOpenId(open ? null : source.id)}
                    onKeyDown={(event) => {
                      const direction = keyboardMove(event);
                      if (!direction || !onReorderSources) return;
                      event.preventDefault();
                      moveSourceBy(direction, source.id, sourceSummary(source));
                    }}
                  >
                    <span className="source-text">
                      <span className="source-title">
                        {sourceSummary(source)}
                      </span>
                      <small>
                        {kindLabels[source.kind]} --{" "}
                        {usedInCounts(counts.footnotes, counts.citations, counts.quotes)}
                        {source.notInZotero && <> -- <span className="source-not-in-zotero">No longer in Zotero</span></>}
                      </small>
                    </span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                  </SourceTitleTip>
                  {open && renderSource(source)}
                </li>
              );
            })}
          </ul>
          <div className="visually-hidden source-reorder-status" role="status" aria-live="polite">
            {sourceAnnouncement}
          </div>
          {!isApa && (
            <details className="citation-rules">
              <summary>Citation rules</summary>
              {!data.citationPolicy && (
                <label className="check cluster gap-2">
                  <input
                    type="checkbox"
                    checked={data.autoShortNotes ?? false}
                    onChange={(event) => onChange({ ...data, autoShortNotes: event.target.checked })}
                  />
                  Shorten repeat citations automatically
                </label>
              )}
              <label className="check cluster gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(data.citationPolicy)}
                  onChange={(event) => {
                    const { citationPolicy: _removed, ...rest } = data;
                    onChange(event.target.checked ? { ...rest, citationPolicy: { scope: "manuscript", repeats: "short" } } : rest);
                  }}
                />
                Use repeat citation rules
              </label>
              {data.citationPolicy && (
                <div className="repeat-rules stack gap-3">
                  <div className="field">
                    <span className="field-label">Full citation again</span>
                    <Dropdown<CitationPolicy["scope"]>
                      label="Full citation again"
                      value={data.citationPolicy.scope}
                      width="100%"
                      options={[
                        { value: "manuscript", label: "Never -- once per manuscript" },
                        { value: "section", label: "In each section (one manuscript entry)" },
                      ]}
                      onChange={(scope) => onChange({ ...data, citationPolicy: { ...data.citationPolicy!, scope } })}
                    />
                  </div>
                  <div className="field">
                    <span className="field-label">Back-to-back repeat</span>
                    <Dropdown<CitationPolicy["repeats"]>
                      label="Back-to-back repeat"
                      value={data.citationPolicy.repeats}
                      width="100%"
                      options={[
                        { value: "short", label: "Short note" },
                        { value: "ibid", label: "Ibid." },
                      ]}
                      onChange={(repeats) => onChange({ ...data, citationPolicy: { ...data.citationPolicy!, repeats } })}
                    />
                  </div>
                </div>
              )}
            </details>
          )}
          {capturingQuote && <CaptureQuote
            sources={data.sources}
            initialSourceId={captureSourceId}
            onCancel={() => setCapturingQuote(false)}
            onSave={(quote, insert) => {
              const note: ResearchNote = { id: crypto.randomUUID(), kind: "quote", text: quote.text, sourceId: quote.sourceId, locator: quote.locator };
              onChange({ ...data, notes: [...data.notes, note] });
              setCapturingQuote(false);
              if (insert) onCaptureQuote?.(note, true);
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
          )}
          <section className="research-group stack gap-3">
            <h3 className="research-subhead" data-research-row="group:text-only-notes" data-research-title="Text-only notes">Text-only notes</h3>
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
          </section>
        </>
      )}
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
  );
}
