import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Project } from "../../model";
import { useLookup } from "../useLookup";
import { blankSource, citeRider, draftHasText, patchResearchNote, patchSource as patchSourceData, patchFootnote as patchFootnoteData, removeSource } from "../citationActions";
import { useDragReorder } from "../../components/useDragReorder";
import { useAnnouncer } from "../../components/useAnnouncer";
import { citationStyleOf, markKind } from "../citationStyle";
import { useApaFormatted } from "../apa/useApaFormatted";
import { previewInput } from "../apa/previewInput";
import { referencePreview } from "../apa/references";
import { pollZoteroUpdates, refreshFromZotero, zoteroStatusText } from "../zotero";
import { lookupIdentifier } from "../lookup";
import { pdfDetails } from "../pdfDetails";
import type { CitationContext } from "../noteForms";
import type { CslImportResult } from "../cslImport";
import {
  emptyResearch,
  type Footnote,
  type ResearchData,
  type ResearchNote,
  type Source,
} from "../types";
import { useFoldMap } from "../../components/FoldSection";
import { useOptionalAppContext } from "../../actions/context";
import { onCitationStyleAsked } from "../citationStyleAsk";
import { insertTextFootnote } from "../footnoteInsert";
import type { ProjectRider } from "../../editor/projectRider";
import { watchScrollFade } from "../../components/scrollFade";
import { useSourceIdentity, type SourceIdentity } from "../useSourceIdentity";
import { useResearchRail } from "../useResearchRail";
import type { FootnoteLocation } from "../../derived/footnoteLocations";

// The Research panel's state. ResearchPanel.tsx draws the shell; every part below reads this one value
// through ResearchPanelContext.

export type ResearchTab = "sources" | "notes" | "folder" | "pdfs";
/** How a change reads in Undo. Changes with one `group` fold while they follow closely; `discrete` never folds. */
export type ResearchStep = { label: string; group?: string; discrete?: boolean };
const once = (label: string): ResearchStep => ({ label, discrete: true });
let pendingNoteFocusId: string | null = null;

/** Asks the Research panel to focus this note once it is drawn (memory only, never saved). */
export function requestNoteFocus(id: string): void {
  pendingNoteFocusId = id;
}

