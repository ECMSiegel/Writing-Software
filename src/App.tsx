import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Editor } from "@tiptap/react";
import { closeHistory } from "@tiptap/pm/history";
import { invoke } from "@tauri-apps/api/core";
import {
  entry,
  validateProject,
  words,
  type Project,
  type Entry,
  type Summary,
  type Version,
  type Annotation,
} from "./model";
import { working } from "./app/atWork";
import { makeCarryFile } from "./app/carryFile";
import { useProjectActions } from "./app/useProjectActions";
import { saveFile } from "./native/saveFile";
import { desktop, storage } from "./storage";
import {
  DamagedJournal,
  recover,
  sameStored,
  SaveQueue,
  scanJournals,
  type SaveStatus,
  wordsOf,
} from "./save-queue";
import { keepStrayEntries, recoveryChoice, setAsideFromLibrary, trashedJournal, trashedNotice, type Stopped } from "./app/recoveryChoices";
import "./components/split.css";
import "./components/pane-footer.css";
import { PaneFooter } from "./components/PaneFooter";
import { useSidebarSpy } from "./app/useSidebarSpy";
import { useFloatLayout } from "./app/useFloatLayout";
import { FLOAT_GAP, type Room } from "./components/floating";
import { emptyResearch } from "./research/types";
import { rideWith, type ProjectRider } from "./editor/projectRider";
import {
  activeOf,
  closePane,
  openBeside,
  prune,
  select,
  setDivider,
  type PaneContent,
  type Split,
} from "./split";
import { useGoals } from "./app/useGoals";
import { useProjectAssets } from "./app/useProjectAssets";
import { useProjectMutation } from "./app/useProjectMutation";
import { editsHeld, noteRefusedEdit, registerSaveSource } from "./app/saveGate";
import { makeQuit } from "./app/quit";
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
import { useEntryActions } from "./app/useEntryActions";
import { renderPaneWriter } from "./app/paneWriter";
import { useSectionScroll, type KeptHistory } from "./app/useSectionScroll";
import { useSectionJumps, type PendingReveal } from "./app/useSectionJumps";
import { useContents } from "./app/useContents";
import { makeCommentJump, resolvePendingJump } from "./app/commentJump";
import { hasTypedComment, selectComment, setDeletedOpen } from "./comments/commentViewStore";
import { claimSlot, type MountToken } from "./app/mountRegistry";
import type { ScrollProps } from "./editor/WriterShell";
import { WritingGoals } from "./components/WritingGoals";
import { createProjectIndex } from "./derived/projectIndex";
import { footnoteLocations } from "./derived/footnoteLocations";
import { removeFootnoteMarkers, removeTextOnlyFootnote } from "./research/removeFootnote";
import { addSectionEntry, moveEntryToGroup, renameGroup } from "./organization/groups";
import { ProjectSidebar } from "./components/ProjectSidebar";
import { reorder as reorderList } from "./components/dragReorder";
import { MainPane } from "./app/MainPane";
import {
  applyAppearance,
  nextTheme,
} from "./appearance";
import { setShortcutOverrides, useShortcutOverrides, type ShortcutOverrides } from "./shortcuts/store";
import { trashInOrder } from "./actions/trashOrder";
import { projectSelectionLabels } from "./actions/defs/projectSelection";
import { restoreProject, setAsideProject } from "./native/trash";
import { AppContextProvider, type AppContext, type WriterCommands } from "./actions/context";
import type { NoticeAction } from "./components/Notice";
import NoticeSlot from "./components/NoticeSlot";
import { clearNotice, current as noticeNow, dropUndo, postNotice, subscribe as onNotices, type UndoFor } from "./components/noticeQueue";
import { adoptTimeline, dropTimeline, redoAvailable, setUndoProject, undoAvailable } from "./undo/timeline";
import { OverlayHost } from "./app/OverlayHost";
import { CommandPalette } from "./components/CommandPalette";
import { landEditor, requestArrival } from "./editor/arrival";
import { positionAfterOuterQuote } from "./editor/insertQuote";
import { buildQuoteInsertion, createCommentAnchor, resolveCommentAnchor } from "./editor/commentAnchors";
import type { SourceFieldUpdate } from "./research/CslImportPreview";
import type { CslImportResult } from "./research/cslImport";
import { mergeSourceFields, validateSourceMergeUpdates } from "./research/sourceMerge";
import { applyZoteroOutcome } from "./research/zoteroApply";
import type { ZoteroImportResult } from "./research/zotero";
import { ProjectTabs } from "./components/ProjectTabs";
import { AsideHost, slotOccupant } from "./app/AsideHost";
import { closeDocumentSetup, useDocumentSetup } from "./app/useDocumentSetup";
import type { ResearchMemory } from "./app/ResearchAside";
import { isAside } from "./app/destinations";
import { usePanels, useStepAside, type Panel } from "./app/panelRequest";
import { clampAside, useDividerDrag } from "./app/asideResizer";
import { CARD_NEED } from "./app/workspaceFit";
import { useCommentView } from "./comments/commentViewStore";
import { addComment, COMMENT_LABELS, reattachComment } from "./organization/commentOps";
import { forget } from "./editor/commentMemory";
import { exportSettings } from "./research/documentSettingsDefaults";
import type { WritingTemplate } from "./templates";
import type { ManuscriptPreview } from "./import/manuscript";
import type { ImportDraft } from "./import/ImportPreview";
import { ProjectDialogs, type NameDialog, type ChoiceDialog } from "./app/ProjectDialogs";
import "./organization/organization.css";
import "./history/history.css";
import SettingsPage, { openSettingsTab } from "./settings/SettingsPage";
import { SettingsDialog } from "./settings/SettingsDialog";
import { bindProject, readSetting, useSetting } from "./settings/store";
import { appearance as appearanceSetting } from "./settings/defs/appearance";
import { launch as launchSetting } from "./settings/defs/launch";
import { footerItems } from "./settings/defs/footer";
import { Topbar } from "./app/Topbar";
import { ReadSectionNav } from "./app/ReadSectionNav";
import { markSetAside } from "./app/setAside";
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
import { panesOf, useWorkspaceFit } from "./app/useWorkspaceFit";
import { useOpenBeside } from "./app/useOpenBeside";
import { readSidebarPreferences } from "./sidebarPreferences";
import { defaultPageLayout, paperGeometry } from "./editor/formatting";
import { buildPaletteCommands } from "./app/paletteCommands";
import type { PaneName } from "./app/panes";
import { useCitations } from "./app/useCitations";
import { showBibliography } from "./research/showBibliography";
import { sidebarCollections } from "./organization/sidebarCollections";
import { researchPdfHolderIds, standalonePdfSource } from "./research/pdfHolders";
import { selectFootnoteMarker } from "./editor/selectFootnoteMarker";
import { useProjectSwapMotion } from "./research/pageMotion";
import { useFragmentActions } from "./app/useFragmentActions";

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
  const { destination, request, shown: wanted, setDestination: go, closePanel, resetPanels } = usePanels();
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
    if (editor) resolvePendingJump({ editor, entryId, current, pendingJump, mutate, setNotice });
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
  const paneTokens = useRef(new Map<string, MountToken>()); // SC-7: which mount registered each entry's editor
  const registerEditor = useCallback(
    (id: string, editor: Editor | null, token?: MountToken) => {
      if (!claimSlot(paneEditors.current, paneTokens.current, id, editor, token)) return;
      // Back to its place, or to the caret after an undo. In Scroll through sections the window places the view (SC-10).
      if (editor && current.current)
        landEditor(editor, current.current.id, id, {
          jump: [pendingJump, pendingFootnote, pendingReveal].some((ref) => ref.current?.entryId === id),
          returns: sectionScrollRef.current?.state !== "on",
          focused: id === focusedEntry.current,
        });
      if (id === focusedEntry.current) editorReady(editor, id);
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
  const [customTemplates, setTemplates] = useState<WritingTemplate[]>(
    () => readTemplates<WritingTemplate>(),
  );
  // Stored before the next draw: the template file row in Settings reads the stored list as it draws.
  const setCustomTemplates = (change: (items: WritingTemplate[]) => WritingTemplate[]) => setTemplates((items) => {
    const next = change(items);
    writeTemplates(next);
    return next;
  });
  const locations = useRef<
    Record<
      string,
      { active: string; mode: "write" | "read"; destination: string; panel: Panel | null }
    >
  >({});
  const [reader, setReader] = useSetting(readerSetting);
  useEffect(() => {
    writeTabs(tabs);
  }, [tabs]);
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
  const { stoodAside, stepAside, bringBack } = useStepAside(project?.id);
  const docSetup = useDocumentSetup(project?.id);
  // Asking for a panel shows it, also when it had stepped aside or Document setup had its place.
  const setDestination = useCallback<typeof go>((to) => {
    go(to);
    if (typeof to !== "string" || !isAside(to)) return;
    bringBack();
    closeDocumentSetup(false);
  }, [bringBack]);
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
  const shown = mode === "read" && isAside(wanted) ? "read" : wanted; // History can open beside Read: the panel still waits
  const [status, setStatus] = useState<SaveStatus>({ state: "saved" });
  // Page status of each open pane, by the entry it shows.
  const [pageStatus, setPageStatus] = useState<Record<string, { current: number; total: number }>>({});
  const [storedAsideWidth, setAsideWidth] = useSetting(asideWidthSetting);
  const asideWidth = clampAside(storedAsideWidth);
  const [error, setError] = useState("");
  const { resolveAsset, onInsertImage } = useProjectAssets(current, project, setError);
  const [mirrorError, setMirrorError] = useState("");
  const notice = useSyncExternalStore(onNotices, noticeNow);
  const setNotice = (text: string, action?: NoticeAction, opts?: { undoFor?: UndoFor; first?: boolean }) =>
    text ? postNotice({ text, action, ...opts }) : clearNotice();
  // The notice of an undo step goes when its project is left.
  useEffect(() => dropUndo((u) => u.scope === "library" || u.scope === project?.id), [project?.id]);
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [query, setQuery] = useState("");
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState<Project | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [previewName, setPreviewName] = useState("");
  const [previewAt, setPreviewAt] = useState<string | undefined>(); // the shown version's own date (names repeat)
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [queue] = useState(
    () => new SaveQueue((p) => storage.save(p), appStorage(), setStatus),
  );
  const { apply, mutate, performUndo, performRedo, undoStep, notifyUndo } = useProjectMutation({
    current, queue, setProject, setActive, setSplit, setReattachment, setNotice,
    remountEditors, sectionScrollRef, keptHistory, splitRef, activeRef, structuralSelect, paneEditors,
    pendingJump, pendingContentChange,
  });
  const run = useCallback(async (action: () => Promise<void>) => {
    setError("");
    try {
      await working(action);
    } catch (e) {
      setError(wordsOf(e));
    }
  }, []);
  const { attachPdf, uploadPdf } = makePdfUploads({ run, current, mutate });
  // Commits pending edits, then writes project.json and the text copies immediately.
  useLayoutEffect(() => {
    bindProject(project, mutate, snapshotNow, setNotice); // every render: snapshotNow is declared further down (no deps array)
  });
  const saveAll = useCallback(async () => {
    await queue.flush();
    if (current.current) await storage.flushMirrors(current.current.id);
    setMirrorError("");
  }, [queue]);
  // What saveEverything() asks (K2): this queue, about every open tab.
  useLayoutEffect(() => registerSaveSource({
    queue,
    open: () => tabsRef.current,
    refused: () => setNotice("A change made while your writing was being saved was not applied."),
  }), [queue]);
  const refreshLibrary = useCallback(async () => {
    const { projects, damaged } = await storage.list();
    const scan = scanJournals(recoveryEntries());
    for (const p of scan.recovered)
      if (!projects.some((s) => s.id === p.id))
        try {
          recover(null, appStorage(), p.id);
          projects.unshift({ id: p.id, title: p.title, updatedAt: p.updatedAt });
        } catch (e) {
          // It cannot make a project on its own and there is none stored: a row that hands over its words instead.
          if (!(e instanceof DamagedJournal)) throw e;
          e.message = `“${p.title}” is not among your projects. Export keeps a copy of what was not saved in it.`;
          scan.damaged.push(e);
        }
    setLibrary(projects);
    setLibraryListed(true);
    setDamagedJournals(scan.damaged);
    setDamagedFolders(damaged);
  }, []);
  const enter = useCallback(
    (p: Project, pending: boolean, sectionId: string | null = null) => {
      adoptTimeline(p);
      setUndoProject(p.id);
      pendingJump.current = null;
      pendingContentChange.current = null;
      setReattachment(null);
      const shown = current.current;
      current.current = p;
      // The project on screen, opened in another state (a newer recovery copy): its editors still hold the old words.
      if (shown && shown !== p && shown.id === p.id && (shown.revision !== p.revision || !sameStored(shown, p))) remountEditors();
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
      resetPanels(linkedSection || location?.destination === "settings" ? "manuscript" : (location?.destination ?? "manuscript"), location?.panel);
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
    async (id: string, sectionId: string | null = null, before?: Stopped): Promise<void> => {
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
        const tables = damaged ? storage.repairable : undefined;
        let p: Project | null;
        try {
          // After a choice that stopped, only look: nothing is opened without the writer asking again.
          p = before ? recover(disk, appStorage(), id, tables) : queue.open(id, disk, tables);
        } catch (e) {
          // E4: see src/app/recoveryChoices.ts. Both copies are kept before either choice does anything.
          const ask = saved && disk && recoveryChoice(e, {
            saved, disk, refusal: damaged, journal: appStorage(), before, download,
            opened: ({ project, notice }) => {
              queue.open(id, project);
              enter(project, false, sectionId);
              setChoice(null);
              setNotice(notice.text, notice.action);
            },
            stopped: (s) => open(id, sectionId, s).catch((err) => {
              setChoice(null);
              setError(`${s.why} ${String(err)}`);
            }),
          });
          if (ask) return setChoice(ask);
          throw saved ? e : failure;
        }
        if (before) {
          setChoice(null);
          setNotice(`${before.why} Open the project again.`);
          return;
        }
        if (!p) throw failure;
        if (damaged && (await settle(p, p !== disk))) return;
        const strays = keepStrayEntries(id); // read before the writer can type; kept while they do
        enter(p, p !== saved || hasJournal(id), sectionId);
        if (!saved)
          setNotice(
            "Opened a local recovery copy. Review your writing, then retry saving.",
          );
        const said = await strays;
        if (said) setNotice(said.text, said.action);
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
      // The browser version asks about a typed comment too. Whoever holds the page has settled that before it leaves.
      if (status.state !== "saved" || (import.meta.env.VITE_FOLIO_HOME === "web" && !editsHeld() && hasTypedComment())) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("blur", before);
      window.removeEventListener("beforeunload", unload);
    };
  }, [queue, status.state]);
  const [quit] = useState(() => makeQuit({
    save: () => queue.flush(),
    backup: () => backupOpenProjectsOnQuit(tabsRef.current, readSetting(backupFolderSetting), readSetting(backupKeepSetting)),
    finish: () => invoke("finish_quit"),
    setBusy,
    setError,
  }));
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      const window = getCurrentWindow();
      const off = await window.onCloseRequested(async (event) => {
        event.preventDefault();
        await quit("Close stopped because saving failed. ");
      });
      if (disposed) off();
      else unlisten = off;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [quit]);
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let off: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      const unlisten = await listen("folio:quit-requested", () => void quit());
      if (disposed) unlisten();
      else off = unlisten;
    });
    return () => {
      disposed = true;
      off?.();
    };
  }, [quit]);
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
        if (kind === "section" && current.current) requestArrival({ projectId: current.current.id, entryId: item.id, from: "open", focus: true });
        mutate(
          (p) =>
            kind === "section"
              ? addSectionEntry(p, item, group, after)
              : { ...p, entries: [...p.entries, item] },
          undefined,
          { label: kind === "section" ? "Add section" : "Add fragment", undo: true, discrete: true },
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
  useGlobalKeys({ shortcuts, getCtx: () => appCtx(), editorRef, current });
  useTabSync({ project, active, mode, destination, request, locations, setTabs });
  useEffect(() => {
    if (project && destination === "bibliography" && !showBibliography(project))
      setDestination("manuscript");
  }, [project, destination]);
  const item = project?.entries.find((e) => e.id === active);
  const { bibliography, footnoteNumbers, inlineCitations, apa, citationContext, peekNote, insertFootnote, writerFootnotes } =
    useCitations({ project, projectSummary, destination: shown, mode, editorRef, latestProject: current });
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
    // A hold may have begun during the two waits above: the editors must not lose a marker the project keeps.
    if (editsHeld()) return noteRefusedEdit();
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
      const chain = editor.chain().command(({ tr }) => { closeHistory(tr); return true; });
      for (const r of ranges.reverse()) chain.deleteRange(r);
      chain.run();
      open.add(e.id);
    }
    // `from`: the step also takes back the markers the editors removed just above. Never folded with another note's.
    const step = mutate((p) => removeTextOnlyFootnote(p, footnoteId, open) ?? p, undefined,
      { label: "Delete footnote", undo: true, discrete: true, from: before });
    notifyUndo("Deleted footnote", step);
  });
  const writing =
    !!item &&
    mode !== "read" &&
    destination !== "comments" &&
    destination !== "bibliography" &&
    destination !== "contents";
  // Rename, delete, reorder and header actions: see src/app/useEntryActions.ts.
  const {
    rename, remove, removeMany, reorder, addTopSection, renameTopSection, colourHeader,
    deleteTopSection, deleteSource, reorderFragment, reorderResearch,
  } = useEntryActions({
    current, queue, mutate, notifyUndo, run, setNotice, setNameDialog, sectionScrollRef,
    splitRef, setSplit, setActive, activeRef, survivingEntry,
  });
  // One Trash path: save first, snapshot, set aside with its date, and only then tidy up.
  // Returns whether the deletion date was saved. Shared by one project and a selection (MY58b).
  // `copies` gathers where a journal the project left behind is now kept, for the notice.
  const setAsideOne = (id: string, copies: string[]) => {
    const leftover = trashedJournal(); // E4: a journal left behind is kept before anything is set aside
    return trashInOrder(id, {
      flush: () => (current.current?.id === id ? saveAll() : queue.flush()),
      snapshot: async (pid, name) => {
        await storage.snapshot(pid, name);
        await leftover.keep(pid);
      },
      setAside: setAsideProject,
      afterSetAside: () => {
        const copy = leftover.clear();
        if (copy) copies.push(copy);
        forgetLastProject(id);
        if (tabsRef.current.some((t) => t.id === id)) markSetAside(id);
        setTabs((tabs) => tabs.filter((t) => t.id !== id));
        dropTimeline(id);
        if (current.current?.id === id) {
          setUndoProject(null);
          current.current = null;
          setProject(null);
          resetPanels("manuscript");
        }
      },
    });
  };
  const trashProject = async (id: string) => {
    setError("");
    try {
      const copies: string[] = [];
      const dated = await setAsideOne(id, copies);
      await refreshLibrary();
      setNotice(trashedNotice(dated ? "Moved to Recently deleted" : "Moved to Recently deleted, but the deletion date could not be saved.", copies), {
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
    const copies: string[] = [];
    let undated = false;
    let failure = "";
    for (const id of ids) {
      try {
        if (!(await setAsideOne(id, copies))) undated = true;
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
      setNotice(trashedNotice(undated ? projectSelectionLabels.trashedUndated(done.length) : projectSelectionLabels.trashed(done.length), copies), {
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
  const showVersions = (automatic = false, keepPreview = false) =>
    void run(async () => {
      await queue.flush();
      setHistory(automatic);
      if (!keepPreview) setPreview(null);
      setVersions(await storage.versions(current.current!.id, automatic));
    });
  const { create, restoreVersion, restoreEntry, importWriting, cancelImport, confirmImport } = useProjectActions({
    queue, current, run, enter, apply, mutate, keptHistory, remountEditors, openEntry,
    preview, previewName, setPreview, setVersions, setSplit, setActive, setMode,
    setDestination, resetPanels, setNotice, setError, setQuery, setNameDialog,
    customTemplates, startSession, importAbort, importPreview, setImportBusy, setImportPreview,
  });
  const download = (name: string, data: string, type: string) =>
    void run(async () => {
      const result = await saveFile({ name, data, type });
      if (result.outcome === "failed") throw result.message;
      if (result.outcome === "saved") setNotice("Export saved.");
    });
  const { exportCompleteProject, importProject } = makeCarryFile({ queue, current, project, setNotice, enter });
  const goLibrary = () =>
    void run(async () => {
      await saveAll();
      await refreshLibrary();
      setUndoProject(null);
      current.current = null;
      setProject(null);
      resetPanels("manuscript");
    });
  const addAnnotation = () => {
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
      title: "Add revision task",
      label: "Note",
      value: "",
      quote,
      action: (text) =>
        void mutate((p) => {
          const live = p.entries.find((e) => e.id === entryId);
          if (p.id !== projectId || (capturedAnchor && (!live || (live.contentRevision ?? 0) !== capturedAnchor.entryRevision)))
            throw new Error("The passage changed while this comment was open. Select it again before adding a comment.");
          return addComment(p, { entryId, quote, text, kind: "task", anchor: capturedAnchor ?? undefined });
        }, undefined, { label: COMMENT_LABELS.add, undo: true, discrete: true }),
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
    const { from, to } = editor.state.selection;
    const quote = editor.state.doc.textBetween(from, to, "\n");
    if (!quote) return;
    const anchor = createCommentAnchor(editor.state.doc, from, to, entry.contentRevision ?? 0);
    if (!anchor) return;
    const annotation = p.annotations?.find((a) => a.id === reattachment.annotationId);
    // The words must stand at that place in what is saved too; an empty last paragraph the editor added does not matter.
    if (p.id !== reattachment.projectId || (entry.contentRevision ?? 0) !== reattachment.entryRevision ||
      (annotation && !resolveCommentAnchor({ ...annotation, quote, anchor }, editor.schema.nodeFromJSON(entry.content)))) {
      setReattachment(null);
      setError("The passage changed during reattachment. Start again from Comments.");
      return;
    }
    if (!annotation) return setReattachment(null); // deleted since, through its card
    mutate((project) => {
      // The writer chose new words: what was remembered of the old ones goes (K7.2), unless a hold refused the change.
      forget(project.id, annotation.entryId, reattachment.annotationId);
      return reattachComment(project, reattachment.annotationId, entry.id, quote, anchor);
    }, undefined, { label: COMMENT_LABELS.attach, undo: true, discrete: true });
    setReattachment(null);
    setDestination("comments");
    setNotice("Comment attached to the selected passage.");
  };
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
    mutate((project) => { unchanged(); return { ...project, research: nextResearch }; }, undefined, { undo: true, label: "Import sources", discrete: true });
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
    if (!editor || !current.current) return;
    // The project would refuse the record, and the mark would stand in the text without one.
    if (editsHeld()) return noteRefusedEdit();
    const id = crypto.randomUUID();
    const insertion = buildQuoteInsertion(note, note.sourceId ? id : undefined);
    // The record rides on the words, so both are one step and a refused change writes neither.
    const rider: ProjectRider = {
      label: "Insert quote",
      amend: (p) => {
        if (!note.sourceId) return p;
        const research = p.research ?? emptyResearch();
        return { ...p, research: { ...research, footnotes: [...research.footnotes, { id, text: "", sourceId: note.sourceId, locator: note.locator, form: "auto" }] } };
      },
    };
    const chain = editor.chain().command(({ tr }) => { rideWith(tr, rider); return true; }).focus();
    const after = positionAfterOuterQuote(editor.state.doc, editor.state.selection.from, insertion);
    if (after === null) chain.insertContent(insertion).run();
    else chain.insertContentAt(after, insertion).run();
  };
  const sections =
    project?.order
      .map((id) => project.entries.find((e) => e.id === id)!)
      .filter(Boolean) ?? [];
  const { goalScope, goalDay, goalBaseline, scopedWords, goals, hasGoals, patchGoal, patchGoalPreference } =
    useGoals({ project, projectSummary, mutate, setNotice, setError });
  const goalsNode = <WritingGoals goals={goals} />;
  const paneFooter = (entry: Entry, side: PaneName, first: boolean) => (
    <PaneFooter
      side={side}
      status={project?.pageLayout?.mode === "pages" ? viewing ? sectionScroll.viewPage : pageStatus[entry.id] ?? ONE_PAGE : undefined}
      words={words(entry.text)}
      characters={entry.text.length}
      goals={first && hasGoals ? goalsNode : undefined}
      items={footerChoice} paused={first && sectionScroll.state === "paused"}
      sessionWords={sessionWordsOf(project)}
    />
  );
  // `pane` is set for a writer inside the split: its place from the left and how many panes there are.
  const renderWriter = (entry: Entry, pane?: { index: number; count: number }, scroll?: ScrollProps) =>
    renderPaneWriter({
      entry, pane, project, current, editorEpoch, editorEpochRef, pendingContentChange, pointerInput, mutate, notifyUndo,
      extract, callbacksFor, shortcuts, focusMode, proseCheck, setFocusMode, setProseCheck, resolveAsset,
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
  const { on: comments } = useCommentView();
  const held = useDividerDrag();
  const cardRoom = useRef<Room["cards"]>(undefined);
  const { floatFitRaw, floatFit, cardFits, cardFace, showCard, setCardLow, noticeClear } = useFloatLayout({
    workspaceRef, mode, writing, preview: !!preview, historyOpen: !!versions, project, shown, setupOpen: docSetup.open, stoodAside, active, focusMode, split, floating, asideWidth, fullResearch,
    sidebarMax: SIDEBAR_MAX, sidebarPinned: dock.pinned, comments, cardRoom, held,
  });
  const pageLayout = project?.pageLayout ?? defaultPageLayout;
  const workspace = useWorkspaceFit({
    rowRef: appRef, workspaceRef, dock, floatFits: floating && floatFit.fits, panes: panesOf(split),
    pageWidth: paperGeometry(pageLayout).width, zoom: pageLayout.zoom, panelWidth: slotOccupant(shown, docSetup.open, showCard) && (docSetup.open || !stoodAside) ? asideWidth : null, stoodAside,
    onPage: writing && !preview, cards: comments ? CARD_NEED : null, held,
  });
  cardRoom.current = (floatLeft, card) => {
    const panel = docSetup.open || (isAside(shown) && !(card && shown === "research" && !fullResearch)) ? asideWidth : null;
    const { cards } = workspace.predict(panesOf(null), panel, dock.pinned && !floatLeft);
    return cards === "wide" || cards === "slim" ? CARD_NEED[cards] : 0;
  };
  const { openPdfBeside, refuseThirdPane, describeBeside } = useOpenBeside({ titleOf: (pane) => (pane.kind === "entry" ? project?.entries.find((e) => e.id === pane.id)?.title : splitSources(pane)?.pdf?.name) ?? "", splitRef, active, splitRatio, panelWidth: docSetup.open || (request && !showCard) ? asideWidth : null, stoodAside, stepAside: () => { stepAside(); closeDocumentSetup(false); }, bringBack, workspace, setNotice, changeSplit, setPreview, setDestination, setMode });
  const panelWidth = workspace.panelWidth ?? asideWidth;
  const pointerInput = usePointerInput();
  const { newFragmentId, extract, appendFragment, insertFragment } = useFragmentActions({
    mutate, current, editorFor, openEntry, active, mode, setNotice, notifyUndo, pointerInput,
  });
  const sectionScroll = useSectionScroll({ project, item, settingsOpen, writing, preview: !!preview, split, splitOn, editorEpoch, setActive: openEntry, setPageStatus,
    bridge: { current, editorEpochRef, pendingContentChange, pointerInput, mutate, notifyUndo }, registerEditor, editors: paneEditors, kept: keptHistory });
  sectionScrollRef.current = sectionScroll;
  const visitSection = useSectionJumps(project, pendingReveal, sectionScroll, openEntry, editorFor);
  const contents = useContents({ project, destination, setDestination, visit: visitSection });
  const commentJump = makeCommentJump({ pendingJump, pendingFootnote, visitSection, editorReady, setMode, setDestination, setNotice });
  const paletteWasOpen = useRef(false);
  useLayoutEffect(() => { paletteWasOpen.current = paletteOpen; }, [paletteOpen]);
  const researchAside = useRef<HTMLElement>(null);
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
  const snapshotNow = async (name: string, opts?: { quiet?: boolean }) => {
    const id = current.current!.id; // taken before the wait: the copy is of the project it was asked for
    await queue.flush();
    if (current.current?.id !== id) throw new Error("Another project was opened before the copy was made.");
    await storage.snapshot(id, name);
    if (!opts?.quiet) setNotice(`Snapshot “${name}” saved.`);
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
    describeBeside,
    toggleAppearance: () =>
      setAppearance((a) => ({
        ...a,
        theme: nextTheme(a.theme, window.matchMedia("(prefers-color-scheme: dark)").matches),
      })),
    goToComment: (id: string, quiet?: boolean) => {
      const annotation = current.current?.annotations?.find((a) => a.id === id);
      if (!annotation) return;
      selectComment(id);
      setPreview(null); // as choosing a section does: nothing of a comment shows on a version's pages
      if (!current.current?.entries.some((e) => e.id === annotation.entryId)) {
        setDeletedOpen(true);
        // Its one card stands beside the manuscript: from Read or a page of its own, that is where to go.
        if (!writing) { setMode("write"); setDestination("manuscript"); }
        return;
      }
      // A comment from before anchors has none: its words are looked for on the way there.
      if (annotation.quote && (!annotation.anchor || (annotation.anchor.status === "attached" && !annotation.anchor.lost))) {
        commentJump(annotation, quiet);
        return;
      }
      if (!openIds.has(annotation.entryId)) {
        visitSection(annotation.entryId, "keep");
        setMode("write");
        setDestination("manuscript");
      }
    },
    togglePalette: () => {
      if (paletteOpen) setPaletteOpen(false);
      else if (!modalOpen) {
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
    performUndo, performRedo, undoStep,
    undoAvailable: () => undoAvailable(current.current?.id),
    redoAvailable: () => redoAvailable(current.current?.id),
    select: (entryId) => { selectEntry(entryId, false, false); if (structuralSelect.current) sectionScroll.afterStructure(entryId, "keep"); structuralSelect.current = false; },
    go: goTo,
    canGo: (id) => id !== "bibliography" || (!!project && showBibliography(project)),
    openSettings: (tab) => {
      setSettingsOpen(true);
      if (tab) openSettingsTab(tab);
    },
    notify: (text, action) => setNotice(text, action),
    notifyUndo,
    snapshot: snapshotNow,
    refreshLibrary,
    app: appCommands,
  });
  const actionCtx = appCtx();
  const paletteCommands = buildPaletteCommands({ project, actionCtx, appCtx, selectEntry });
  const closeCard = () => {
    closePanel("research");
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
        if (isAside(id)) closePanel(id as Panel); // on screen or not: a hidden row's panel must not come back
        else if (destination === id) setDestination("manuscript");
        if (shown === id || destination === id) setMode("write");
      }}
      goalScope={goalScope}
      goalDay={goalDay}
      baselineWords={goalBaseline?.words ?? scopedWords}
      onPatchGoal={patchGoal}
      onPatchGoalPreference={patchGoalPreference}
      customTemplates={customTemplates}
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
            dropTimeline(id);
            if (project?.id === id) {
              await refreshLibrary();
              setUndoProject(null);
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
            setNotice={setNotice}
            setSettingsOpen={setSettingsOpen}
            damagedJournals={damagedJournals}
            download={download}
            damagedFolders={damagedFolders}
            path={path}
            onDiscardJournal={(d) =>
              void run(async () => {
                try {
                  const said = await setAsideFromLibrary(d); // E4: both copies are kept before the journal goes
                  if (said) setNotice(said.text, said.action);
                } finally {
                  await refreshLibrary(); // after a stop too: the row shows what is there now
                }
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
              activeDestination={destination === "history" && versions ? destination : shown} cardOpen={cardFace} stoodAside={stoodAside && isAside(shown) ? shown : undefined}
              openIds={openIds}
              readActiveId={readActiveId}
              {...makeSidebarHandlers({ project, preview, setPreview, scrollToSection, selectEntry, revealSection: sectionScroll.state === "on" ? sectionScroll.openSection : null, setSettingsOpen, openCard: () => openCard(undefined, document.querySelector('.group-title[data-row-id="research"]') ?? undefined), setDestination, setFocusSource, setMode, setFullResearch, setResearchTab, setFocusFootnote, setResearchEpoch, addAnnotation, snapshot, mutate })}
              spyProgress={spyProgress}
              activeResearchId={shown === "research" ? focusSource : undefined}
              groupOrder={project.sidebarOrder}
              hiddenGroups={project.sidebarHidden ?? []}
              onGroupOrder={(sidebarOrder) =>
                mutate((p) => ({ ...p, sidebarOrder }), undefined, { label: "Reorder sidebar groups", undo: true, discrete: true })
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
              onRenameProject={(title) => mutate((p) => ({ ...p, title }), undefined, { label: "Rename project", undo: true, discrete: true })}
              hoverReveal={hoverReveal}
              floating={floating}
              floatFit={floatFit}
              tucked={workspace.tucked}
              onBringBack={workspace.bringBack}
              sidebarMax={workspace.sidebarMax}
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
              onResetGroupName={(id) => mutate((p) => renameGroup(p, id, ""), undefined, { label: "Reset header name", undo: true, discrete: true })}
              headerColours={appearance.palette === "color" ? effectiveSections : undefined}
              onHeaderColour={colourHeader}
              onDeleteGroup={deleteTopSection}
              onMoveToGroup={(entryId, groupId) => mutate((p) => moveEntryToGroup(p, entryId, groupId), undefined, { label: "Move section", undo: true })}
              onReorderFragment={reorderFragment}
              onReorderResearch={reorderResearch}
              onRead={() => {
                setPreview(null);
                setMode("read");
                setDestination("read");
              }}
              onVersions={() => showVersions()}
            />
            <main className="workspace" aria-busy={busy} ref={workspaceRef} style={workspace.style}>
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
                contents={contents}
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
                onCommentJump={commentJump}
                onResearchChange={(update, label) => { if (current.current?.id !== project.id) return; mutate((p) => ({ ...p, research: update(p.research ?? emptyResearch()) }), undefined, { undo: true, label, discrete: true }); }}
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
              <CitationCardFloat
                open={cardFace}
                hidden={docSetup.open}
                instant={paletteWasOpen.current || (!cardFace && isAside(shown))}
                cardBox={cardBox}
                cardEpoch={cardEpoch}
                project={project}
                currentRef={current}
                mutate={mutate}
                onInsertFootnote={editorRef.current ? insertFootnote : undefined}
                cardFootnote={cardFootnote}
                citationContext={citationContext}
                width={floatFitRaw.right.width}
                setFocusSource={setFocusSource}
                setFocusFootnote={setFocusFootnote}
                setResearchTab={setResearchTab}
                setResearchEpoch={setResearchEpoch}
                setFullResearch={setFullResearch}
                onClose={closeCard}
              />
            </main>
            <AsideHost
              palette={paletteWasOpen.current}
              destination={shown}
              standing={!stoodAside}
              showCard={cardFace}
              setup={docSetup}
              closePanel={closePanel}
              asideWidth={panelWidth}
              onWidth={(width) => {
                workspace.choosePanel(true); // a deliberate width holds until the next window resize (W22)
                setAsideWidth(Math.min(clampAside(width), workspace.panelMax));
              }}
              holdWidth={() => () => {
                workspace.choosePanel(workspace.panelChosen);
                setAsideWidth(storedAsideWidth);
              }}
              historyProps={historyProps}
              appendFragment={appendFragment}
              asideRef={researchAside}
              attachPdf={attachPdf}
              bibliography={bibliography}
              citationContext={citationContext}
              currentRef={current}
              deleteTextOnlyFootnote={deleteTextOnlyFootnote}
              focusFootnote={focusFootnote}
              focusSource={focusSource}
              goToFootnote={goToFootnote}
              insertFragment={insertFragment}
              insertResearchNote={insertResearchNote}
              item={item}
              memory={researchMemory}
              mode={mode}
              mutate={mutate}
              onFlush={() => queue.flush()}
              onInsertFootnote={editorRef.current ? insertFootnote : undefined}
              openEntry={openEntry}
              openPdfBeside={openPdfBeside}
              project={project}
              remove={remove}
              reorderResearch={reorderResearch}
              researchEpoch={researchEpoch}
              researchTab={researchTab}
              sections={sections}
              setCslImportPreview={setCslImportPreview}
              setDestination={setDestination}
              setFullResearch={setFullResearch}
              setMode={setMode}
              split={split}
              uploadPdf={uploadPdf}
            />
          </>
        )}
        {(error || status.state === "error" || mirrorError) && (
          <ErrorBanner error={error} status={status} mirrorError={mirrorError} run={run} saveAll={saveAll} refreshLibrary={refreshLibrary} setError={setError} />
        )}
        <NoticeSlot style={noticeClear(panelWidth) ? { right: `calc(${noticeClear(panelWidth)}px + var(--space-4))` } : undefined} />
        <CommandPalette
          open={paletteOpen}
          commands={paletteCommands}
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
