import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { invoke } from "@tauri-apps/api/core";
import {
  entry,
  newProject,
  now,
  textOf,
  validateProject,
  words,
  type Project,
  type Entry,
  type Summary,
  type Version,
  type Annotation,
} from "./model";
import { desktop, storage } from "./storage";
import {
  DamagedJournal,
  discardJournal,
  journalKey,
  RecoveryConflict,
  SaveQueue,
  scanJournals,
  type SaveStatus,
} from "./save-queue";
import "./components/split.css";
import "./components/pane-footer.css";
import { PaneFooter } from "./components/PaneFooter";
import { useSidebarSpy } from "./app/useSidebarSpy";
import { useFloatLayout } from "./app/useFloatLayout";
import { FLOAT_GAP } from "./components/floating";
import { emptyResearch } from "./research/types";
import {
  activeOf,
  closePane,
  openBeside,
  prune,
  select,
  setDivider,
  MIN_PANE_WIDTH,
  thirdPaneFits,
  wouldAddPane,
  type PaneContent,
  type Split,
} from "./split";
import { useGoals } from "./app/useGoals";
import { useProjectAssets } from "./app/useProjectAssets";
import { useGlobalKeys } from "./app/useGlobalKeys";
import { usePointerInput } from "./app/usePointerInput";
import { useTabSync } from "./app/useTabSync";
import { makePdfUploads } from "./app/pdfUploads";
import { makeHistoryProps } from "./app/historyProps";
import { makeSidebarHandlers } from "./app/sidebarHandlers";
import { ErrorBanner } from "./app/ErrorBanner";
import { ImportDialogs } from "./app/ImportDialogs";
import { CitationCardFloat } from "./app/CitationCardFloat";
import { LibraryHome } from "./app/LibraryHome";
import { renderPaneWriter } from "./app/paneWriter";
import { countForTrial, showPassage, useSectionScroll, type KeptHistory, type RemovalPlan } from "./app/useSectionScroll";
import { useSectionJumps, type PendingReveal } from "./app/useSectionJumps";
import { claimSlot, type MountToken } from "./app/mountRegistry";
import type { ScrollProps } from "./editor/WriterShell";
import { WritingGoals } from "./components/WritingGoals";
import { createProjectIndex } from "./derived/projectIndex";
import { footnoteLocations } from "./derived/footnoteLocations";
import { removeFootnoteMarkers, removeTextOnlyFootnote } from "./research/removeFootnote";
import { removeSource } from "./research/citationActions";
import { applyRestorePatch, type RestorePatch } from "./organization/revisionDiff";
import { recoveredProject } from "./organization/duplicate";
import { addGroup, addSectionEntry, deleteGroup, groupTitle, moveEntryToGroup, normalized, renameGroup, reorderInGroup, setGroupColour, setHeaderColour } from "./organization/groups";
import { ProjectSidebar } from "./components/ProjectSidebar";
import { moveWithin, reorder as reorderList, reorderKind } from "./components/dragReorder";
import { MainPane } from "./app/MainPane";
import { fileProject, parseLibrary } from "./library/folders";
import {
  applyAppearance,
  type Swatch,
  nextTheme,
} from "./appearance";
import { setShortcutOverrides, useShortcutOverrides, type ShortcutOverrides } from "./shortcuts/store";
import { trashInOrder } from "./actions/trashOrder";
import { projectSelectionLabels } from "./actions/defs/projectSelection";
import { restoreProject, setAsideProject } from "./native/trash";
import { AppContextProvider, type AppContext, type WriterCommands } from "./actions/context";
import Notice, { type NoticeAction } from "./components/Notice";
import {
  clearUndo,
  onUndone,
  pushUndo,
  recordEditorTransaction,
  undoLast,
} from "./undo/stack";
import { OverlayHost } from "./app/OverlayHost";
import { CommandPalette } from "./components/CommandPalette";
import { positionAfterOuterQuote } from "./editor/insertQuote";
import { buildQuoteInsertion, createCommentAnchor, migrateLegacyCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "./editor/commentAnchors";
import type { SourceFieldUpdate } from "./research/CslImportPreview";
import type { CslImportResult } from "./research/cslImport";
import { mergeSourceFields, validateSourceMergeUpdates } from "./research/sourceMerge";
import { applyZoteroOutcome } from "./research/zoteroApply";
import type { ZoteroImportResult } from "./research/zotero";
import { ProjectTabs } from "./components/ProjectTabs";
import { ResearchAside, type ResearchMemory } from "./app/ResearchAside";
import { exportSettings } from "./research/documentSettingsDefaults";
import { writingTemplates, type WritingTemplate } from "./templates";
import { FragmentAside } from "./app/FragmentAside";
import { HistoryAside } from "./history/HistoryPanel";
import type { ManuscriptPreview } from "./import/manuscript";
import type { ImportDraft } from "./import/ImportPreview";
import { previewWriting } from "./import/docxImport";
import { ProjectDialogs, type NameDialog, type ChoiceDialog } from "./app/ProjectDialogs";
import "./organization/organization.css";
import "./history/history.css";
import {
  mergeMissingResearch,
} from "./organization/operations";
import { createProjectArchive, readProjectArchive } from "./projectArchive";
import SettingsPage, { openSettingsTab } from "./settings/SettingsPage";
import { SettingsDialog } from "./settings/SettingsDialog";
import { bindProject, readSetting, useSetting } from "./settings/store";
import { appearance as appearanceSetting } from "./settings/defs/appearance";
import { launch as launchSetting } from "./settings/defs/launch";
import { footerItems } from "./settings/defs/footer";
import { Topbar } from "./app/Topbar";
import { ReadSectionNav } from "./app/ReadSectionNav";
import { markSetAside } from "./app/setAside";
import { applyNewProjectDefaults, newProjectTemplateId } from "./settings/defs/defaults";
import { sidebarFloating as floatingSetting, sidebarHover as hoverSetting } from "./settings/defs/sidebar";
import { focusMode as focusModeSetting, proseCheck as proseCheckSetting } from "./settings/defs/writing";
import { reader as readerSetting } from "./settings/defs/reader";
import { asideWidth as asideWidthSetting, splitRatio as splitRatioSetting } from "./settings/defs/page";
import { backupFolder as backupFolderSetting, backupKeep as backupKeepSetting } from "./settings/defs/backup";
import { backupOpenProjectsOnQuit } from "./native/backup";
import {
  appStorage, forgetLastProject, hasJournal, lastProject, loadSplit, readTabs,
  readTemplates, recoveryEntries, rememberLastProject, saveSplit, writeTabs, writeTemplates,
} from "./app/sessionState";
import { AsideResizer, clampAside } from "./app/asideResizer";
import { panesOf, pdfBesideChoice, useWorkspaceFit } from "./app/useWorkspaceFit";
import { readSidebarPreferences } from "./sidebarPreferences";
import { defaultPageLayout, paperGeometry } from "./editor/formatting";
import { buildPaletteCommands } from "./app/paletteCommands";
import type { PaneName } from "./app/panes";
import { useCitations } from "./app/useCitations";
import { showBibliography } from "./research/showBibliography";
import { sidebarCollections } from "./organization/sidebarCollections";
import { researchPdfHolderIds, standalonePdfSource } from "./research/pdfHolders";
import { selectFootnoteMarker } from "./editor/selectFootnoteMarker";
import { useResearchAsideEntrance } from "./research/asideMotion";
import { useProjectSwapMotion } from "./research/pageMotion";
import { turnScissors } from "./research/snipMotion";
import { repairForRestore } from "./tableRepair";

/** The sidebar's resize clamp (ProjectSidebar.tsx): C3 renders min(prefs.width, floatFit.width). */
const SIDEBAR_MAX = 520;
const ONE_PAGE = { current: 1, total: 1 };
export default function App() {
  const [editorEpoch, setEditorEpoch] = useState(0);
  // Raised in the same tick as a restore; an editor mounted under an older number may not write.
  const editorEpochRef = useRef(0);
  editorEpochRef.current = Math.max(editorEpochRef.current, editorEpoch);
  // SC-9: the open project's kept section editors (set by useSectionScroll), told of every change made outside them.
  const keptHistory = useRef<KeptHistory | null>(null);
  const sectionScrollRef = useRef<ReturnType<typeof useSectionScroll> | null>(null);
  const structuralSelect = useRef(false); // SC-13: set by a split or merge of the caret's section; `select` reveals
  const remountEditors = () => {
    sectionScrollRef.current?.preserveAnchor();
    editorEpochRef.current += 1;
    setEditorEpoch(editorEpochRef.current);
    keptHistory.current?.remounted(editorEpochRef.current);
  };
  const [destination, setDestination] = useState("manuscript");
  const [researchEpoch, setResearchEpoch] = useState(0);
  const [researchTab, setResearchTab] = useState<
    "sources" | "notes" | "footnotes"
  >("sources");
  const [focusFootnote, setFocusFootnote] = useState<string>();
  const [focusSource, setFocusSource] = useState<string>();
  const researchMemory = useRef<ResearchMemory | null>(null); // WS-18: the panel's place, this session only, never saved
  // Citation card (wave 5 C5): fullResearch forces the panel even when the card
  // fits; cardFootnote opens the card on that footnote; cardEpoch remounts it on
  // every open (its stage is internal); cardReturn is the element focused when it
  // opened (captured in the event, before the card takes focus).
  const [fullResearch, setFullResearch] = useState(false);
  const [cardFootnote, setCardFootnote] = useState<string>();
  const [cardEpoch, setCardEpoch] = useState(0);
  const [cardAnimate, setCardAnimate] = useState(false);
  const cardReturn = useRef<Element | null>(null);
  const cardBox = useRef<HTMLDivElement>(null);
  const opening = useRef(false);
  const [readyForLinks, setReadyForLinks] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const editorRef = useRef<Editor | null>(null);
  const pendingJump = useRef<{ id: string; entryId: string } | null>(null);
  const pendingReveal = useRef<PendingReveal | null>(null);
  // "Go to" from the Research panel: the marker to select once its entry's editor mounts.
  const pendingFootnote = useRef<{ id: string; entryId: string } | null>(null);
  const pendingContentChange = useRef<{
    projectId: string;
    entryId: string;
    amend: (project: Project) => Project;
    undoLabel?: string;
  } | null>(null);
  const [reattachment, setReattachment] = useState<{
    projectId: string;
    annotationId: string;
    entryId: string;
    entryRevision: number;
    selection: { from: number; to: number } | null;
  } | null>(null);
  // Each project's word count when it was first opened, created or imported in this run (kept across tab switches).
  const sessionBases = useRef(new Map<string, number>());
  const [footerChoice] = useSetting(footerItems);
  const [healthAt, setHealthAt] = useState<DOMRect | null>(null);
  const startSession = (p: Project) => {
    if (!sessionBases.current.has(p.id)) sessionBases.current.set(p.id, p.entries.reduce((n, e) => n + words(e.text), 0));
  };
  const sessionWordsOf = (p: Project | null | undefined): number | undefined => {
    const base = p ? sessionBases.current.get(p.id) : undefined;
    return p && base !== undefined ? Math.max(0, p.entries.reduce((n, e) => n + words(e.text), 0) - base) : undefined;
  };
  const editorReady = useCallback((editor: Editor | null, entryId: string) => {
    editorRef.current = editor;
    if (editor && pendingFootnote.current?.entryId === entryId) {
      const footnoteId = pendingFootnote.current.id;
      pendingFootnote.current = null;
      selectFootnoteMarker(editor, footnoteId);
    }
    if (editor && pendingJump.current?.entryId === entryId) {
      const annotation = current.current?.annotations?.find((a) => a.id === pendingJump.current?.id);
      pendingJump.current = null;
      const entry = current.current?.entries.find((e) => e.id === annotation?.entryId);
      if (!annotation || !entry || !editor.state.doc.eq(editor.schema.nodeFromJSON(entry.content))) return;
      if (!annotation.quote) {
        editor.commands.focus("start");
        return;
      }
      const migrated = migrateLegacyCommentAnchor(annotation, editor.state.doc, entry.contentRevision ?? 0);
      const range = migrated.anchor?.entryRevision === (entry.contentRevision ?? 0)
        ? resolveCommentAnchor(migrated, editor.state.doc) : null;
      if (!range) {
        setNotice("This comment needs a new passage selection. Use Reattach to selection in Comments.");
        return;
      }
      if (migrated !== annotation)
        mutate((p) => ({ ...p, annotations: p.annotations?.map((a) => a.id === annotation.id ? migrated : a) }));
      showPassage(editor, range);
    }
  }, []);
  // Split view: up to three Writers register here, by the entry each shows (a pane keeps its
  // editor when another pane opens or closes); editorRef follows the focused pane.
  const [split, setSplit] = useState<Split | null>(null);
  const splitRef = useRef<Split | null>(null);
  splitRef.current = split;
  const [splitRatio, setSplitRatio] = useSetting(splitRatioSetting);
  const [splitToolbar, setSplitToolbar] = useState<HTMLElement | null>(null);
  const paneEditors = useRef<Record<string, Editor | null>>({});
  const focusedEntry = useRef("");
  // After an undo remounts the editors, the pane the person pressed Cmd+Z in gets focus back.
  const pendingUndoFocus = useRef<{ id: string; pos: number } | null>(null);
  const paneTokens = useRef(new Map<string, MountToken>()); // SC-7: which mount registered each entry's editor
  const registerEditor = useCallback(
    (id: string, editor: Editor | null, token?: MountToken) => {
      if (!claimSlot(paneEditors.current, paneTokens.current, id, editor, token)) return;
      if (id === focusedEntry.current) editorReady(editor, id);
      if (editor && pendingUndoFocus.current?.id === id) {
        const { pos } = pendingUndoFocus.current;
        pendingUndoFocus.current = null;
        // SC-10: in the mode the view stays where the writer was (the scroller's anchor); the caret's section
        // gets focus and its selection back without being scrolled into view.
        const keepView = sectionScrollRef.current?.state === "on";
        requestAnimationFrame(() => {
          if (editor.isDestroyed) return;
          const at = Math.min(pos, editor.state.doc.content.size);
          // SC-12: in the mode, focus at once; tiptap's focus command focuses again a frame later in WebKit, which
          // would pull back a caret an arrow has carried into the next section meanwhile.
          if (keepView && editor.commands.setTextSelection(at)) editor.view.focus();
          else editor.commands.focus(at, { scrollIntoView: !keepView });
        });
      }
    },
    [editorReady],
  );
  // The open writers' commands, so the palette can run editor actions. The focused pane's are used.
  const paneWriters = useRef<Record<string, WriterCommands | null>>({});
  // One callback per entry, kept so a Writer is not told its callback changed on every render.
  const paneCallbacks = useRef(new Map<string, { editor: (e: Editor | null) => void; writer: (c: WriterCommands | null) => void }>());
  const callbacksFor = (id: string) => {
    let found = paneCallbacks.current.get(id);
    if (!found) {
      found = {
        editor: (e) => registerEditor(id, e),
        writer: (c) => { paneWriters.current[id] = c; },
      };
      paneCallbacks.current.set(id, found);
    }
    return found;
  };
  const [tabs, setTabs] = useState<{ id: string; title: string }[]>(() =>
    readSetting(launchSetting) === "tabs" ? readTabs<{ id: string; title: string }>() : [],
  );
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const [hoverReveal] = useSetting(hoverSetting);
  // Floating sidebar and research (wave 5 C2): a preference plus, when it is on,
  // the measured room beside the document column (C1's useMarginFit). C3 draws it.
  const [floating] = useSetting(floatingSetting);
  // Measured from .workspace, not .app: a pinned panel would otherwise inflate the
  // margin. See decision "Floating fit: measure from .workspace, pass sidebar max".
  const workspaceRef = useRef<HTMLElement | null>(null);
  const appRef = useRef<HTMLDivElement | null>(null); // the row the workspace fit measures (WS-1)
  const [dock, setDock] = useState(() => ({ pinned: readSidebarPreferences(localStorage).pinned, width: readSidebarPreferences(localStorage).width }));
  const [customTemplates, setCustomTemplates] = useState<WritingTemplate[]>(
    () => readTemplates<WritingTemplate>(),
  );
  const locations = useRef<
    Record<
      string,
      { active: string; mode: "write" | "read"; destination: string }
    >
  >({});
  const [reader, setReader] = useSetting(readerSetting);
  useEffect(() => {
    writeTabs(tabs);
  }, [tabs]);
  useEffect(() => {
    writeTemplates(customTemplates);
  }, [customTemplates]);
  useEffect(() => {
    const add = (e: Event) => {
      setCustomTemplates((items) => [...items, (e as CustomEvent<WritingTemplate>).detail]);
      e.preventDefault();
    };
    window.addEventListener("personal-word:add-template", add);
    return () => window.removeEventListener("personal-word:add-template", add);
  }, []);
  const [appearance, setAppearance] = useSetting(appearanceSetting);
  const [project, setProject] = useState<Project | null>(null);
  // Header tints follow the open project (T12): its own built-in header colours, else the
  // app-wide legacy value, which nothing writes any more.
  const headerColours = project?.headerColours;
  const effectiveSections = useMemo(
    () => ({ ...appearance.sections, ...headerColours }),
    [appearance.sections, headerColours],
  );
  useEffect(() => {
    applyAppearance(document.documentElement, { ...appearance, sections: effectiveSections });
  }, [appearance, effectiveSections]);
  const projectIndex = useRef(createProjectIndex());
  const projectSummary = useMemo(() => project ? projectIndex.current.update(null, project) : null, [project]);
  const shortcuts = useShortcutOverrides();
  const changeShortcuts = (next: ShortcutOverrides) => setShortcutOverrides(next);
  const [focusMode, setFocusMode] = useSetting(focusModeSetting);
  const [proseCheck, setProseCheck] = useSetting(proseCheckSetting);
  const current = useRef<Project | null>(null);
  const [library, setLibrary] = useState<Summary[]>([]);
  // True after the first successful project listing; until then an empty list means "not loaded".
  const [libraryListed, setLibraryListed] = useState(false);
  const [damagedJournals, setDamagedJournals] = useState<DamagedJournal[]>([]);
  const [damagedFolders, setDamagedFolders] = useState<string[]>([]);
  const [importPreview, setImportPreview] = useState<ImportDraft | ManuscriptPreview | null>(null);
  const [importBusy, setImportBusy] = useState<{ filename: string } | null>(null);
  const importAbort = useRef<AbortController | null>(null);
  const [cslImportPreview, setCslImportPreview] = useState<(CslImportResult & { projectId: string; zotero?: ZoteroImportResult["zotero"] }) | null>(null);
  const [choice, setChoice] = useState<ChoiceDialog | null>(null);
  const [active, setActive] = useState("");
  const activeRef = useRef("");
  activeRef.current = active;
  const [mode, setMode] = useState<"write" | "read">("write");
  const [status, setStatus] = useState<SaveStatus>({ state: "saved" });
  // Page status of each open pane, by the entry it shows.
  const [pageStatus, setPageStatus] = useState<Record<string, { current: number; total: number }>>({});
  const [storedAsideWidth, setAsideWidth] = useSetting(asideWidthSetting);
  const asideWidth = clampAside(storedAsideWidth);
  const [error, setError] = useState("");
  const { resolveAsset, onInsertImage } = useProjectAssets(current, project, setError);
  const [mirrorError, setMirrorError] = useState("");
  const [notice, setNoticeState] = useState<{ text: string; action?: NoticeAction } | null>(null);
  const undoNoticeRevision = useRef<number | null>(null);
  const setNotice = (text: string, action?: NoticeAction) => {
    if (!action) undoNoticeRevision.current = null;
    setNoticeState(text ? { text, action } : null);
  };
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [query, setQuery] = useState("");
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState<Project | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [paletteAnimate, setPaletteAnimate] = useState(false);
  const [previewName, setPreviewName] = useState("");
  const [previewAt, setPreviewAt] = useState<string | undefined>(); // the shown version's own date (names repeat)
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [queue] = useState(
    () => new SaveQueue((p) => storage.save(p), appStorage(), setStatus),
  );
  const apply = useCallback(
    (p: Project) => {
      if (undoNoticeRevision.current !== null) {
        undoNoticeRevision.current = null;
        setNoticeState(null);
      }
      if (current.current?.id !== p.id) {
        pendingJump.current = null;
        pendingContentChange.current = null;
        setReattachment(null);
        setSplit(null);
        clearUndo();
      }
      current.current = p;
      setProject(p);
      countForTrial("enqueue");
      queue.enqueue(p);
    },
    [queue],
  );
  const mutate = useCallback(
    (
      change: (p: Project) => Project,
      edit?: { entryId: string; transaction: Transaction },
      undo?: { label?: string; undo?: boolean; restore?: boolean; discrete?: boolean; group?: string },
    ) => {
      const p = current.current;
      if (p) {
        if (edit?.transaction.docChanged)
          recordEditorTransaction(edit.entryId, edit.transaction.time || Date.now());
        // HS9: every edit keeps project.order grouped by sidebar section order (no-op without custom sections).
        // Worked out before the undo entry is pushed, so a change that throws leaves no entry behind.
        // An undo restore is taken as it is: comments come back exactly as they were (MY11d).
        countForTrial("mutate");
        const changed = normalized(change(p));
        const next = { ...(undo?.restore ? changed : withCommentRevisions(p, changed, edit)), revision: p.revision + 1, updatedAt: now() };
        if (undo?.undo)
          pushUndo({
            label: undo.label ?? "Change",
            before: p,
            after: p.revision + 1,
            // When one editor transaction also changes project metadata (for
            // example deleting an empty footnote marker and its record), that
            // single user action belongs to the project undo entry.
            at: Math.max(Date.now(), (edit?.transaction.time ?? 0) + 1),
            discrete: undo.discrete,
            group: undo.group,
          });
        // SC-13: a split or merge that changed the caret's section reveals the section it selects (else the view stays).
        structuralSelect.current = (undo?.label === "Split section" || undo?.label === "Merge sections") &&
          next.entries.find((e) => e.id === activeRef.current)?.content !== p.entries.find((e) => e.id === activeRef.current)?.content;
        apply(next);
        if (edit) keptHistory.current?.edited(edit.entryId);
        else keptHistory.current?.changed(p, next);
        // A change that does not come from an editor but alters (or removes) a section an editor is
        // showing, such as a split or merge, must reload that editor; otherwise it keeps the old text and
        // can write it back. Changes that leave every shown section's text alone (settings, rulers,
        // renames, comments, footnote text) never remount, so focus and the editor's own undo stay.
        if (!edit) {
          const open = splitRef.current;
          const scroll = sectionScrollRef.current;
          const panes = open ? open.panes.flatMap((pane) => (pane.kind === "entry" ? [pane.id] : [])) : [activeRef.current];
          const mode = scroll?.state === "on";
          const shown = mode && scroll ? scroll.liveIds() : panes;
          // SC-10b: in the mode a removed section's body simply goes (its writes are dropped: no entry, no mount), so
          // only the caret's or a split pane's removed section reloads, as before SC-10.
          const stale = shown.some((id) => {
            const before = p.entries.find((e) => e.id === id);
            if (!before) return false;
            const after = next.entries.find((e) => e.id === id);
            if (!after) return !mode || id === activeRef.current || panes.includes(id);
            return after.content !== before.content && JSON.stringify(after.content) !== JSON.stringify(before.content);
          });
          if (stale) remountEditors();
        }
      }
    },
    [apply],
  );
  const undoProject = () => {
    const p = current.current;
    if (!p) return false;
    const structuralUndo = sectionScrollRef.current?.undoesRemoval(p) ?? false;
    const undone = undoLast({
      project: p,
      mutate: (change, opts) => mutate(change, undefined, opts),
    } as AppContext);
    // Open editors (both split panes) may hold content the undo just replaced, for example a
    // footnote marker stripped from the page; remount them from the restored project.
    if (undone && !structuralUndo) remountEditors();
    return undone;
  };
  // Any app-level undo (Cmd+Z, toolbar, palette, menu, notice) that changed a section's text reloads
  // both split panes from the restored project, so neither can save its old text over the restore.
  useEffect(() => onUndone(({ contentChanged }) => {
    sectionScrollRef.current?.afterUndo(current.current);
    // An undo can remove the section that was open (undoing a split): move to one that still exists.
    setActive((a) => current.current?.entries.some((e) => e.id === a) ? a : (current.current?.order[0] ?? ""));
    if (!contentChanged) return;
    const id = Object.keys(paneEditors.current).find((key) => {
      const editor = paneEditors.current[key];
      return editor && !editor.isDestroyed && editor.view.hasFocus();
    });
    const focused = id ? paneEditors.current[id] : null;
    pendingUndoFocus.current = id && focused ? { id, pos: focused.state.selection.from } : null;
    remountEditors();
  }), []);
  const notifyUndo = (text: string) => {
    const revision = current.current?.revision;
    if (revision === undefined) return setNotice(text);
    undoNoticeRevision.current = revision;
    setNoticeState({
      text: `${text.replace(/\.$/, "")}. Undo is available until the next project change.`,
      action: {
        label: "Undo",
        run: () => {
          if (current.current?.revision === revision) undoProject();
          undoNoticeRevision.current = null;
          setNoticeState(null);
        },
      },
    });
  };
  const run = useCallback(async (action: () => Promise<void>) => {
    setError("");
    try {
      await action();
    } catch (e) {
      setError(String(e));
    }
  }, []);
  const { attachPdf, uploadPdf } = makePdfUploads({ run, current, mutate });
  // A third pane needs room: every pane of the new split must be at least MIN_PANE_WIDTH wide,
  // measured as the room the panes will have after the open (no sidebar). Otherwise it is refused with a notice.
  // The workspace is there in every view (Comments and Read too, where .split-panes is not), and both
  // callers close the Research or Fragments aside, so its width and its resizer's count as pane room.
  const refuseThirdPane = (target: PaneContent) => {
    const open = splitRef.current;
    if (!open || open.panes.length < 2 || !wouldAddPane(open, target)) return false;
    const workspace = workspaceRef.current?.getBoundingClientRect();
    const aside = document.querySelector<HTMLElement>(".research-aside")?.getBoundingClientRect();
    const container = workspace ? (aside?.right ?? workspace.right) - workspace.left : window.innerWidth;
    if (thirdPaneFits(open, container)) return false;
    setNotice(`A third pane needs at least ${MIN_PANE_WIDTH} px for each pane.`);
    return true;
  };
  // WS-1 step 6 (W17): decide on the split Open beside will open; Research stays only where it fits.
  const openPdfBeside = (sourceId: string) => {
    const target: PaneContent = { kind: "pdf", sourceId };
    const opened = openBeside(splitRef.current, active, target, splitRatio);
    if (!opened) return;
    const research = destination === "research";
    const row = appRef.current?.getBoundingClientRect().width ?? window.innerWidth;
    const room = row - (dock.pinned && !(floating && floatFit.fits) ? dock.width : 0);
    const choice = pdfBesideChoice({ open: splitRef.current, proposed: opened, target, panelWidth: research ? asideWidth : null, room, predict: workspace.predict });
    if (choice === "refuse") return setNotice(`A third pane needs at least ${MIN_PANE_WIDTH} px for each pane.`);
    changeSplit(opened);
    if (!(research && choice === "keep")) setDestination("manuscript");
    setMode("write");
  };
  // Commits pending edits, then writes project.json and the text copies immediately.
  useLayoutEffect(() => {
    bindProject(project, mutate, snapshotNow, setNotice); // every render: snapshotNow is declared further down (no deps array)
  });
  const saveAll = useCallback(async () => {
    await queue.flush();
    if (current.current) await storage.flushMirrors(current.current.id);
    setMirrorError("");
  }, [queue]);
  const refreshLibrary = useCallback(async () => {
    const { projects, damaged } = await storage.list();
    const scan = scanJournals(recoveryEntries());
    for (const p of scan.recovered)
      if (!projects.some((s) => s.id === p.id))
        projects.unshift({ id: p.id, title: p.title, updatedAt: p.updatedAt });
    setLibrary(projects);
    setLibraryListed(true);
    setDamagedJournals(scan.damaged);
    setDamagedFolders(damaged);
  }, []);
  const enter = useCallback(
    (p: Project, pending: boolean, sectionId: string | null = null) => {
      clearUndo();
      pendingJump.current = null;
      pendingContentChange.current = null;
      setReattachment(null);
      current.current = p;
      startSession(p);
      setProject(p);
      const location = locations.current[p.id];
      const linkedSection = p.entries.find((e) => e.id === sectionId && e.kind === "section");
      pendingReveal.current = linkedSection ? { projectId: p.id, entryId: linkedSection.id, caret: "keep" } : null;
      pendingFootnote.current = null;
      const savedSplit = loadSplit(
        p.id,
        p.entries.map((e) => e.id),
        researchPdfHolderIds(p),
      );
      const restoredSplit = linkedSection && savedSplit ? select(savedSplit, linkedSection.id) : savedSplit;
      setSplit(restoredSplit);
      setActive(
        linkedSection?.id ??
          (restoredSplit
            ? activeOf(restoredSplit)
            : location?.active && p.entries.some((e) => e.id === location.active)
              ? location.active
              : (p.order[0] ?? p.entries[0]?.id ?? "")),
      );
      setDestination(linkedSection || location?.destination === "settings" ? "manuscript" : (location?.destination ?? "manuscript"));
      setTabs((tabs) =>
        tabs.some((t) => t.id === p.id)
          ? tabs.map((t) => (t.id === p.id ? { id: p.id, title: p.title } : t))
          : [...tabs, { id: p.id, title: p.title }],
      );
      setVersions(null);
      setPreview(null);
      setQuery("");
      setMode(linkedSection ? "write" : (location?.mode ?? "write"));
      rememberLastProject(p.id);
      if (pending) {
        queue.enqueue(p);
        setNotice("Recovered pending edits from the local journal.");
      }
    },
    [queue],
  );
  const open = useCallback(
    async (id: string, sectionId: string | null = null) => {
      if (opening.current) return;
      opening.current = true;
      try {
        await queue.flush();
        let saved: Project | null = null;
        let failure: unknown;
        let damaged: unknown; // OW-2/OW-6: stored refused only for a table's grid; repaired once the journal is compared
        try {
          ({ project: saved, refusal: damaged } = await storage.open(id));
        } catch (e) {
          failure = e;
        }
        // The copy kept beside a damaged stored copy is repaired and saved before the journal goes; false: today's path.
        const settle = async (w: Project, fromJournal: boolean) => {
          const fixed = damaged && saved ? await storage.settle(saved, w, damaged, appStorage()) : null;
          if (!fixed) return false;
          queue.open(id, fixed.project);
          enter(fixed.project, false, sectionId);
          setNotice((fromJournal ? "Recovered pending edits from the local journal. " : "") + fixed.notice);
          return true;
        };
        // OW-7: queue.open cleans unsafe font values in place; `saved` stays exactly as stored for the kept original.
        const disk = damaged ? structuredClone(saved) : saved;
        let p: Project | null;
        try {
          p = queue.open(id, disk, damaged ? storage.repairable : undefined);
        } catch (e) {
          if (e instanceof RecoveryConflict) {
            setChoice({
              title: "Two copies of this project disagree.",
              body:
                "The saved copy and the recovery journal are both at revision " +
                e.disk.revision +
                " but hold different writing. Choose which to keep. Exporting the journal first saves it as a file you can import later.",
              actions: [
                {
                  label: "Export journal first",
                  keep: true,
                  run: () =>
                    download(
                      e.journal.title + " (recovery journal).json",
                      JSON.stringify(e.journal, null, 2),
                      "application/json",
                    ),
                },
                {
                  label: "Keep disk copy",
                  run: async () => {
                    if (await settle(e.disk, false)) return;
                    discardJournal(appStorage(), id);
                    queue.open(id, e.disk);
                    enter(e.disk, false, sectionId);
                  },
                },
                {
                  label: "Keep journal copy",
                  primary: true,
                  run: async () => {
                    const kept = { ...e.journal, revision: e.disk.revision + 1, updatedAt: now() };
                    if (await settle(kept, true)) return;
                    discardJournal(appStorage(), id);
                    queue.open(id, e.disk);
                    enter(kept, true, sectionId);
                  },
                },
              ],
            });
            return;
          }
          if (e instanceof DamagedJournal && saved) {
            const disk = saved;
            setChoice({
              title: "The recovery journal for this project is damaged.",
              body: "The saved copy opens fine. Export the journal's raw text if you want to look at it, or discard it and open the saved copy.",
              actions: [
                {
                  label: "Export journal",
                  keep: true,
                  run: () => download(e.key + ".txt", e.raw, "text/plain"),
                },
                {
                  label: "Discard and open",
                  primary: true,
                  destructive: true,
                  run: async () => {
                    if (await settle(disk, false)) return;
                    discardJournal(appStorage(), id);
                    queue.open(id, disk);
                    enter(disk, false, sectionId);
                  },
                },
              ],
            });
            return;
          }
          throw saved ? e : failure;
        }
        if (!p) throw failure;
        if (damaged && (await settle(p, p !== disk))) return;
        enter(p, p !== saved || hasJournal(id), sectionId);
        if (!saved)
          setNotice(
            "Opened a local recovery copy. Review your writing, then retry saving.",
          );
      } finally {
        opening.current = false;
      }
    },
    [enter, queue],
  );
  useEffect(() => {
    void run(async () => {
      await refreshLibrary();
      setPath(await storage.path());
      const last = lastProject();
      const choice = readSetting(launchSetting);
      if (last && choice === "tabs") await open(last);
    }).finally(() => setReadyForLinks(true));
  }, [open, refreshLibrary, run]);
  useEffect(() => {
    const before = () => {
      void queue.flush().catch(() => {});
    };
    window.addEventListener("blur", before);
    const unload = (e: BeforeUnloadEvent) => {
      if (status.state !== "saved") {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("blur", before);
      window.removeEventListener("beforeunload", unload);
    };
  }, [queue, status.state]);
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      const window = getCurrentWindow();
      const off = await window.onCloseRequested(async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
          await queue.flush();
          await quitBackup.current();

          await invoke("finish_quit");
        } catch (e) {
          setError("Close stopped because saving failed. " + String(e));
          setBusy(false);
        }
      });
      if (disposed) off();
      else unlisten = off;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [queue]);
  // Read by the quit listener below, so it sees the current tabs without re-subscribing.
  const quitBackup = useRef(() => Promise.resolve());
  quitBackup.current = () => backupOpenProjectsOnQuit(
    tabs,
    readSetting(backupFolderSetting),
    readSetting(backupKeepSetting),
  );
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let off: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      const unlisten = await listen("folio:quit-requested", () => {
        setBusy(true);
        void run(async () => {
          await queue.flush();
          await quitBackup.current();

          await invoke("finish_quit");
        }).finally(() => setBusy(false));
      });
      if (disposed) unlisten();
      else off = unlisten;
    });
    return () => {
      disposed = true;
      off?.();
    };
  }, [queue, run]);
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let off: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      const unlisten = await listen<{ id: string; error: string | null }>(
        "folio:mirror-status",
        ({ payload }) => {
          if (payload.id === current.current?.id)
            setMirrorError(payload.error ?? "");
        },
      );
      if (disposed) unlisten();
      else off = unlisten;
    });
    return () => {
      disposed = true;
      off?.();
    };
  }, []);
  /** HS9: a section goes into top-level section `group` (default Manuscript), below `after` when given. */
  const add = (kind: Entry["kind"], group?: string, after?: string) =>
    setNameDialog({
      title: kind === "section" ? "New section" : "New fragment",
      label: "Title",
      value: "",
      action: (title) => {
        const item = entry(kind, title);
        mutate((p) =>
          kind === "section"
            ? addSectionEntry(p, item, group, after)
            : { ...p, entries: [...p.entries, item] },
        );
        openEntry(item.id);
        if (kind === "section") sectionScrollRef.current?.afterStructure(item.id, "start"); // shown, the caret in it (SC-13)
        setDestination(kind === "fragment" ? "fragment-editor" : "manuscript");
        setMode("write");
      },
    });
  const snapshot = () =>
    setNameDialog({
      title: "Take snapshot",
      label: "Snapshot name",
      value: "",
      action: (name) => snapshotNow(name),
    });
  const exportCompleteProject = async () => {
    await queue.flush();
    const p = current.current ?? project;
    if (!p) return;
    const archive = await createProjectArchive(p, (id) => {
      const source = p.research?.sources.find((item) => item.snapshot?.assetId === id);
      return source
        ? storage.readPageCopy(p.id, source.id, id)
        : storage.readAsset(p.id, id);
    });
    download(p.title + ".json", archive, "application/json");
  };
  useGlobalKeys({ shortcuts, getCtx: () => appCtx(), editorRef, current, active });
  useTabSync({ project, active, mode, destination, locations, setTabs });
  useEffect(() => {
    if (project && destination === "bibliography" && !showBibliography(project))
      setDestination("manuscript");
  }, [project, destination]);
  const item = project?.entries.find((e) => e.id === active);
  const { bibliography, footnoteNumbers, inlineCitations, apa, citationContext, peekNote, insertFootnote, writerFootnotes } =
    useCitations({ project, projectSummary, destination, mode, editorRef, latestProject: current });
  useEffect(() => {
    if (project) saveSplit(project.id, split);
  }, [split, project?.id]);
  // A pane whose section is gone (an undone split, a merge, a deletion) or whose source lost its pdf
  // closes; the other panes stay open, and active follows the pane that is left on screen.
  useEffect(() => {
    if (!project || !split) return;
    const ids = project.entries.map((e) => e.id);
    const pruned = prune(split, ids, split.panes.some((pane) => pane.kind === "pdf") ? researchPdfHolderIds(project) : []);
    if (pruned === split) return;
    const survivor = survivingEntry(split, pruned, (id) => !ids.includes(id));
    splitRef.current = pruned;
    setSplit(pruned);
    if (survivor) setActive(survivor);
  }, [project, split]);
  // While split is set, active is always the focused pane's entry.
  const changeSplit = (next: Split | null) => {
    splitRef.current = next;
    setSplit(next);
    if (next) setActive(activeOf(next));
  };
  // Reads the split through a ref so jumps that run after a dialog or an
  // await still see the panes as they are now.
  const openEntry = (id: string) => {
    const open = splitRef.current;
    if (open) changeSplit(select(open, id));
    else setActive(id);
  };
  // Closes one pane; the others keep their documents, undo history and scroll position.
  // A divider moved: its two neighbours trade width. With two panes the first divider also sets the
  // global ratio, which seeds the next split that opens.
  const resizePanes = (index: number, position: number) => {
    const open = splitRef.current;
    if (!open) return;
    const next = setDivider(open, index, position);
    if (next.ratios.every((ratio, i) => ratio === open.ratios[i])) return;
    splitRef.current = next;
    setSplit(next);
    if (next.panes.length === 2) setSplitRatio(next.ratios[0]);
  };
  // After entries vanish: the entry still open in the panes that survive ("" with no split).
  const survivingEntry = (open: Split | null, pruned: Split | null, gone: (id: string) => boolean) =>
    !open ? "" : pruned ? activeOf(pruned) : open.panes.flatMap((pane) => (pane.kind === "entry" && !gone(pane.id) ? [pane.id] : []))[0] ?? "";
  const closeSplitPane = (index: number) => {
    if (!split) return;
    const closed = closePane(split, index);
    if (closed.split === split) return;
    splitRef.current = closed.split;
    setSplit(closed.split);
    setActive(closed.active);
  };
  // Sidebar navigation: a plain click opens the entry in the focused pane;
  // Cmd/Ctrl+click or the row's open-beside button opens it in the pane last
  // used when a split is open, otherwise in a new right pane.
  const selectEntry = (id: string, beside?: boolean, jump = true) => {
    let next = id;
    if (beside) {
      if (refuseThirdPane({ kind: "entry", id })) return;
      const opened = openBeside(split, active, { kind: "entry", id }, splitRatio);
      if (opened !== split) changeSplit(opened);
      next = opened ? activeOf(opened) : active;
    } else if (jump) visitSection(id, "start");
    else openEntry(id); // an action's own selection (a split or merge) is no jump: the view stays (SC-16)
    setPreview(null); // choosing a section leaves a version's pages, as Back does
    setDestination(
      current.current?.entries.find((e) => e.id === next)?.kind === "fragment"
        ? "fragment-editor"
        : "manuscript",
    );
    setMode("write");
  };
  // The live editor showing this entry in either pane, else null. Writes to an
  // open entry must go through it, or its next save overwrites them.
  const editorFor = (entryId: string): Editor | null => {
    // Same resolution as the render: a split that does not draw all its panes
    // has only the single Writer.
    const shown = sectionScrollRef.current?.state === "on" ? sectionScrollRef.current.liveIds().includes(entryId)
      : splitOn && split
      ? split.panes.some((pane) => pane.kind === "entry" && pane.id === entryId)
      : active === entryId;
    const editor = shown ? paneEditors.current[entryId] : null;
    return editor && !editor.isDestroyed ? editor : null;
  };
  // Research "Go to": show the footnote's section beside or in place of the
  // focused pane (as a sidebar click does), then select its marker. Research stays open.
  const goToFootnote = (footnoteId: string) => {
    const where = current.current && footnoteLocations(current.current).get(footnoteId);
    if (!where) return;
    pendingJump.current = null;
    pendingFootnote.current = null;
    if (!visitSection(where.entryId, "keep", (editor) => selectFootnoteMarker(editor, footnoteId)))
      pendingFootnote.current = { id: footnoteId, entryId: where.entryId };
    setMode("write");
  };
  // The full pre-delete project is retained so one Undo restores both the marker and its record.
  const deleteTextOnlyFootnote = (footnoteId: string) => void run(async () => {
    await queue.flush();
    const starting = current.current;
    const record = starting?.research?.footnotes.find((n) => n.id === footnoteId);
    if (!starting || !record || record.sourceId) return;
    await storage.snapshot(starting.id, "Before deleting a footnote");
    const before = current.current;
    const latestRecord = before?.research?.footnotes.find((n) => n.id === footnoteId);
    if (!before || before.id !== starting.id || !latestRecord || latestRecord.sourceId) return;
    const open = new Set<string>();
    for (const e of before.entries) {
      if (removeFootnoteMarkers(e.content, footnoteId) === e.content) continue;
      const editor = editorFor(e.id);
      if (!editor) continue;
      const ranges: { from: number; to: number }[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "footnoteReference" && String(node.attrs.id) === footnoteId)
          ranges.push({ from: pos, to: pos + node.nodeSize });
      });
      const chain = editor.chain();
      for (const r of ranges.reverse()) chain.deleteRange(r);
      chain.run();
      open.add(e.id);
    }
    mutate((p) => removeTextOnlyFootnote(p, footnoteId, open) ?? p);
    pushUndo({ label: `Delete footnote: ${footnoteId}`, before, after: current.current?.revision ?? before.revision, at: Date.now() });
    notifyUndo("Deleted footnote");
  });
  const writing =
    !!item &&
    mode !== "read" &&
    destination !== "comments" &&
    destination !== "bibliography";
  const rename = (e: Entry) => {
    const projectId = current.current?.id;
    setNameDialog({
      title: "Rename " + e.kind,
      label: "Title",
      value: e.title,
      action: (title) => {
        // SC-24: the entry may have gone, or another project opened, while the dialog was open: then nothing is renamed.
        if (current.current?.id !== projectId || !current.current?.entries.some((x) => x.id === e.id)) return;
        mutate((p) => ({
          ...p,
          entries: p.entries.map((x) =>
            x.id === e.id ? { ...x, title, updatedAt: now() } : x,
          ),
        }));
      },
    });
  };
  // A split showing a deleted entry closes; a surviving pane stays. In the scrolling view its writing pane follows the caret.
  const settleRemoval = (gone: ReadonlySet<string>, plan: RemovalPlan) => {
    const p = current.current!, open = plan?.nextCaret && splitRef.current ? select(splitRef.current, plan.nextCaret) : splitRef.current;
    const pruned = prune(open, p.entries.map((x) => x.id), researchPdfHolderIds(p));
    splitRef.current = pruned;
    setSplit(pruned);
    if (!sectionScrollRef.current?.finishRemoval(plan, p) && gone.has(activeRef.current))
      setActive(survivingEntry(open, pruned, (id) => gone.has(id)) || p.order[0] || p.entries[0]?.id || "");
  };
  const remove = (e: Entry) => void run(async () => {
    await queue.flush();
    const starting = current.current;
    if (!starting?.entries.some((x) => x.id === e.id)) return;
    await storage.snapshot(starting.id, `Before deleting “${e.title}”`);
    const before = current.current;
    if (!before || before.id !== starting.id || !before.entries.some((x) => x.id === e.id)) return;
    const plan = sectionScrollRef.current?.planRemoval(new Set([e.id])) ?? null;
    mutate((p) => ({
      ...p,
      entries: p.entries.filter((x) => x.id !== e.id),
      order: p.order.filter((x) => x !== e.id),
    }), undefined, { label: `Delete ${e.kind}: ${e.title}`, undo: true });
    settleRemoval(new Set([e.id]), plan);
    notifyUndo(`Deleted “${e.title}”`);
  });
  // Delete a selection of sections: one safety snapshot, one mutation, one Undo.
  const removeMany = (entries: Entry[]) => void run(async () => {
    await queue.flush();
    const starting = current.current;
    if (!starting) return;
    const wanted = new Set(entries.map((x) => x.id));
    const first = starting.entries.filter((x) => wanted.has(x.id));
    if (!first.length) return;
    if (first.length === 1) { remove(first[0]); return; }
    await storage.snapshot(starting.id, `Before deleting ${first.length} sections`);
    const before = current.current;
    if (!before || before.id !== starting.id) return;
    const gone = before.entries.filter((x) => wanted.has(x.id));
    if (!gone.length) return;
    if (gone.length === 1) { remove(gone[0]); return; }
    const ids = new Set(gone.map((x) => x.id));
    const plan = sectionScrollRef.current?.planRemoval(ids) ?? null;
    mutate((p) => ({
      ...p,
      entries: p.entries.filter((x) => !ids.has(x.id)),
      order: p.order.filter((x) => !ids.has(x)),
    }), undefined, { label: `Delete ${ids.size} sections`, undo: true });
    settleRemoval(ids, plan);
    notifyUndo(`Deleted ${ids.size} sections`);
  });
  // One Trash path: save first, snapshot, set aside with its date, and only then tidy up.
  // Returns whether the deletion date was saved. Shared by one project and a selection (MY58b).
  const setAsideOne = (id: string) => trashInOrder(id, {
    flush: () => (current.current?.id === id ? saveAll() : queue.flush()),
    snapshot: (pid, name) => storage.snapshot(pid, name),
    setAside: setAsideProject,
    afterSetAside: () => {
      discardJournal(appStorage(), id);
      forgetLastProject(id);
      if (tabsRef.current.some((t) => t.id === id)) markSetAside(id);
      setTabs((tabs) => tabs.filter((t) => t.id !== id));
      if (current.current?.id === id) {
        clearUndo();
        current.current = null;
        setProject(null);
        setDestination("manuscript");
      }
    },
  });
  const trashProject = async (id: string) => {
    setError("");
    try {
      const dated = await setAsideOne(id);
      await refreshLibrary();
      setNotice(dated ? "Moved to Recently deleted" : "Moved to Recently deleted, but the deletion date could not be saved.", {
        label: "Undo",
        run: async () => {
          setNotice("");
          await restoreProject(id);
          await refreshLibrary();
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  // A selection: one notice and one Undo that restores every project set aside before any failure.
  const trashProjects = async (ids: string[]) => {
    setError("");
    const done: string[] = [];
    let undated = false;
    let failure = "";
    for (const id of ids) {
      try {
        if (!(await setAsideOne(id))) undated = true;
        done.push(id);
      } catch (e) {
        failure = e instanceof Error ? e.message : String(e);
        break;
      }
    }
    try {
      await refreshLibrary();
    } catch (e) {
      failure ||= e instanceof Error ? e.message : String(e);
    }
    if (done.length) {
      setNotice(undated ? projectSelectionLabels.trashedUndated(done.length) : projectSelectionLabels.trashed(done.length), {
        label: "Undo",
        // Each project in its own try: one that cannot come back stays in the Trash and the rest still do.
        run: async () => {
          setNotice("");
          let failed = 0;
          for (const id of done) {
            try {
              await restoreProject(id);
            } catch {
              failed += 1;
            }
          }
          try {
            await refreshLibrary();
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          }
          if (failed) setError(projectSelectionLabels.notRestored(failed));
        },
      });
    }
    if (failure) setError(failure);
  };
  // HS9: `to` is the index among the entries of the section's own top-level section
  // (the whole manuscript when there are no custom sections).
  const reorder = (id: string, to: number) => { sectionScrollRef.current?.holdView(); mutate((p) => reorderInGroup(p, id, to)); };
  const addTopSection = () =>
    setNameDialog({
      title: "New header",
      label: "Title",
      value: "",
      action: (title) => mutate((p) => addGroup(p, title)),
    });
  const renameTopSection = (id: string) =>
    setNameDialog({
      title: "Rename header",
      label: "Title",
      value: groupTitle(current.current!, id),
      action: (title) => mutate((p) => renameGroup(p, id, title)),
    });
  const colourHeader = (id: string, colour: Swatch) =>
    // Each helper ignores the other's ids: built-in headers -> headerColours, custom -> groups[].colour.
    mutate((p) => setGroupColour(setHeaderColour(p, id, colour), id, colour));
  const deleteTopSection = (id: string) => {
    const name = groupTitle(current.current!, id);
    void run(async () => {
      await queue.flush();
      const starting = current.current;
      if (!starting?.groups?.some((group) => group.id === id)) return;
      await storage.snapshot(starting.id, `Before deleting header “${name}”`);
      const before = current.current;
      const currentName = before ? groupTitle(before, id) : name;
      if (!before || before.id !== starting.id || !before.groups?.some((group) => group.id === id)) return;
      mutate((p) => deleteGroup(p, id), undefined, { label: `Delete header: ${currentName}`, undo: true });
      notifyUndo(`Deleted header “${currentName}”. Its entries are in ${groupTitle(current.current!, "manuscript")}.`);
    });
  };
  const deleteSource = (id: string) => {
    const source = current.current?.research?.sources.find((item) => item.id === id);
    const research = current.current?.research;
    if (!source || !research) return;
    const result = removeSource(research, id);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    void run(async () => {
      await queue.flush();
      const starting = current.current;
      if (!starting) return;
      await storage.snapshot(starting.id, `Before deleting source “${source.title || "Untitled source"}”`);
      const before = current.current;
      if (!before || before.id !== starting.id) return;
      const currentSource = before.research?.sources.find((item) => item.id === id);
      const fresh = before.research && removeSource(before.research, id);
      if (!currentSource || !fresh) return;
      if ("error" in fresh) {
        setError(fresh.error);
        return;
      }
      const sourceTitle = currentSource.title || "Untitled source";
      mutate((p) => ({ ...p, research: fresh.data }), undefined, { label: `Delete source: ${sourceTitle}`, undo: true });
      // A pane showing the deleted source's PDF closes, as remove() does for an entry.
      const after = current.current!;
      const pruned = prune(splitRef.current, after.entries.map((x) => x.id), researchPdfHolderIds(after));
      splitRef.current = pruned;
      setSplit(pruned);
      notifyUndo(`Deleted source “${sourceTitle}”`);
    });
  };
  // Fragments have no order array: their order is their place in `entries` (saved as the header's entryIds).
  const reorderFragment = (id: string, to: number) =>
    mutate((p) => ({ ...p, entries: reorderKind(p.entries, "fragment", id, to) }));
  const reorderResearch = (list: "sources" | "notes", id: string, to: number) =>
    mutate((p) => {
      const r = p.research;
      if (!r) return p;
      const at = (items: { id: string }[]) => items.findIndex((x) => x.id === id);
      return {
        ...p,
        research:
          list === "sources"
            ? { ...r, sources: moveWithin(r.sources, at(r.sources), to) }
            : { ...r, notes: moveWithin(r.notes, at(r.notes), to) },
      };
    });
  // The fragment the last pointer click on the scissors made; its sidebar row slides in once.
  const [newFragmentId, setNewFragmentId] = useState<string>();
  const extract = (editor: Editor) => {
    const p = current.current;
    // Only the editor that shows the active entry may write it.
    if (editorFor(active) !== editor) return;
    const source = p?.entries.find((e) => e.id === active);
    const { from, to, empty } = editor.state.selection;
    if (!p || !source || source.kind !== "section" || empty) return;
    const content = editor.state.doc.cut(from, to).toJSON();
    const selected = editor.state.doc.textBetween(from, to, "\n");
    const fragment: Entry = {
      ...entry(
        "fragment",
        selected.trim().split(/\s+/).slice(0, 7).join(" ") ||
          "Untitled fragment",
      ),
      content,
      text: selected,
      origin: {
        sectionId: source.id,
        sectionTitle: source.title,
        from,
        to,
        context: source.text.slice(0, 160),
        removedAt: now(),
      },
    };
    let extractionTransaction: Transaction | undefined;
    const extracted = editor
      .chain()
      .setMeta("preventUpdate", true)
      .deleteRange({ from, to })
      .command(({ tr }) => { extractionTransaction = tr; return true; })
      .run();
    if (!extracted || !extractionTransaction) return;
    mutate((p) => ({
      ...p,
      entries: [
        ...p.entries.map((e) =>
          e.id === source.id
            ? {
                ...e,
                content: editor.getJSON(),
                text: editor.getText(),
                updatedAt: now(),
              }
            : e,
        ),
        fragment,
      ],
    }), { entryId: source.id, transaction: extractionTransaction }, { label: "Keep as fragment", undo: true, discrete: true });
    setNotice(
      "Selection kept in Fragments. Its original section and position are remembered.",
    );
    // A pointer click shows where the snip went; the shortcut stays still.
    if (pointerInput.current) {
      const button = document.activeElement?.closest(".extract") ?? document.querySelector(".extract");
      turnScissors(button?.querySelector("svg") ?? null);
      setNewFragmentId(fragment.id);
    }
  };
  const appendFragment = (fragment: Entry, target: string, open = true) => {
    const editor = mode === "write" ? editorFor(target) : null;
    if (editor) {
      // The open editor (either pane) owns this section's content; append
      // through it so its next save cannot overwrite the appended text.
      editor.commands.insertContentAt(
        editor.state.doc.content.size,
        fragment.content.content ?? [],
      );
      mutate((p) => ({
        ...p,
        entries: p.entries.map((e) =>
          e.id === fragment.id
            ? {
                ...e,
                uses: [
                  ...(e.uses ?? []),
                  { projectId: p.id, sectionId: target, date: now() },
                ],
              }
            : e,
        ),
      }));
      if (open) openEntry(target);
      setNotice("Fragment appended to the section. The original remains in Fragments.");
      return;
    }
    mutate((p) => ({
      ...p,
      entries: p.entries.map((e) => {
        if (e.id === fragment.id)
          return {
            ...e,
            uses: [
              ...(e.uses ?? []),
              { projectId: p.id, sectionId: target, date: now() },
            ],
          };
        if (e.id !== target) return e;
        const content = {
          type: "doc",
          content: [
            ...(e.content.content ?? []),
            ...(fragment.content.content ?? []),
          ],
        };
        return { ...e, content, text: textOf(content), updatedAt: now() };
      }),
    }));
    if (open) openEntry(target);
    setNotice("Fragment appended to the section. The original remains in Fragments.");
  };
  const insertFragment = (fragment: Entry) => {
    const editor = editorFor(active);
    const section = current.current?.entries.find((e) => e.id === active);
    if (!editor || !section || section.kind !== "section") {
      setNotice("Open a section and place the cursor to insert a fragment.");
      return;
    }
    editor
      .chain()
      .focus()
      .insertContent(fragment.content.content ?? [])
      .run();
    mutate((p) => ({
      ...p,
      entries: p.entries.map((e) =>
        e.id === fragment.id
          ? {
              ...e,
              uses: [
                ...(e.uses ?? []),
                { projectId: p.id, sectionId: section.id, date: now() },
              ],
            }
          : e,
      ),
    }));
    setNotice("Fragment inserted. The original remains in Fragments.");
  };
  const showVersions = (automatic = false, keepPreview = false) =>
    void run(async () => {
      await queue.flush();
      setHistory(automatic);
      if (!keepPreview) setPreview(null);
      setVersions(await storage.versions(current.current!.id, automatic));
    });
  const restoreVersion = (target: Project | null = preview, targetName = previewName) =>
    void run(async () => {
      if (!target || !current.current) return;
      if (target.id !== current.current.id) throw new Error("This version belongs to another project. Nothing was restored.");
      const fix = repairForRestore(target, targetName); // OW-5: a table that does not fit comes back repaired
      // The safety snapshot must hold exactly what is about to be replaced: if the project moved on
      // while it was being taken, take it again (never restore over writing the snapshot lacks).
      let settled = false;
      for (let attempt = 0; attempt < 3 && !settled; attempt++) {
        await queue.flush();
        const seen = current.current;
        const safetyId = await storage.snapshot(seen.id, "Before restoring " + targetName);
        settled = !!current.current && current.current.id === seen.id && current.current.revision === seen.revision;
        if (!settled) continue;
        // Same check restoreEntry makes: the snapshot must hold exactly the writing about to be replaced.
        const signature = (value: unknown) => JSON.stringify(value, (_key, item) =>
          item && typeof item === "object" && !Array.isArray(item)
            ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item);
        const safety = await storage.version(seen.id, safetyId, false);
        if (signature(safety) !== signature(seen))
          throw new Error("The safety snapshot did not match the current writing. Nothing was restored.");
      }
      if (!settled || !current.current)
        throw new Error("The project kept changing while the safety snapshot was taken. Nothing was restored.");
      if (target.id !== current.current.id) throw new Error("This version belongs to another project. Nothing was restored.");
      apply(withCommentRevisions(current.current, {
        ...(fix?.project ?? target),
        id: current.current.id,
        revision: current.current.revision + 1,
        updatedAt: now(),
      }));
      keptHistory.current?.restored();
      // Remount now, before the save: an editor still showing the old text must not write over the
      // restore, and a failed save must not leave that editor mounted.
      remountEditors();
      setSplit(null); // a whole-project restore can remove pane entries: close the split
      setActive(target.order[0] ?? "");
      setDestination("manuscript");
      setMode("write");
      setPreview(null);
      setVersions(null);
      await queue.flush();
      setNotice(
        "Version restored. Your previous writing is kept in a safety snapshot." + (fix ? " " + fix.notice : ""),
      );
    });
  const download = (filename: string, data: string, type: string) => {
    if (desktop) {
      void run(async () => {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const path = await save({ defaultPath: filename });
        if (path) {
          await invoke("export_file", { path, data });
          setNotice("Export saved.");
        }
      });
      return;
    }
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const create = (templateId = newProjectTemplateId() ?? "blank", folderId?: string) =>
    setNameDialog({
      title: "A new writing project",
      label: "Project title",
      value: "",
      action: async (title) => {
        await queue.flush();
        const template =
          [...writingTemplates, ...customTemplates].find(
            (t) => t.id === templateId,
          ) ?? writingTemplates[0];
        const p = newProject(title);
        p.templateId = template.id;
        p.documentSettings = { ...template.settings };
        if (template.citationStyle === "apa") p.research = { ...(p.research ?? emptyResearch()), citationStyle: "apa" };
        p.entries = template.sections.map((section) => ({
          ...entry("section", section.title),
          content: structuredClone(section.content),
          text: textOf(section.content),
        }));
        p.order = p.entries.map((e) => e.id);
        if (template.id === "chicago") {
          p.entries[0].content = {
            type: "doc",
            content: [
              {
                type: "paragraph",
                attrs: {
                  textAlign: "center",
                  firstLineIndent: "0",
                  spaceBefore: "144pt",
                  spaceAfter: "48pt",
                },
                content: [{ type: "text", text: title }],
              },
              ...["[Your name]", "[Course]", "[Instructor]", "[Date]"].map(
                (text) => ({
                  type: "paragraph",
                  attrs: { textAlign: "center", firstLineIndent: "0" },
                  content: [{ type: "text", text }],
                }),
              ),
            ],
          };
          p.entries[0].text = textOf(p.entries[0].content);
        }
        p.pageLayout = {
          mode: "pages",
          paper: "letter",
          margin: template.settings.marginInches * 96,
          zoom: 100,
        };
        setDestination("manuscript");
        setVersions(null);
        setPreview(null);
        setQuery("");
        startSession(p);
        apply(applyNewProjectDefaults(p));
        setActive(p.order[0]);
        setMode("write");
        rememberLastProject(p.id);
        await queue.flush();
        // FB4 "New project here": file it in the folder. A library that cannot be read is
        // never written over, and a failure here never undoes the new project.
        if (folderId)
          try {
            const library = parseLibrary(await storage.readLibrary());
            await storage.writeLibrary(fileProject(library, p.id, folderId));
          } catch {
            setError("Folders could not be saved.");
          }
      },
    });
  const importProject = async (file: File) => {
    const text = await file.text();
    const { project: p, assets } = await readProjectArchive(text);
    await queue.flush();
    const imported: Project = recoveredProject(p);
    await storage.createProjectWithAssets(imported, assets);
    queue.open(imported.id, imported);
    enter(imported, false);
  };
  const importWriting = async (file: File) => {
    // Mid-parse cancellation (Gate B F1 / T032): the preview may take a while
    // for large DOCX/HTML files, so show a cancellable "Importing writing"
    // dialog and pass an AbortSignal into previewWriting.
    const controller = new AbortController();
    importAbort.current?.abort();
    importAbort.current = controller;
    setImportBusy({ filename: file.name });
    try {
      const buffer = await file.arrayBuffer();
      if (controller.signal.aborted) return;
      const draft = await previewWriting(buffer, file.name, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setImportPreview(draft);
    } catch (e) {
      // A cancelled import is not an error: leave no dialog and no project.
      if (controller.signal.aborted || (e as { name?: string })?.name === "AbortError") return;
      throw e;
    } finally {
      if (importAbort.current === controller) importAbort.current = null;
      setImportBusy(null);
    }
  };
  const cancelImport = () => {
    importAbort.current?.abort();
    importAbort.current = null;
    setImportBusy(null);
  };
  const confirmImport = async (title: string) => {
    if (!importPreview) return;
    const imported = { ...importPreview.project, title };
    if (!imported.pageLayout)
      imported.pageLayout = {
        mode: "pages",
        paper: "letter",
        margin: (imported.documentSettings?.marginInches ?? 1) * 96,
        zoom: 100,
      };
    await queue.flush();
    const assets = ("assets" in importPreview && Array.isArray(importPreview.assets)) ? importPreview.assets : [];
    await storage.createProjectWithAssets(imported, assets);
    queue.open(imported.id, imported);
    enter(imported, false);
    setImportPreview(null);
  };
  const goLibrary = () =>
    void run(async () => {
      await saveAll();
      await refreshLibrary();
      clearUndo();
      current.current = null;
      setProject(null);
      setDestination("manuscript");
    });
  const addAnnotation = (kind: "comment" | "task" = "task") => {
    const editor = editorRef.current;
    const selectedEntry = current.current?.entries.find((e) => e.id === active);
    const projectId = current.current?.id;
    const quote =
      editor && !editor.state.selection.empty
        ? editor.state.doc.textBetween(
            editor.state.selection.from,
            editor.state.selection.to,
            "\n",
          )
        : "";
    const entryId = active;
    const capturedAnchor = editor && selectedEntry && !editor.state.selection.empty
      ? createCommentAnchor(editor.state.doc, editor.state.selection.from, editor.state.selection.to, selectedEntry.contentRevision ?? 0)
      : undefined;
    setNameDialog({
      title: kind === "comment" ? "Comment on selection" : "Add revision task",
      label: "Note",
      value: "",
      quote,
      action: (text) =>
        mutate((p) => {
          const live = p.entries.find((e) => e.id === entryId);
          if (p.id !== projectId || (capturedAnchor && (!live || (live.contentRevision ?? 0) !== capturedAnchor.entryRevision)))
            throw new Error("The passage changed while this comment was open. Select it again before adding a comment.");
          return { ...p, annotations: [
            ...(p.annotations ?? []),
            {
              id: crypto.randomUUID(),
              entryId,
              quote,
              text,
              resolved: false,
              createdAt: now(),
              kind,
              ...(capturedAnchor ? { anchor: capturedAnchor } : {}),
            },
          ] };
        }),
    });
  };
  const startReattachment = (annotation: Annotation) => {
    const p = current.current;
    const entry = p?.entries.find((e) => e.id === annotation.entryId);
    if (!p || !entry) return;
    pendingJump.current = null;
    setReattachment({ projectId: p.id, annotationId: annotation.id, entryId: entry.id, entryRevision: entry.contentRevision ?? 0, selection: null });
    visitSection(entry.id, "start");
    setMode("write");
    setDestination("manuscript");
  };
  const finishReattachment = () => {
    const editor = reattachment ? editorFor(reattachment.entryId) : null;
    const p = current.current;
    const entry = p?.entries.find((e) => e.id === reattachment?.entryId);
    if (!editor || !p || !entry || !reattachment || editor.state.selection.empty) return;
    if (p.id !== reattachment.projectId || (entry.contentRevision ?? 0) !== reattachment.entryRevision || !editor.state.doc.eq(editor.schema.nodeFromJSON(entry.content))) {
      setReattachment(null);
      setError("The passage changed during reattachment. Start again from Comments.");
      return;
    }
    const { from, to } = editor.state.selection;
    const quote = editor.state.doc.textBetween(from, to, "\n");
    if (!quote) return;
    const anchor = createCommentAnchor(editor.state.doc, from, to, entry.contentRevision ?? 0);
    if (!anchor) return;
    mutate((project) => ({ ...project, annotations: project.annotations?.map((a) => a.id === reattachment.annotationId ? { ...a, quote, anchor } : a) }));
    setReattachment(null);
    setDestination("comments");
    setNotice("Comment attached to the selected passage.");
  };
  const restoreEntry = (old: Entry, patch?: RestorePatch) =>
    void run(async () => {
      const before = current.current;
      const historical = preview;
      if (!before || !historical || historical.id !== before.id || !historical.entries.some((e) => e.id === old.id))
        throw new Error("Open a snapshot of this project before restoring a passage.");
      // Compare complete JSON state without relying on Rust/JavaScript key order.
      const signature = (value: unknown) => JSON.stringify(value, (_key, item) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item);
      const original = signature(before);
      const unchanged = () => {
        if (!current.current || signature(current.current) !== original)
          throw new Error("The project changed. Compare it again before restoring.");
      };
      const restoredAsIs = (p: Project): Project => {
        const research = mergeMissingResearch(p.research, historical.research);
        if (patch) return applyRestorePatch({ ...p, research }, patch);
        const live = p.entries.find((e) => e.id === old.id);
        const replacement = { ...structuredClone(old), updatedAt: now() };
        return { ...p,
          entries: live ? p.entries.map((e) => e.id === old.id ? replacement : e) : [...p.entries, replacement],
          order: !live && old.kind === "section" ? [...p.order, old.id] : p.order,
          research,
        };
      };
      // OW-5: a table that does not fit comes back repaired, as on opening.
      const fix = repairForRestore(restoredAsIs(before), previewName);
      const restored = (p: Project) => {
        const next = restoredAsIs(p);
        return (fix && repairForRestore(next, previewName)?.project) || next;
      };
      // Invalid/stale patches fail before creating a safety copy or changing prose.
      validateProject(restored(before));
      await queue.flush();
      unchanged();
      const safetyId = await storage.snapshot(before.id, "Before restoring passage");
      const safety = await storage.version(before.id, safetyId, false);
      validateProject(safety);
      if (signature(safety) !== original)
        throw new Error("The safety snapshot did not match the current writing. Nothing was restored.");
      unchanged();
      mutate((p) => {
        unchanged();
        const next = restored(p);
        validateProject(next);
        return next;
      });
      // Remount before the save so no editor with the old text stays mounted while it runs.
      remountEditors();
      openEntry(old.id);
      setDestination(old.kind === "fragment" ? "fragment-editor" : "manuscript");
      setMode("write");
      setVersions(null);
      setPreview(null);
      await queue.flush();
      setNotice("Restored with a checked safety snapshot." + (fix ? " " + fix.notice : ""));
    });
  const confirmSourceImport = async (selectedSources: CslImportResult["sources"], updates: SourceFieldUpdate[]) => {
    const before = current.current;
    const result = cslImportPreview;
    if (!before || !result || result.projectId !== before.id)
      throw new Error("The project changed. Review this source import again.");
    const zoteroMarks = result.zotero && result.zotero.mode !== "unchanged"
      ? result.zotero.removedSourceIds.length + result.zotero.backSourceIds.length : 0;
    if (!selectedSources.length && !updates.length && !zoteroMarks) return;
    if (selectedSources.some((source) => !result.sources.includes(source)))
      throw new Error("Choose only sources from this import preview.");
    const signature = (value: unknown) => JSON.stringify(value, (_key, item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item);
    const original = signature(before);
    const unchanged = () => {
      if (!current.current || signature(current.current) !== original)
        throw new Error("The project changed. Review this source import again.");
    };
    const research = before.research ?? { sources: [], notes: [], footnotes: [] };
    validateSourceMergeUpdates(research.sources, updates);
    const replacements = new Map<string, ReturnType<typeof mergeSourceFields>>();
    for (const update of updates) {
      const candidate = result.sources[update.candidateIndex];
      const targets = research.sources.filter((source) => source.id === update.existingSourceId);
      const source = targets[0];
      const shown = result.existingSources.find((source) => source.id === update.existingSourceId);
      const exact = result.review.exactDuplicates.find((row) => row.candidateIndex === update.candidateIndex);
      const possible = result.review.possibleMatches.find((row) => row.candidateIndex === update.candidateIndex);
      const allowed = exact?.existingSourceIds ?? possible?.matches.map((row) => row.existingSourceId) ?? [];
      if (!candidate || !source || !shown || !allowed.includes(source.id) || signature(source) !== signature(shown))
        throw new Error("A source changed or no longer matches this preview. Review the import again.");
      replacements.set(source.id, mergeSourceFields(source, candidate, update.fields));
    }
    const merged = { ...research, sources: [
      ...research.sources.map((source) => replacements.get(source.id) ?? source),
      ...selectedSources.map((source) => ({ ...source, id: crypto.randomUUID() })),
    ] };
    const nextResearch = result.zotero ? applyZoteroOutcome(merged, result.zotero) : merged;
    validateProject({ ...before, research: nextResearch });
    await queue.flush();
    unchanged();
    if (updates.length || zoteroMarks) {
      const safetyId = await storage.snapshot(before.id, "Before updating research sources");
      const safety = await storage.version(before.id, safetyId, false);
      validateProject(safety);
      if (signature(safety) !== original)
        throw new Error("The safety snapshot did not match the current writing. No sources were updated.");
      unchanged();
    }
    mutate((project) => { unchanged(); return { ...project, research: nextResearch }; });
    // Once applied, close the review even if persistence fails: retrying the
    // save queue must not apply the source additions a second time.
    setCslImportPreview(null);
    await queue.flush();
    setNotice(updates.length || zoteroMarks ? "Source choices applied with a checked safety snapshot." : "Selected sources added.");
  };
  const saveTemplate = () =>
    setNameDialog({
      title: "Save reusable template",
      label: "Template name",
      value: "",
      action: (name) => {
        const p = current.current!;
        setCustomTemplates((items) => [
          ...items,
          {
            id: crypto.randomUUID(),
            name,
            description: "Your saved section structure and document settings.",
            custom: true,
            settings: exportSettings(p.documentSettings),
            sections: p.order.map((id) => ({
              title: p.entries.find((e) => e.id === id)!.title,
              content: { type: "doc", content: [{ type: "paragraph" }] },
            })),
          },
        ]);
      },
    });
  const insertResearchNote = (note: { kind: string; text: string; sourceId?: string; locator?: string }) => {
    const editor = editorRef.current;
    if (!editor) return;
    const id = crypto.randomUUID();
    const project = current.current;
    if (!project) return;
    const insertion = buildQuoteInsertion(note, note.sourceId ? id : undefined);
    const amendment = note.sourceId ? {
      projectId: project.id,
      entryId: active,
      amend: (p: Project): Project => {
        const research = p.research ?? { sources: [], notes: [], footnotes: [] };
        return {
          ...p,
          research: {
            ...research,
            footnotes: [...research.footnotes, {
              id, text: "", sourceId: note.sourceId, locator: note.locator, form: "auto",
            }],
          },
        };
      },
    } : null;
    pendingContentChange.current = amendment;
    try {
      const after = positionAfterOuterQuote(editor.state.doc, editor.state.selection.from, insertion);
      if (after === null) editor.chain().focus().insertContent(insertion).run();
      else editor.chain().focus().insertContentAt(after, insertion).run();
    } finally {
      if (pendingContentChange.current === amendment) pendingContentChange.current = null;
    }
  };
  const sections =
    project?.order
      .map((id) => project.entries.find((e) => e.id === id)!)
      .filter(Boolean) ?? [];
  const { goalScope, goalMode, goalDay, goalBaseline, scopedWords, goals, hasGoals, patchGoal, patchGoalPreference } =
    useGoals({ project, projectSummary, mutate, setNotice, setError });
  const goalsNode = <WritingGoals goals={goals} />;
  const paneFooter = (entry: Entry, side: PaneName, first: boolean) => (
    <PaneFooter
      side={side}
      status={project?.pageLayout?.mode === "pages" ? viewing ? sectionScroll.viewPage : pageStatus[entry.id] ?? ONE_PAGE : undefined}
      words={words(entry.text)}
      characters={entry.text.length}
      goals={first && hasGoals ? goalsNode : undefined}
      items={footerChoice}
      sessionWords={sessionWordsOf(project)}
    />
  );
  // `pane` is set for a writer inside the split: its place from the left and how many panes there are.
  const renderWriter = (entry: Entry, pane?: { index: number; count: number }, scroll?: ScrollProps) =>
    renderPaneWriter({
      entry, pane, project, current, editorEpoch, editorEpochRef, pendingContentChange, pointerInput, mutate, notifyUndo,
      extract, addAnnotation, callbacksFor, shortcuts, focusMode, proseCheck, setFocusMode, setProseCheck, resolveAsset,
      onInsertImage, footnoteNumbers, inlineCitations, peekNote, writerFootnotes, focusedEntryId, splitOn, splitToolbar, cardFits, openCard,
      setDestination, setFullResearch, setFocusFootnote, setFocusSource, setResearchEpoch, setResearchTab, reattachment,
      setReattachment, setNameDialog, setPageStatus, scroll, pausedHistory: sectionScroll.pausedHistory, paneStatus: sectionScroll.paneStatus,
    });
  // Split view panes, resolved from the split state; a pane whose entry is missing falls back to one pane.
  const splitSources = (content: PaneContent) =>
    content.kind === "pdf"
      ? project?.research?.sources.find((source) => source.id === content.sourceId) ??
        standalonePdfSource(project?.research?.pdfs?.find((pdf) => pdf.id === content.sourceId))
      : undefined;
  const splitOn = !!split && !!project && split.panes.every((pane) => pane.kind === "pdf" || project.entries.some((e) => e.id === pane.id));
  // The entry whose pane has focus (the single pane's entry with no split).
  const focusedEntryId = splitOn && split ? activeOf(split) : active;
  // What the sidebar lights (wave 4 B1): what is on screen -- every drawn split
  // pane (a PDF pane as its `pdf:<sourceId>` row), else the main pane's entry;
  // nothing on a destination page.
  const openIds = new Set<string>();
  if (writing) {
    if (splitOn && split) {
      for (const pane of split.panes) openIds.add(pane.kind === "entry" ? pane.id : `pdf:${pane.sourceId}`);
    } else if (active) openIds.add(active);
  }
  const { readActiveId, spyProgress, scrollToSection } = useSidebarSpy({ mode, sections, writing });
  focusedEntry.current = focusedEntryId;
  useEffect(() => {
    const editor = paneEditors.current[focusedEntryId] ?? null;
    if (editorRef.current !== editor) editorReady(editor, focusedEntryId);
  }, [focusedEntryId, editorReady]);
  const { floatFitRaw, floatFit, cardFits, showCard, setCardLow, noticeClear } = useFloatLayout({
    workspaceRef, mode, writing, versions, project, destination, active, focusMode, split, floating, asideWidth, fullResearch,
    sidebarMax: SIDEBAR_MAX, sidebarPinned: dock.pinned,
  });
  const pageLayout = project?.pageLayout ?? defaultPageLayout;
  const workspace = useWorkspaceFit({
    rowRef: appRef, dock, floatFits: floating && floatFit.fits, panes: panesOf(split),
    pageWidth: paperGeometry(pageLayout).width, zoom: pageLayout.zoom, panelWidth: destination === "fragments" || (destination === "research" && !showCard) ? asideWidth : null,
  });
  const panelWidth = workspace.panelWidth ?? asideWidth;
  const pointerInput = usePointerInput();
  const sectionScroll = useSectionScroll({ project, item, settingsOpen, writing, preview: !!preview, split, splitOn, editorEpoch, setActive: openEntry, setPageStatus,
    bridge: { current, editorEpochRef, pendingContentChange, pointerInput, mutate, notifyUndo }, registerEditor, editors: paneEditors, kept: keptHistory });
  sectionScrollRef.current = sectionScroll;
  const visitSection = useSectionJumps(project, pendingReveal, sectionScroll, openEntry, editorFor);
  const researchAside = useRef<HTMLElement>(null);
  useResearchAsideEntrance(researchAside, destination === "research" && !showCard, () => pointerInput.current);
  useProjectSwapMotion(!!project, () => pointerInput.current);
  // SC-11: in the scrolling view the viewed section (not the caret's) is the one the top bar, the lit row and the
  // footer name; beside a PDF its `pdf:` row stays lit too.
  const viewing = sectionScroll.state === "on";
  const viewedItem = viewing ? project?.entries.find((e) => e.id === sectionScroll.viewId) ?? item : item;
  if (viewing && writing) {
    for (const id of [...openIds]) if (!id.startsWith("pdf:")) openIds.delete(id);
    openIds.add(sectionScroll.viewId);
  }
  // RS-10: `from` is the control that opened the card; a click in WebKit does not focus it, so activeElement is not enough.
  const openCard = (footnoteId?: string, from?: Element) => {
    cardReturn.current = from ?? document.activeElement;
    setCardAnimate(pointerInput.current);
    setCardFootnote(footnoteId);
    setFullResearch(false);
    setCardEpoch((n) => n + 1);
  };
  const historyProps = makeHistoryProps({ versions, history, showVersions, setVersions, snapshot, run, project, current, setPreview, setPreviewName, setPreviewAt, restoreVersion });
  // Command palette (E3w). A modal that is up (or opens) keeps the palette shut:
  // the palette sits below .modal-backdrop in z-order.
  const modalOpen = !!(nameDialog || choice || importBusy || importPreview || cslImportPreview || preview);
  useEffect(() => {
    if (modalOpen) setPaletteOpen(false);
  }, [modalOpen]);
  const goToDestination = (id: string) => {
    // Settings is a popover over whatever is on screen: nothing else changes.
    if (id === "settings") { setSettingsOpen(true); return; }
    if (id === "research") openCard();
    setPreview(null);
    setDestination(id);
    setFocusSource(undefined);
    if (id === "read") setMode("read");
    else if (id !== "history") setMode("write");
    if (id === "history") showVersions();
  };
  const goTo = (id: string) => {
    if (id === "bibliography") { setDestination("bibliography"); setMode("write"); }
    else goToDestination(id);
  };
  const snapshotNow = async (name: string) => {
    await queue.flush();
    await storage.snapshot(current.current!.id, name);
    setNotice(`Snapshot “${name}” saved.`);
    if (versions) setVersions(await storage.versions(current.current!.id, history));
  };
  const appCommands = {
    save: () => void run(saveAll),
    // A personalword://open link. Only ids in the saved project list open (a project in the Trash,
    // or one whose journal outlived it, is never brought back); busy screens refuse with a notice.
    openProjectLink: readyForLinks
      ? async (projectId: string, sectionId: string | null) => {
          if (modalOpen || importBusy || busy || versions || preview)
            return setNotice("Finish what is open first -- then open the link again.");
          if (opening.current)
            return setNotice("Another project is opening -- open the link again in a moment.");
          // The project already on screen: no reload, so its undo history and unsaved typing stay.
          if (current.current?.id === projectId) {
            if (!sectionId) return;
            if (current.current.entries.some((e) => e.id === sectionId && e.kind === "section")) selectEntry(sectionId);
            else setNotice("That section was not found.");
            return;
          }
          await run(async () => {
            const { projects } = await storage.list();
            if (!projects.some((s) => s.id === projectId))
              return setNotice("That project is not in your list (it may be in Recently deleted).");
            await open(projectId, sectionId);
            const opened = current.current;
            if (sectionId && opened?.id === projectId && !opened.entries.some((e) => e.id === sectionId && e.kind === "section"))
              setNotice("Opened the project -- that section was not found.");
          });
        }
      : undefined,
    trashProject,
    toggleSidebar: () => window.dispatchEvent(new Event("personal-word:toggle-sidebar")),
    findInProject: () =>
      document.querySelector<HTMLInputElement>('[aria-label="Search project"]')?.focus(),
    newSection: () => { if (current.current) add("section"); },
    newFragment: () => add("fragment"),
    addHeader: addTopSection,
    askSnapshot: () => { if (current.current) snapshot(); },
    openExport: () => { if (current.current) setExportMenuOpen(true); },
    toggleAppearance: () =>
      setAppearance((a) => ({
        ...a,
        theme: nextTheme(a.theme, window.matchMedia("(prefers-color-scheme: dark)").matches),
      })),
    togglePalette: () => {
      if (paletteOpen) setPaletteOpen(false);
      else if (!modalOpen) {
        setPaletteAnimate(pointerInput.current);
        setPaletteOpen(true);
      }
    },
  };
  // Everything an action can reach. Rebuilt each render; the editor is read when asked for.
  const appCtx = (): AppContext => ({
    get project() { return current.current ?? project; },
    get activeEntryId() { return activeRef.current; },
    get editor() { return editorRef.current; },
    get writer() { return paneWriters.current[focusedEntry.current] ?? undefined; },
    onProjects: !project,
    mutate: (change, opts) => mutate(change, undefined, opts),
    select: (entryId) => { selectEntry(entryId, false, false); if (structuralSelect.current) sectionScroll.afterStructure(entryId, "keep"); structuralSelect.current = false; },
    go: goTo,
    canGo: (id) => id !== "bibliography" || (!!project && showBibliography(project)),
    openSettings: (tab) => {
      setSettingsOpen(true);
      if (tab) openSettingsTab(tab);
    },
    notify: (text, action) => setNotice(text, action),
    snapshot: snapshotNow,
    refreshLibrary,
    app: appCommands,
  });
  const actionCtx = appCtx();
  const paletteCommands = buildPaletteCommands({ project, actionCtx, appCtx, selectEntry });
  const closeCard = () => {
    setDestination("manuscript");
    const back = cardReturn.current;
    cardReturn.current = null;
    const editor = editorRef.current;
    if (back && back.isConnected && back !== document.body && !editor?.view.dom.contains(back))
      (back as HTMLElement).focus();
    else editor?.commands.focus();
  };
  // The card's box: floatFit is in viewport px; the card sits inside .workspace.
  useLayoutEffect(() => {
    const el = cardBox.current;
    const box = workspaceRef.current?.getBoundingClientRect();
    if (!el || !box || !showCard) return;
    const top = Math.max(0, floatFitRaw.top - box.top);
    el.style.top = top + "px";
    el.style.setProperty("--card-max-height", Math.max(0, floatFitRaw.bottom - floatFitRaw.top - FLOAT_GAP) + "px");
  }, [showCard, floatFitRaw.top, floatFitRaw.bottom]);
  // Measured when a toast appears: does the card reach the toast's band (16 px inset, up to 80 px tall)?
  useLayoutEffect(() => {
    const r = showCard && notice ? cardBox.current?.getBoundingClientRect() : undefined;
    setCardLow(!!r && r.bottom + FLOAT_GAP > window.innerHeight - FLOAT_GAP - 80);
  }, [notice, showCard]);
  const settingsPage = (
    <SettingsPage
      project={project}
      mutate={mutate}
      storagePath={path}
      onShowPath={setNotice}
      shortcuts={shortcuts}
      onShortcuts={changeShortcuts}
      onRowHidden={(id) => {
        if ((destination as string) === id) {
          setDestination("manuscript");
          setMode("write");
        }
      }}
      goalScope={goalScope}
      goalMode={goalMode}
      goalDay={goalDay}
      baselineWords={goalBaseline?.words ?? scopedWords}
      onPatchGoal={patchGoal}
      onPatchGoalPreference={patchGoalPreference}
      customTemplates={customTemplates}
      onChooseTemplate={(id) => create(id)}
      onSaveTemplate={saveTemplate}
      onDeleteTemplate={(id) => setCustomTemplates((items) => items.filter((t) => t.id !== id))}
    />
  );
  return (
    <AppContextProvider value={actionCtx}>
    <div className="app-shell">
      <OverlayHost />
      <ProjectTabs
        tabs={tabs}
        activeId={project?.id ?? ""}
        onSelect={(id) => void run(() => open(id))}
        onLibrary={goLibrary}
        onReorder={(from, to) => setTabs((t) => reorderList(t, from, to))}
        onClose={(id) =>
          void run(async () => {
            await queue.flush();
            setTabs((t) => t.filter((x) => x.id !== id));
            if (project?.id === id) {
              await refreshLibrary();
              clearUndo();
              current.current = null;
              setProject(null);
            }
          })
        }
      />
      <div className="app" ref={appRef}>
        {!project ? (
          <LibraryHome
            library={library}
            libraryListed={libraryListed}
            customTemplates={customTemplates}
            create={create}
            palette={appearance.palette}
            run={run}
            open={open}
            trashProject={trashProject}
            trashProjects={trashProjects}
            importProject={importProject}
            importWriting={importWriting}
            busy={busy}
            importBusy={importBusy}
            importPreview={importPreview}
            nameDialog={nameDialog}
            choice={choice}
            setError={setError}
            setSettingsOpen={setSettingsOpen}
            damagedJournals={damagedJournals}
            download={download}
            damagedFolders={damagedFolders}
            path={path}
            onDiscardJournal={(d) =>
              void run(async () => {
                discardJournal(
                  appStorage(),
                  d.key.slice(journalKey("").length),
                );
                await refreshLibrary();
              })
            }
            onSetAside={(id) =>
              void run(async () => {
                await storage.delete(id);
                await refreshLibrary();
              })
            }
          />
        ) : (
          <>
            <ProjectSidebar
              key={project.id}
              onGoToFootnote={goToFootnote}
              newFragmentId={newFragmentId}
              project={project}
              activeDestination={destination} cardOpen={showCard}
              openIds={openIds}
              readActiveId={readActiveId}
              {...makeSidebarHandlers({ project, preview, setPreview, scrollToSection, selectEntry, revealSection: sectionScroll.state === "on" ? sectionScroll.revealSection : null, setSettingsOpen, openCard: () => openCard(undefined, document.querySelector('.group-title[data-row-id="research"]') ?? undefined), setDestination, setFocusSource, setMode, setFullResearch, setResearchTab, setFocusFootnote, setResearchEpoch, addAnnotation, snapshot, mutate })}
              spyProgress={spyProgress}
              activeResearchId={destination === "research" ? focusSource : undefined}
              groupOrder={project.sidebarOrder}
              hiddenGroups={project.sidebarHidden ?? []}
              onGroupOrder={(sidebarOrder) =>
                mutate((p) => ({ ...p, sidebarOrder }))
              }
              onBottomOrder={(bottomOrder) =>
                mutate((p) => ({ ...p, bottomOrder }), undefined, {
                  label: "Reorder sidebar features",
                  undo: true,
                })
              }
              collectionItems={sidebarCollections(project)}
              active={viewing ? sectionScroll.viewId : active}
              mode={mode}
              query={query}
              onQuery={setQuery}
              onRenameProject={(title) => mutate((p) => ({ ...p, title }))}
              hoverReveal={hoverReveal}
              floating={floating}
              floatFit={floatFit}
              tucked={workspace.tucked}
              onBringBack={workspace.bringBack}
              onDock={setDock}
              onAdd={add}
              onOpenBeside={(target) => {
                if (target.kind === "entry") selectEntry(target.id, true);
                else openPdfBeside(target.sourceId);
              }}
              onRename={rename}
              onDelete={remove}
              onDeleteMany={removeMany}
              onDeleteSource={deleteSource}
              onReorder={reorder}
              onAddGroup={addTopSection}
              onRenameGroup={renameTopSection}
              onResetGroupName={(id) => mutate((p) => renameGroup(p, id, ""))}
              headerColours={appearance.palette === "color" ? effectiveSections : undefined}
              onHeaderColour={colourHeader}
              onDeleteGroup={deleteTopSection}
              onMoveToGroup={(entryId, groupId) => mutate((p) => moveEntryToGroup(p, entryId, groupId))}
              onReorderFragment={reorderFragment}
              onReorderResearch={reorderResearch}
              onRead={() => {
                setPreview(null);
                setMode("read");
                setDestination("read");
              }}
              onVersions={() => showVersions()}
            />
            <main className="workspace" aria-busy={busy} ref={workspaceRef}>
              <Topbar
                writing={writing}
                item={viewedItem}
                rename={rename}
                remove={remove}
                destination={destination}
                status={status}
                healthAt={healthAt}
                setHealthAt={setHealthAt}
                project={project}
                exportProject={current.current ?? project}
                exportMenuOpen={exportMenuOpen}
                setExportMenuOpen={setExportMenuOpen}
                setNotice={setNotice}
                setError={setError}
                mutate={mutate}
                exportCompleteProject={exportCompleteProject}
                goToFootnote={goToFootnote}
                snapshot={snapshot}
              />
              <ReadSectionNav mode={mode} sections={sections} activeId={readActiveId} />
              <MainPane
                preview={preview}
                previewName={previewName}
                previewAt={previewAt}
                project={project}
                restoreVersion={restoreVersion}
                restoreEntry={restoreEntry}
                setPreview={setPreview}
                destination={destination}
                bibliography={bibliography}
                reader={reader}
                setReader={setReader}
                mutate={mutate}
                addAnnotation={addAnnotation}
                startReattachment={startReattachment}
                mode={mode}
                citationContext={citationContext}
                download={download}
                footnoteNumbers={footnoteNumbers}
                inlineCitations={inlineCitations}
                apa={apa}
                openEntry={openEntry}
                peekNote={peekNote}
                resolveAsset={resolveAsset}
                sections={sections}
                setMode={setMode}
                item={item}
                changeSplit={changeSplit}
                closeSplitPane={closeSplitPane}
                finishReattachment={finishReattachment}
                insertResearchNote={insertResearchNote}
                paneFooter={paneFooter}
                reattachment={reattachment}
                renderWriter={renderWriter}
                scroll={sectionScroll.scrollProps}
                resizePanes={resizePanes}
                setDestination={setDestination}
                setReattachment={setReattachment}
                setSplitToolbar={setSplitToolbar}
                split={split}
                splitOn={splitOn}
                splitSources={splitSources}
                add={add}
                onCommentJump={(annotation) => {
                    const jump = { id: annotation.id, entryId: annotation.entryId };
                    pendingFootnote.current = pendingJump.current = null;
                    if (!visitSection(jump.entryId, "keep", (editor) => { pendingJump.current = jump; editorReady(editor, jump.entryId); }))
                      pendingJump.current = jump;
                    setMode("write");
                    setDestination("manuscript");
                    setNotice(annotation.quote ? "Opened commented passage." : "Opened section.");
                  }}
                onResearchChange={(update) => { if (current.current?.id !== project.id) return; mutate((p) => ({ ...p, research: update(p.research ?? emptyResearch()) })); }}
              />
              {!(splitOn && item && mode !== "read") && (
                <PaneFooter
                  side="single"
                  status={writing && project.pageLayout?.mode === "pages" ? viewing ? sectionScroll.viewPage : (item && pageStatus[item.id]) || ONE_PAGE : undefined}
                  words={(writing && !preview) || mode === "read"
                    ? mode === "read" ? sections.reduce((n, e) => n + words(e.text), 0) : words(viewedItem?.text ?? "")
                    : undefined}
                  characters={(writing && !preview) || mode === "read" ? viewedItem?.text.length ?? 0 : undefined}
                  goals={hasGoals ? goalsNode : undefined}
                  items={footerChoice}
                  sessionWords={sessionWordsOf(project)}
                />
              )}
              {showCard && (
                <CitationCardFloat
                  cardBox={cardBox}
                  cardEpoch={cardEpoch}
                  project={project}
                  currentRef={current}
                  mutate={mutate}
                  onInsertFootnote={editorRef.current ? insertFootnote : undefined}
                  cardFootnote={cardFootnote}
                  citationContext={citationContext}
                  width={floatFitRaw.right.width}
                  animateIn={cardAnimate}
                  setFocusSource={setFocusSource}
                  setFocusFootnote={setFocusFootnote}
                  setResearchTab={setResearchTab}
                  setResearchEpoch={setResearchEpoch}
                  setFullResearch={setFullResearch}
                  onClose={closeCard}
                />
              )}
            </main>
            {(destination === "fragments" || (destination === "research" && !showCard)) && (
              <AsideResizer
                width={panelWidth}
                onWidth={(width) => {
                  workspace.choosePanel(); // a deliberate width holds until the next window resize (W22)
                  setAsideWidth(clampAside(width));
                }}
              />
            )}
            {destination === "fragments" && (
              <FragmentAside
                appendFragment={appendFragment}
                asideWidth={panelWidth}
                currentRef={current}
                insertFragment={insertFragment}
                item={item}
                mode={mode}
                mutate={mutate}
                openEntry={openEntry}
                project={project}
                remove={remove}
                run={run}
                sections={sections}
                setDestination={setDestination}
                setMode={setMode}
                setNotice={setNotice}
                split={split}
              />
            )}
            {destination === "research" && !showCard && (
              <ResearchAside
                asideRef={researchAside}
                asideWidth={panelWidth}
                attachPdf={attachPdf}
                bibliography={bibliography}
                citationContext={citationContext}
                currentRef={current}
                deleteTextOnlyFootnote={deleteTextOnlyFootnote}
                focusFootnote={focusFootnote}
                focusSource={focusSource}
                goToFootnote={goToFootnote}
                insertResearchNote={insertResearchNote}
                memory={researchMemory}
                mutate={mutate}
                onFlush={() => queue.flush()}
                onInsertFootnote={editorRef.current ? insertFootnote : undefined}
                openPdfBeside={openPdfBeside}
                project={project}
                reorderResearch={reorderResearch}
                researchEpoch={researchEpoch}
                researchTab={researchTab}
                setCslImportPreview={setCslImportPreview}
                setDestination={setDestination}
                setFullResearch={setFullResearch}
                uploadPdf={uploadPdf}
              />
            )}
            <HistoryAside {...historyProps} />
          </>
        )}
        {(error || status.state === "error" || mirrorError) && (
          <ErrorBanner error={error} status={status} mirrorError={mirrorError} run={run} saveAll={saveAll} refreshLibrary={refreshLibrary} setError={setError} />
        )}
        {notice && (
          <Notice
            text={notice.text}
            action={notice.action}
            style={noticeClear(panelWidth) ? { right: `calc(${noticeClear(panelWidth)}px + var(--space-4))` } : undefined}
            onDismiss={() => setNotice("")}
          />
        )}
        <CommandPalette
          open={paletteOpen}
          commands={paletteCommands}
          animateIn={paletteAnimate}
          onClose={() => setPaletteOpen(false)}
        />
        {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)}>{settingsPage}</SettingsDialog>}
        <ProjectDialogs name={nameDialog} choice={choice} busy={busy} setName={setNameDialog} setChoice={setChoice} setBusy={setBusy} run={run} />
        <ImportDialogs importBusy={importBusy} cancelImport={cancelImport} importPreview={importPreview} busy={busy} setImportPreview={setImportPreview} setBusy={setBusy} run={run} confirmImport={confirmImport} cslImportPreview={cslImportPreview} setCslImportPreview={setCslImportPreview} confirmSourceImport={confirmSourceImport} />
      </div>
    </div>
    </AppContextProvider>
  );
}