/** Returns and clears the waiting note focus request, once. */
export function takeNoteFocus(): string | null {
  const id = pendingNoteFocusId;
  pendingNoteFocusId = null;
  return id;
}
const emptyResearchData: ResearchData = emptyResearch(); // one object, so the default does not change between renders
/** A source's "quotes" count: a note of the writer's own that is attached to it is no quote. */
export const quotesAmong = (notes: ResearchNote[]) => notes.filter((note) => note.kind !== "personal").length;
const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export type ResearchPanelProps = {
  data?: ResearchData;
  /** Every change is a step of the project's Undo; `undo` names it. */
  onChange: (data: ResearchData, undo?: ResearchStep) => void;
  /** For what ends after the panel may have closed: the change is worked out on the research as it is by then. */
  onUpdate?: (change: (data: ResearchData) => ResearchData, undo: ResearchStep) => void;
  /** Puts the mark in; `rider` writes its record in the same step. False: nothing was put in. */
  onInsertFootnote?: (id: string, rider: ProjectRider) => boolean;
  onInsertNote?: (note: ResearchNote) => void;
  initialTab?: ResearchTab;
  /** Opens Sources at the footnote's source (Notes for a note with no source) and focuses its text. */
  focusFootnoteId?: string;
  /** Opens Sources with this source expanded and scrolled into view. A note's id unfolds Notes. */
  focusSourceId?: string;
  citationContext?: CitationContext;
  onImportCsl?: (result: CslImportResult) => void;
  onCaptureQuote?: (note: ResearchNote) => void;
  /** `fill` completes the source in the same write as the attachment. */
  onAttachPdf?: (sourceId: string, file: File, fill?: (source: Source) => Source) => Promise<void>;
  /** Stores a PDF in Research without a source. */
  onUploadPdf?: (file: File) => Promise<void>;
  onOpenPdf?: (sourceId: string) => void;
  footnoteLocations?: ReadonlyMap<string, FootnoteLocation>;
  onGoToFootnote?: (footnoteId: string, entryId?: string) => void;
  /** Deletes a source that nothing is linked to, after a safety snapshot. */
  onDeleteSource: (sourceId: string) => void;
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
  onUpdate,
  onInsertFootnote,
  onInsertNote,
  initialTab = "sources",
  focusFootnoteId,
  focusSourceId,
  citationContext = {},
  onImportCsl,
  onCaptureQuote,
  onAttachPdf,
  onUploadPdf,
  onOpenPdf,
  footnoteLocations,
  onGoToFootnote,
  onDeleteSource,
  onFlush,
  onDeleteTextOnlyFootnote,
  onReorderSources,
  project,
  onIdentity,
}: ResearchPanelProps) {
  const [tab, setTab] = useState<ResearchTab>(initialTab);
  const hasPdfs = data.sources.some((source) => source.pdf) || (data.pdfs ?? []).length > 0;
  useEffect(() => {
    if (tab === "pdfs" && !hasPdfs) setTab("sources");
  }, [tab, hasPdfs]);
  const { folded: collapsed, toggle: toggleCollapsed, unfold } = useFoldMap(
    "personal-word.researchCollapsed",
  );
  // Settings search leads to the Citation style section, whatever tab the panel was left on.
  useEffect(() => onCitationStyleAsked(() => {
    setTab("sources");
    unfold("citations");
    requestAnimationFrame(() => body.current?.querySelector('[data-fold="citations"]')?.scrollIntoView({ block: "nearest" }));
  }), []);
  const [openId, showSource] = useState<string | null>(null);
  // Whatever opens a source (its row, a rail line, a footnote, a lookup) unfolds the list it stands in.
  const setOpenId = (id: string | null) => {
    if (id) unfold("sources");
    showSource(id);
  };
  // A source just added opens with its details, to be filled in or looked over.
  const openNew = (id: string) => {
    unfold("details");
    setOpenId(id);
  };
  // Folding the list closes the open source with it.
  const toggleSources = () => {
    if (!collapsed.sources) showSource(null);
    toggleCollapsed("sources");
  };
  const [draft, setDraft] = useState<Source | null>(null);
  // Read by the handlers, which may run twice before the next render; written only together with `draft`.
  const draftRef = useRef<Source | null>(null);
  const isApa = citationStyleOf(data) === "apa";
  // APA: the open source's In-text, Narrative and Reference previews come from the engine, asked about that source alone.
  const openSource = openId
    ? (draft && draft.id === openId ? draft : data.sources.find((source) => source.id === openId))
    : undefined;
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
  const apaPreview = apaAnswer && !apaAnswer.failed && "in-text" in apaAnswer.inText
    && referencePreview(apaAnswer, openSource?.id) ? apaAnswer : undefined;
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
  const [zoteroConnected, setZoteroConnected] = useState(false);
  const [zoteroLoading, setZoteroLoading] = useState(false);
  const [zoteroMessage, setZoteroMessage] = useState<string>("");
  const zoteroVersion = data.zoteroVersion;
  const [sourceAnnouncement, announceSourceMove] = useAnnouncer();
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
  const pendingSourceFocus = useRef<string | null>(null);
  // Only `.research-body` scrolls (the title, tabs and close button stay fixed above it), so the fade goes on that.
  useEffect(() => {
    const scroller = body.current;
    return scroller ? watchScrollFade(scroller, "y", true) : undefined;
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
  const update = (change: (data: ResearchData) => ResearchData, step: ResearchStep) => {
    latest.current = change(latest.current); // this panel's own copy, for what the lookup asks of it next
    if (onUpdate) onUpdate(change, step);
    else onChange(latest.current, step);
  };
  // One lookup is one step: the source, then the copy of its page.
  const lookup = useLookup(latest, (change, id) => update(change, { label: "Add source", group: `lookup:${id}` }), project?.id, onFlush, !!onUpdate);
  const { input, setInput, busy, status, notify, run: runLookup } = lookup;

  useEffect(() => {
    if (!focusFootnoteId) return;
    const note = latest.current.footnotes.find((f) => f.id === focusFootnoteId);
    // A note of the writer's own words has no source: it is on the Notes tab.
    setTab(note && !note.sourceId ? "notes" : "sources");
    setOpenId(note?.sourceId ?? null);
    setPendingFocus(focusFootnoteId);
  }, [focusFootnoteId]);

  useEffect(() => {
    if (!focusSourceId) return;
    if (latest.current.notes.some((note) => note.id === focusSourceId)) return unfold("looseNotes");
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
    const requested = takeNoteFocus();
    const target = requested ?? pendingFocus;
    if (!target) return;
    const field = panel.current?.querySelector<HTMLTextAreaElement>(
      `[data-research-id="${CSS.escape(target)}"]`,
    );
    if (!field) {
      const row = panel.current?.querySelector(`[data-research-row="${CSS.escape(target)}"]`);
      if (row) setPendingFocus(null);
      else if (requested) setPendingFocus(requested);
      return;
    }
    // Under a folded heading it cannot take the keyboard: unfold, and come back once it shows.
    const fold = field.closest("[hidden]")?.closest<HTMLElement>("[data-fold]")?.dataset.fold;
    if (fold) {
      setPendingFocus(target);
      unfold(fold);
      return;
    }
    field.scrollIntoView({ block: "nearest" });
    field.focus();
    setPendingFocus(null);
  }, [pendingFocus, tab, openId, data, footnoteLocations, collapsed]);

  useEffect(() => {
    const id = pendingSourceFocus.current;
    if (!id) return;
    pendingSourceFocus.current = null;
    panel.current
      ?.querySelector<HTMLButtonElement>(`button.source-toggle.row[aria-controls="${CSS.escape(id + "-panel")}"]`)
      ?.focus();
  });

  const holdDraft = (next: Source | null) => {
    draftRef.current = next;
    setDraft(next);
  };
  // A draft becomes a source here (Cite here is the other way): one change, with what was just typed already in it.
  const commitDraft = (extra?: Partial<Source>): string => {
    const held = draftRef.current;
    if (!held) return "";
    holdDraft(null);
    latest.current = { ...latest.current, sources: [...latest.current.sources, { ...held, ...extra }] };
    // Typed into being, it is one step with the typing that goes on.
    onChange(latest.current, extra ? { label: "Edit source", group: `source:${held.id}` } : once("Add source"));
    return held.id;
  };
  const patchSource = (id: string, patch: Partial<Source>) => {
    const held = draftRef.current;
    if (held?.id !== id) onChange(patchSourceData(data, id, patch), "pdf" in patch ? once("Remove PDF") : { label: "Edit source", group: `source:${id}` });
    else if (draftHasText(held, patch)) commitDraft(patch);
    else holdDraft({ ...held, ...patch });
  };
  const typing = (id: string) => ({ label: "Edit note", group: `note:${id}:${noteSessions.current.get(id) ?? 0}` });
  const patchNote = (id: string, patch: Partial<ResearchNote>) => onChange(patchResearchNote(data, id, patch), typing(id));
  const patchFootnote = (id: string, patch: Partial<Footnote>) =>
    "text" in patch
      ? onChange(patchFootnoteData(data, id, patch), typing(id))
      : onChange(patchFootnoteData(data, id, patch), { label: "Edit citation", group: `citation:${id}` });
  const deleteNote = (id: string) => onChange({ ...data, notes: data.notes.filter((n) => n.id !== id) }, once("Delete note"));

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
    if (id) openNew(id);
  };

  const attachPdfWithDetails = async (sourceId: string, file: File) => {
    let details: Awaited<ReturnType<typeof pdfDetails>> = {};
    try {
      details = await pdfDetails(new Uint8Array(await file.arrayBuffer()));
    } catch {
      // Attaching a readable PDF does not depend on optional metadata being readable.
    }
    // Only fields that are still empty, asked of the source as it is when the PDF is stored: one write, one step.
    const missing = (source: Source): Partial<Source> => {
      const patch: Partial<Source> = {};
      if (!source.title.trim() && details.title) patch.title = details.title;
      if (!source.authors.some((author) => author.trim()) && details.authors?.length)
        patch.authors = details.authors;
      if (!source.doi && details.doi) {
        patch.doi = details.doi;
      }
      // pdfDetails deliberately reads a publication date, never the file creation date.
      if (!source.year && details.year) patch.year = details.year;
      return patch;
    };
    const held = latest.current.sources.find((item) => item.id === sourceId);
    const found = !!held && Object.keys(missing(held)).length > 0;
    await onAttachPdf?.(sourceId, file, (source) => ({ ...source, ...missing(source) }));
    if (found && lookup.mounted.current) {
      const text = details.doi
        ? "PDF details added. Review them or look up the DOI to fill empty fields."
        : "PDF details added. Review them before citing.";
      notify(text);
      setDoiOffer(details.doi ? { sourceId, doi: details.doi, text } : null);
    }
  };

  const lookupDoiForSource = async (offer: { sourceId: string; doi: string }) => {
    setDoiOffer(null);
    notify("Looking up...");
    try {
      const found = (await lookupIdentifier(offer.doi)).source;
      // Only fields that are still empty: whatever the user typed or the PDF supplied stays.
      const missing = (held: ResearchData): Partial<Source> => {
        const source = held.sources.find((item) => item.id === offer.sourceId);
        const patch: Partial<Source> = {};
        if (!source) return patch;
        for (const key of ["title", "publisher", "year", "journal", "volume", "issue", "pages", "url", "container", "publishedDate", "lookupNote"] as const) {
          if (!source[key]?.toString().trim() && found[key]) patch[key] = found[key];
        }
        if (!source.authors.some((author) => author.trim()) && found.authors.length) {
          patch.authors = found.authors;
          const byRole = (creators: Source["creators"], author: boolean) => (creators ?? []).filter((creator) => (creator.role === "author") === author);
          const named = byRole(found.creators, true);
          if (named.length) patch.creators = [...named, ...byRole(source.creators, false)];
        }
        return patch;
      };
      if (!latest.current.sources.some((item) => item.id === offer.sourceId)) return;
      const patch = missing(latest.current);
      // After a close this panel's copy is old, so what is empty is asked again of the research as it is.
      if (Object.keys(patch).length) update((held) => patchSourceData(held, offer.sourceId, missing(held)), once("Fill from lookup"));
      notify(Object.keys(patch).length ? "Filled the empty fields -- review the details" : "Nothing new to fill -- every field already has a value");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Lookup failed", true);
    }
  };

  const dropDraft = () => {
    const held = draftRef.current;
    if (!held) return;
    holdDraft(null);
    showSource((current) => (current === held.id ? null : current));
  };
  const startDraft = () => {
    const held = draftRef.current ?? blankSource();
    holdDraft(held);
    openNew(held.id);
    notify("");
  };
  // A draft lives only while its row is open on the Sources tab: leaving any of these drops it
  // (closing the panel drops it with the panel's state).
  useEffect(() => {
    if (draft && (tab !== "sources" || openId !== draft.id)) dropDraft();
  }, [draft, tab, openId]);

  const deleteSource = (source: Source) => {
    if (draftRef.current?.id === source.id) {
      dropDraft();
      return;
    }
    const result = removeSource(data, source.id);
    if ("error" in result) { notify(result.error, true); return; }
    onDeleteSource(source.id); setOpenId(null); notify("");
  };

  const citeHere = (source: Source) => {
    const held = draftRef.current?.id === source.id ? draftRef.current : null;
    const id = crypto.randomUUID();
    if (!onInsertFootnote?.(id, citeRider(id, held ?? source, !!held))) return;
    if (held) holdDraft(null);
    setPendingFocus(id);
  };

  const appContext = useOptionalAppContext();
  const insertTextOnly = () => {
    const editor = appContext?.editor; // read at the press: the pane that has the caret now
    const id = editor && insertTextFootnote(editor);
    if (id) setPendingFocus(id);
  };

  const addNote = () => {
    const id = crypto.randomUUID();
    onChange({ ...data, notes: [...data.notes, { id, kind: "personal", text: "" }] }, once("Add note"));
    setPendingFocus(id);
  };

  // A deleted passage leaves the records of its marks: they are not counted, and an open source lists them apart, to be unlinked.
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
    return { footnotes: linked.length, citations: citationCount(linked), quotes: quotesAmong(data.notes.filter((n) => n.sourceId === source.id)) };
  };
  const textOnly = data.footnotes.filter((f) => !f.sourceId);
  const looseNotes = data.notes.filter((n) => !n.sourceId);

  return {
    // What the panel was given
    data, onChange, project, isApa, citationContext, footnoteLocations, onInsertFootnote, onInsertNote,
    onCaptureQuote, onOpenPdf, onGoToFootnote, onDeleteTextOnlyFootnote, onReorderSources, onImportCsl,
    onUploadPdf, latest, notify,
    // Shell state
    panel, body, tab, setTab, hasPdfs, collapsed, toggleCollapsed, toggleSources, openId, setOpenId, noteSessions, noteSession,
    rail, textOnly, looseNotes,
    // Sources
    sourceDrag, sourceAnnouncement, moveSourceBy, sourceNotes, usedInCounts, citationCount, inText,
    savedCopySourceId, setSavedCopySourceId, apaPreview, captureSourceId, setCaptureSourceId, capturingQuote,
    setCapturingQuote, attachPdfWithDetails, deleteSource, citeHere, draft, startDraft, commitDraft, importFile, pdfFile,
    // Add box and lookup
    input, setInput, busy, status, runLookup: lookupSource, lookupTipId,
    zoteroTipId, zoteroTipShown, setZoteroTipShown, zoteroConnected, setZoteroConnected, zoteroLoading,
    zoteroMessage, setZoteroMessage, refreshZotero, doiOffer, lookupDoiForSource,
    // Notes
    patchSource, patchNote, patchFootnote, deleteNote, addNote, insertTextOnly,
  };
}

export type ResearchPanelValue = ReturnType<typeof useResearchState>;

export const ResearchPanelContext = createContext<ResearchPanelValue | null>(null);

export function useResearchPanel(): ResearchPanelValue {
  const value = useContext(ResearchPanelContext);
  if (!value) throw new Error("This part of the Research panel is used outside ResearchPanel.");
  return value;
}
