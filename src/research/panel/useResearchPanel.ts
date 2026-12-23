import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Project } from "../../model";
import { useLookup } from "../useLookup";
import { addCitation, addManualSource, patchResearchNote, patchSource as patchSourceData, patchFootnote as patchFootnoteData, removeSource } from "../citationActions";
import { useDragReorder } from "../../components/useDragReorder";
import { bibliography } from "../citations";
import type { BibliographyItem } from "../bibliography";
import { citationStyleOf, markKind } from "../citationStyle";
import { useApaFormatted } from "../apa/useApaFormatted";
import { previewInput } from "../apa/previewInput";
import { pollZoteroUpdates, refreshFromZotero, zoteroStatusText } from "../zotero";
import { lookupIdentifier } from "../lookup";
import { pdfDetails } from "../pdfDetails";
import type { CitationContext } from "../noteForms";
import type { CslImportResult } from "../cslImport";
import {
  type Footnote,
  type ResearchData,
  type ResearchNote,
  type Source,
} from "../types";
import { watchScrollFade } from "../../components/scrollFade";
import { readCollapsed, writeCollapsed, type ResearchCollapseState } from "../collapsePreferences";
import { useSourceIdentity, type SourceIdentity } from "../useSourceIdentity";
import { useResearchRail } from "../useResearchRail";
import type { FootnoteLocation } from "../../derived/footnoteLocations";

// The Research panel's state. ResearchPanel.tsx draws the shell; every part below reads this one value
// through ResearchPanelContext, so no part takes props of its own.

export type ResearchTab = "sources" | "notes" | "folder" | "pdfs";
const emptyResearchData: ResearchData = { sources: [], notes: [], footnotes: [] };
const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export type ResearchPanelProps = {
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
};

export function useResearchState({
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
}: ResearchPanelProps) {
  const [tab, setTab] = useState<ResearchTab>(
    initialTab === "notes" ? "notes" : "sources",
  );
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

  return {
    // What the panel was given
    data, onChange, project, isApa, citationContext, footnoteLocations, onInsertFootnote, onInsertNote,
    onCaptureQuote, onOpenPdf, onGoToFootnote, onDeleteTextOnlyFootnote, onReorderSources, onImportCsl,
    onUploadPdf, onAttachPdf, latest, notify,
    // Shell state
    panel, body, tab, setTab, hasPdfs, collapsed, toggleCollapsed, openId, setOpenId, noteSessions, noteSession,
    rail, entries, textOnly, looseNotes, cited,
    // Sources
    sourceIds, sourceDrag, sourceAnnouncement, moveSourceBy, sourceNotes, usedInCounts, citationCount, inText,
    savedCopySourceId, setSavedCopySourceId, apaPreview, captureSourceId, setCaptureSourceId, capturingQuote,
    setCapturingQuote, attachPdfWithDetails, deleteSource, citeHere, addManual, importFile, pdfFile,
    // Add box and lookup
    input, setInput, busy, status, runLookup: lookupSource, lookupTipId, lookupTipShown, setLookupTipShown,
    zoteroTipId, zoteroTipShown, setZoteroTipShown, zoteroConnected, setZoteroConnected, zoteroLoading,
    zoteroMessage, setZoteroMessage, refreshZotero, doiOffer, lookupDoiForSource,
    // Notes
    patchSource, patchNote, patchFootnote, deleteNote, addNote, insertTextOnly, pendingFocus, setPendingFocus,
  };
}

export type ResearchPanelValue = ReturnType<typeof useResearchState>;

export const ResearchPanelContext = createContext<ResearchPanelValue | null>(null);

export function useResearchPanel(): ResearchPanelValue {
  const value = useContext(ResearchPanelContext);
  if (!value) throw new Error("This part of the Research panel is used outside ResearchPanel.");
  return value;
}
