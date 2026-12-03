import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { invoke } from "@tauri-apps/api/core";
import {
  History,
  PanelLeftClose,
  X,
  Check,
  AlertCircle,
  Download,
  Trash2,
} from "lucide-react";
import {
  entry,
  isValidGoalDeadline,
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
import { Writer } from "./Writer";
import { SplitDivider } from "./components/SplitDivider";
import "./components/split.css";
import "./components/pane-footer.css";
import { PaneFooter } from "./components/PaneFooter";
import { easedScrollTo, previewText, useReadSpy, useWriteProgress } from "./components/scrollspy";
import { FLOAT_GAP, useMarginFit } from "./components/floating";
import { CitationCard } from "./research/CitationCard";
import {
  activeOf,
  canClose,
  closePane,
  focusPane,
  openBeside,
  pdfHolderIds,
  prune,
  select,
  setDivider,
  shares,
  MIN_PANE_WIDTH,
  thirdPaneFits,
  wouldAddPane,
  type PaneContent,
  type Split,
} from "./split";
import { goalStatus, goalWords, goalDate, goalBaselineKey } from "./goals";
import { createProjectIndex } from "./derived/projectIndex";
import { footnoteLocations } from "./derived/footnoteLocations";
import { removeFootnoteMarkers, removeTextOnlyFootnote } from "./research/removeFootnote";
import { removeSource } from "./research/citationActions";
import { applyRestorePatch, type RestorePatch } from "./organization/revisionDiff";
import { recoveredProject } from "./organization/duplicate";
import { addGroup, addSectionEntry, bottomRows, deleteGroup, groupTitle, moveEntryToGroup, normalized, renameGroup, reorderInGroup, setGroupColour, setHeaderColour } from "./organization/groups";
import { ProjectLibrary } from "./components/ProjectLibrary";
import { ProjectSidebar } from "./components/ProjectSidebar";
import { moveWithin, reorder as reorderList, reorderKind } from "./components/dragReorder";
import { ReadDocument } from "./components/ReadDocument";
import { PagedSheet } from "./components/PagedSheet";
import { defaultPageLayout } from "./editor/formatting";
import { Dropdown } from "./components/Dropdown";
import { fileProject, parseLibrary } from "./library/folders";
import {
  SWATCHES,
  applyAppearance,
  type Swatch,
  nextTheme,
} from "./appearance";
import { resolveChord, setShortcutOverrides, useShortcutOverrides, type ShortcutOverrides } from "./shortcuts/store";
import { allActions, getAction, hintFor, runAction } from "./actions/registry";
import { trashInOrder } from "./actions/trashOrder";
import { projectSelectionLabels } from "./actions/defs/projectSelection";
import { restoreProject, setAsideProject } from "./native/trash";
import { AppContextProvider, type AppContext, type WriterCommands } from "./actions/context";
import Notice, { type NoticeAction } from "./components/Notice";
import {
  canUndo,
  clearUndo,
  lastEditorTransactionAt,
  lastUndoAt,
  onUndone,
  pushUndo,
  recordEditorTransaction,
  undoLast,
} from "./undo/stack";
import { OverlayHost } from "./app/OverlayHost";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";
import { footnoteText } from "./research/citations";
import { resolveCitationContext, type SectionReferences } from "./research/noteForms";
import { positionAfterOuterQuote } from "./editor/insertQuote";
import { buildQuoteInsertion, createCommentAnchor, migrateLegacyCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "./editor/commentAnchors";
import { CslImportPreview, type SourceFieldUpdate } from "./research/CslImportPreview";
import type { CslImportResult } from "./research/cslImport";
import { mergeSourceFields, validateSourceMergeUpdates } from "./research/sourceMerge";
import { ProjectTabs } from "./components/ProjectTabs";
import { ResearchPanel, sourceSummary } from "./research/ResearchPanel";
import { PdfPane } from "./research/PdfPane";
import { createPendingPdf } from "./assets/pdf";
import { BibliographyPage } from "./research/BibliographyPage";
import { bibliographyItems } from "./research/bibliography";
import { type ResearchPdf, type Source } from "./research/types";
import { editorSettings, exportSettings } from "./research/documentSettingsDefaults";
import { writingTemplates, type WritingTemplate } from "./templates";
import { ExportMenu } from "./export/ExportMenu";
import { CommentsPanel } from "./organization/CommentsPanel";
import { FragmentLibrary } from "./organization/FragmentLibrary";
import { HistoryAside, HistoryPreview } from "./history/HistoryPanel";
import type { ManuscriptPreview } from "./import/manuscript";
import { ImportPreview, ImportBusy, type ImportDraft } from "./import/ImportPreview";
import { previewWriting } from "./import/docxImport";
import { ProjectDialogs, type NameDialog, type ChoiceDialog } from "./app/ProjectDialogs";
import "./organization/organization.css";
import "./history/history.css";
import {
  copyFragmentAssets,
  importFragment,
  mergeMissingResearch,
} from "./organization/operations";
import { setImageSourceResolver } from "./editor/media";
import { createPendingAsset } from "./assets/assets";
import type { PendingAsset } from "./assets/types";
import { createProjectArchive, readProjectArchive } from "./projectArchive";
import SettingsPage, { openSettingsTab } from "./settings/SettingsPage";
import { bindProject, readSetting, useSetting } from "./settings/store";
import { appearance as appearanceSetting } from "./settings/defs/appearance";
import { launch as launchSetting } from "./settings/defs/launch";
import { footerItems } from "./settings/defs/footer";
import { clampPosition, forgetResume, readResume, writeResume, type ResumeState } from "./app/resume";
import { HealthPopover } from "./app/HealthPopover";
import { applyNewProjectDefaults, newProjectTemplateId } from "./settings/defs/defaults";
import { sidebarFloating as floatingSetting, sidebarHover as hoverSetting } from "./settings/defs/sidebar";
import { focusMode as focusModeSetting, proseCheck as proseCheckSetting } from "./settings/defs/writing";
import { reader as readerSetting } from "./settings/defs/reader";
import { asideWidth as asideWidthSetting, splitRatio as splitRatioSetting } from "./settings/defs/page";
import { backupFolder as backupFolderSetting, backupKeep as backupKeepSetting } from "./settings/defs/backup";
import { backupOpenProjectsOnQuit } from "./native/backup";
import {
  appStorage, forgetLastProject, hasJournal, lastProject, loadSplit, readGoalBaseline, readTabs,
  readTemplates, recoveryEntries, rememberLastProject, saveSplit, writeGoalBaseline, writeTabs, writeTemplates,
} from "./app/sessionState";
import { useResearchAsideEntrance } from "./research/asideMotion";
import { useProjectSwapMotion } from "./research/pageMotion";
import { turnScissors } from "./research/snipMotion";

const asideMin = 260;
const asideMax = 720;
/** The sidebar's resize clamp (ProjectSidebar.tsx): C3 renders min(prefs.width, floatFit.width). */
const SIDEBAR_MAX = 520;
/** Ids a split PDF pane can point at: sources (their own PDF) and standalone Research PDFs. */
function researchPdfHolderIds(p: Project): string[] {
  return pdfHolderIds(p.research);
}
/** PdfPane reads a source's pdf; a standalone PDF is shown through a bare stand-in. */
function standalonePdfSource(pdf: ResearchPdf | undefined): Source | undefined {
  return pdf ? { id: pdf.id, kind: "book", title: "", authors: [], pdf: { assetId: pdf.assetId, name: pdf.name, byteLength: pdf.byteLength } } : undefined;
}
/** What each pane is called (its data-side and its labels), left to right. */
type PaneName = "left" | "middle" | "right";
const paneNames = (count: number): PaneName[] => (count >= 3 ? ["left", "middle", "right"] : ["left", "right"]);
const ONE_PAGE = { current: 1, total: 1 };
/** Selects the footnote marker with this id in the editor, scrolled into view. */
function selectFootnoteMarker(editor: Editor, footnoteId: string) {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.type.name === "footnoteReference" && node.attrs.id === footnoteId) at = pos;
    return at < 0;
  });
  if (at >= 0) editor.chain().focus().setNodeSelection(at).scrollIntoView().run();
}

// The last few palette commands run, newest first, listed at the top of the palette.
const RECENT_ACTIONS_KEY = "personal-word.palette.recent";
function readRecentActions(): string[] {
  try {
    const raw: unknown = JSON.parse(appStorage().getItem(RECENT_ACTIONS_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}
function rememberAction(id: string) {
  try {
    appStorage().setItem(RECENT_ACTIONS_KEY, JSON.stringify([id, ...readRecentActions().filter((x) => x !== id)].slice(0, 5)));
  } catch {
    // The recent list is a convenience.
  }
}
const rank = (recent: string[], paletteId: string) => {
  const i = recent.indexOf(paletteId.replace(/^action:/, ""));
  return i < 0 ? 99 : i;
};

function showBibliography(project: Project): boolean {
  return (
    project.templateId === "chicago" ||
    (project.research?.sources.length ?? 0) > 0 ||
    (project.research?.footnotes ?? []).some((n) => n.sourceId)
  );
}

function clampAside(width: number) {
  return Math.max(asideMin, Math.min(asideMax, Math.round(width)));
}
function AsideResizer({
  width,
  onWidth,
}: {
  width: number;
  onWidth: (width: number) => void;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  return (
    <div
      className="aside-resizer"
      role="separator"
      aria-label="Resize side panel"
      aria-orientation="vertical"
      aria-valuemin={asideMin}
      aria-valuemax={asideMax}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (drag.current)
          onWidth(drag.current.width + drag.current.x - event.clientX);
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        onWidth(width + (event.key === "ArrowLeft" ? 16 : -16));
      }}
    />
  );
}
export default function App() {
  const [editorEpoch, setEditorEpoch] = useState(0);
  // Raised in the same tick as a restore; an editor mounted under an older number may not write.
  const editorEpochRef = useRef(0);
  editorEpochRef.current = Math.max(editorEpochRef.current, editorEpoch);
  const remountEditors = () => {
    editorEpochRef.current += 1;
    setEditorEpoch(editorEpochRef.current);
  };
  const [destination, setDestination] = useState("manuscript");
  const [researchEpoch, setResearchEpoch] = useState(0);
  const [researchTab, setResearchTab] = useState<
    "sources" | "notes" | "footnotes"
  >("sources");
  const [focusFootnote, setFocusFootnote] = useState<string>();
  const [focusSource, setFocusSource] = useState<string>();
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
  const [librarySettingsRequest, setLibrarySettingsRequest] = useState(0);
  const editorRef = useRef<Editor | null>(null);
  const pendingJump = useRef<string | null>(null);
  /** Settings section to scroll to once the Settings page has rendered ("Export settings..."). */
  const pendingSettingsSection = useRef<string | null>(null);
  // "Go to" from the Research panel: the marker to select once its entry's editor mounts.
  const pendingFootnote = useRef<string | null>(null);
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
  // Where the person stopped (Settings > General > Launch "Resume where I stopped"), and the
  // footer's session word count. The place is put back once, when the editor first appears.
  const pendingResume = useRef<ResumeState | null>(null);
  // Each project's word count when it was first opened, created or imported in this run (kept across tab switches).
  const sessionBases = useRef(new Map<string, number>());
  // Ids the Projects library listed at its last refresh (the launch effect checks a saved place against them).
  const libraryIds = useRef(new Set<string>());
  const [footerChoice] = useSetting(footerItems);
  const [healthAt, setHealthAt] = useState<DOMRect | null>(null);
  const rememberPlace = () => {
    const id = current.current?.id;
    if (!id) return;
    writeResume({
      projectId: id,
      sectionId: activeRef.current,
      caret: editorRef.current?.state.selection.from ?? 0,
      scrollTop: document.querySelector<HTMLElement>(".writer-scroll")?.scrollTop ?? 0,
    });
  };
  const startSession = (p: Project) => {
    if (!sessionBases.current.has(p.id)) sessionBases.current.set(p.id, p.entries.reduce((n, e) => n + words(e.text), 0));
  };
  const sessionWordsOf = (p: Project | null | undefined): number | undefined => {
    const base = p ? sessionBases.current.get(p.id) : undefined;
    return p && base !== undefined ? Math.max(0, p.entries.reduce((n, e) => n + words(e.text), 0) - base) : undefined;
  };
  const editorReady = useCallback((editor: Editor | null) => {
    editorRef.current = editor;
    if (editor && pendingResume.current) {
      const place = pendingResume.current;
      pendingResume.current = null;
      // Only for the project the place names; any other project opens as usual.
      if (current.current?.id === place.projectId) {
        editor.commands.setTextSelection(clampPosition(place.caret, editor.state.doc.content.size));
        requestAnimationFrame(() => {
          const scroller = document.querySelector<HTMLElement>(".writer-scroll");
          if (scroller) scroller.scrollTop = place.scrollTop;
        });
      }
    }
    if (editor && pendingFootnote.current) {
      const footnoteId = pendingFootnote.current;
      pendingFootnote.current = null;
      selectFootnoteMarker(editor, footnoteId);
    }
    if (editor && pendingJump.current) {
      const annotation = current.current?.annotations?.find((a) => a.id === pendingJump.current);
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
      editor.chain().focus().setTextSelection(range).scrollIntoView().run();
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
  const registerEditor = useCallback(
    (id: string, editor: Editor | null) => {
      paneEditors.current[id] = editor;
      if (id === focusedEntry.current) editorReady(editor);
      if (editor && pendingUndoFocus.current?.id === id) {
        const { pos } = pendingUndoFocus.current;
        pendingUndoFocus.current = null;
        requestAnimationFrame(() => {
          if (!editor.isDestroyed) editor.commands.focus(Math.min(pos, editor.state.doc.content.size));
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
  const [hoverReveal] = useSetting(hoverSetting);
  // Floating sidebar and research (wave 5 C2): a preference plus, when it is on,
  // the measured room beside the document column (C1's useMarginFit). C3 draws it.
  const [floating] = useSetting(floatingSetting);
  // Measured from .workspace, not .app: a pinned panel would otherwise inflate the
  // margin. See decision "Floating fit: measure from .workspace, pass sidebar max".
  const workspaceRef = useRef<HTMLElement | null>(null);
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
  // "Export settings...": once the Settings page has drawn, land on the wanted section (instant scroll).
  const landOnSettingsSection = () => {
    const wanted = pendingSettingsSection.current;
    if (!wanted) return false;
    const section = document.querySelector<HTMLElement>(`section[aria-label="${wanted}"]`);
    if (!section) return false;
    pendingSettingsSection.current = null;
    section.scrollIntoView({ block: "start" });
    section.querySelector<HTMLElement>("button, input, select, textarea, [tabindex]")?.focus({ preventScroll: true });
    return true;
  };
  useEffect(() => {
    landOnSettingsSection();
  });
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
  const goalMode = project?.goals?.dayMode ?? "local";
  const goalScope = project?.goals?.scope ?? "manuscript";
  const [goalClockTick, setGoalClockTick] = useState(0);
  const [goalZone, setGoalZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  // Resolve the loaded preference and its day together. A local-day state
  // initialized before an UTC project opens can overwrite its saved baseline.
  const goalDay = useMemo(() => goalDate(new Date(), goalMode, goalZone),
    [goalMode, goalScope, goalZone, goalClockTick, project?.id]);
  const goalContext = project ? `${project.id}:${goalScope}:${goalMode}:${goalMode === "local" ? goalZone : "UTC"}` : "";
  const previousGoalContext = useRef<{projectId: string; context: string} | null>(null);
  const [goalBaseline, setGoalBaseline] = useState<{ projectId: string; context: string; date: string; words: number } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      setGoalZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      setGoalClockTick((tick) => tick + 1);
    };
    const schedule = () => {
      refresh();
      const date = new Date();
      const midnight = goalMode === "utc"
        ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1))
        : new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
      timer = setTimeout(schedule, Math.min(60_000, midnight.getTime() - date.getTime() + 50));
    };
    const onFocus = () => { clearTimeout(timer); schedule(); };
    schedule();
    window.addEventListener("focus", onFocus);
    return () => { clearTimeout(timer); window.removeEventListener("focus", onFocus); };
  }, [goalMode]);
  useEffect(() => {
    if (!project) { setGoalBaseline(null); previousGoalContext.current = null; return; }
    const key = goalBaselineKey(project);
    const saved = readGoalBaseline(key);
    const changedProfile = previousGoalContext.current?.projectId === project.id && previousGoalContext.current.context !== goalContext;
    const sameZone = goalMode === "utc" || saved?.timeZone === undefined || saved.timeZone === goalZone;
    const baseline = !changedProfile && sameZone && saved?.date === goalDay && Number.isSafeInteger(saved.words) && saved.words >= 0
      ? saved : { date: goalDay, words: goalWords(project) };
    writeGoalBaseline(key, {...baseline,timeZone: goalMode === "utc" ? "UTC" : goalZone});
    previousGoalContext.current = {projectId: project.id,context: goalContext};
    setGoalBaseline({ projectId: project.id, context: goalContext, ...baseline });
    // Capture only on opening/day/profile changes, never on each writing edit.
  }, [project?.id, goalDay, goalContext]);
  const current = useRef<Project | null>(null);
  const imageCache = useRef<Map<string, string>>(new Map());
  const createdBlobUrls = useRef<Set<string>>(new Set());
  const assetBytesCache = useRef<Map<string, PendingAsset>>(new Map());

  useEffect(() => {
    if (!project?.id) {
      setImageSourceResolver(null);
      return;
    }

    const projectId = project.id;
    const resolver = async (assetId: string): Promise<string | null> => {
      try {
        const asset =
          assetBytesCache.current.get(assetId) ??
          (await storage.readAsset(projectId, assetId));
        assetBytesCache.current.set(assetId, asset);
        const url = URL.createObjectURL(
          new Blob([asset.bytes as unknown as BlobPart], { type: asset.meta.mime }),
        );
        createdBlobUrls.current.add(url);
        imageCache.current.set(assetId, url);
        return url;
      } catch {
        return null;
      }
    };

    setImageSourceResolver(resolver);

    return () => {
      setImageSourceResolver(null);
      for (const url of createdBlobUrls.current) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
      createdBlobUrls.current.clear();
      imageCache.current.clear();
      assetBytesCache.current.clear();
    };
  }, [project?.id]);

  const resolveAsset = useCallback(
    async (assetId: string): Promise<string | null> => {
      if (!current.current?.id) return null;
      const projectId = current.current.id;
      try {
        const asset =
          assetBytesCache.current.get(assetId) ??
          (await storage.readAsset(projectId, assetId));
        assetBytesCache.current.set(assetId, asset);
        const url = URL.createObjectURL(
          new Blob([asset.bytes as unknown as BlobPart], { type: asset.meta.mime }),
        );
        createdBlobUrls.current.add(url);
        imageCache.current.set(assetId, url);
        return url;
      } catch {
        return null;
      }
    },
    [],
  );

  const onInsertImage = useCallback(async (file: File) => {
    if (!current.current?.id) return null;
    const projectId = current.current.id;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pendingAsset = await createPendingAsset(bytes);
      await storage.stageAssets(projectId, [pendingAsset]);
      assetBytesCache.current.set(pendingAsset.id, pendingAsset);
      return {
        assetId: pendingAsset.id,
        alt: "",
        width: pendingAsset.meta.width,
        height: pendingAsset.meta.height,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw err;
    }
  }, []);
  const [library, setLibrary] = useState<Summary[]>([]);
  // True after the first successful project listing; until then an empty list means "not loaded".
  const [libraryListed, setLibraryListed] = useState(false);
  const [damagedJournals, setDamagedJournals] = useState<DamagedJournal[]>([]);
  const [damagedFolders, setDamagedFolders] = useState<string[]>([]);
  const [importPreview, setImportPreview] = useState<ImportDraft | ManuscriptPreview | null>(null);
  const [importBusy, setImportBusy] = useState<{ filename: string } | null>(null);
  const importAbort = useRef<AbortController | null>(null);
  const [cslImportPreview, setCslImportPreview] = useState<(CslImportResult & { projectId: string }) | null>(null);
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
  const [mirrorError, setMirrorError] = useState("");
  const [notice, setNoticeState] = useState<{ text: string; action?: NoticeAction } | null>(null);
  const undoNoticeRevision = useRef<number | null>(null);
  const setNotice = (text: string, action?: NoticeAction) => {
    if (!action) undoNoticeRevision.current = null;
    setNoticeState(text ? { text, action } : null);
  };
  // T365: "Load a setup" in Settings shows its Undo in the app's notice.
  useEffect(() => {
    const show = (e: Event) => {
      const { text, action } = (e as CustomEvent<{ text: string; action?: NoticeAction }>).detail;
      undoNoticeRevision.current = null;
      setNotice(text, action && { label: action.label, run: () => { setNotice(""); action.run(); } });
      e.preventDefault();
    };
    window.addEventListener("personal-word:setup-notice", show);
    return () => window.removeEventListener("personal-word:setup-notice", show);
  }, []);
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [query, setQuery] = useState("");
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState<Project | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [paletteAnimate, setPaletteAnimate] = useState(false);
  const [previewName, setPreviewName] = useState("");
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
      queue.enqueue(p);
    },
    [queue],
  );
  const mutate = useCallback(
    (
      change: (p: Project) => Project,
      edit?: { entryId: string; transaction: Transaction },
      undo?: { label?: string; undo?: boolean; restore?: boolean },
    ) => {
      const p = current.current;
      if (p) {
        if (edit?.transaction.docChanged)
          recordEditorTransaction(edit.entryId, edit.transaction.time || Date.now());
        // HS9: every edit keeps project.order grouped by sidebar section order (no-op without custom sections).
        // Worked out before the undo entry is pushed, so a change that throws leaves no entry behind.
        // An undo restore is taken as it is: comments come back exactly as they were (MY11d).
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
          });
        apply(next);
        // A change that does not come from an editor but alters (or removes) a section an editor is
        // showing, such as a split or merge, must reload that editor; otherwise it keeps the old text and
        // can write it back. Changes that leave every shown section's text alone (settings, rulers,
        // renames, comments, footnote text) never remount, so focus and the editor's own undo stay.
        if (!edit) {
          const open = splitRef.current;
          const shown = open ? open.panes.flatMap((pane) => (pane.kind === "entry" ? [pane.id] : [])) : [activeRef.current];
          const stale = shown.some((id) => {
            const before = p.entries.find((e) => e.id === id);
            if (!before) return false;
            const after = next.entries.find((e) => e.id === id);
            return !after || (after.content !== before.content && JSON.stringify(after.content) !== JSON.stringify(before.content));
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
    const undone = undoLast({
      project: p,
      mutate: (change, opts) => mutate(change, undefined, opts),
    } as AppContext);
    // Open editors (both split panes) may hold content the undo just replaced, for example a
    // footnote marker stripped from the page; remount them from the restored project.
    if (undone) remountEditors();
    return undone;
  };
  // Any app-level undo (Cmd+Z, toolbar, palette, menu, notice) that changed a section's text reloads
  // both split panes from the restored project, so neither can save its old text over the restore.
  useEffect(() => onUndone(({ contentChanged }) => {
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
  const attachPdf = (sourceId: string, file: File) => run(async () => {
    const target = current.current;
    if (!target) return;
    const pdf = await createPendingPdf(new Uint8Array(await file.arrayBuffer()));
    await storage.stagePdf(target.id, pdf);
    if (current.current?.id !== target.id) return;
    mutate((p) => ({
      ...p,
      research: {
        ...(p.research ?? { sources: [], notes: [], footnotes: [] }),
        sources: (p.research?.sources ?? []).map((source) => source.id === sourceId
          ? { ...source, pdf: { assetId: pdf.id, name: file.name, byteLength: pdf.meta.byteLength } }
          : source),
      },
    }));
  });
  const uploadPdf = (file: File) => run(async () => {
    const target = current.current;
    if (!target) return;
    const pdf = await createPendingPdf(new Uint8Array(await file.arrayBuffer()));
    await storage.stagePdf(target.id, pdf);
    if (current.current?.id !== target.id) return;
    mutate((p) => ({
      ...p,
      research: {
        ...(p.research ?? { sources: [], notes: [], footnotes: [] }),
        pdfs: [...(p.research?.pdfs ?? []), { id: crypto.randomUUID(), name: file.name, assetId: pdf.id, byteLength: pdf.meta.byteLength }],
      },
    }));
  });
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
  const openPdfBeside = (sourceId: string) => {
    if (refuseThirdPane({ kind: "pdf", sourceId })) return;
    const opened = openBeside(splitRef.current, active, { kind: "pdf", sourceId }, splitRatio);
    if (opened) changeSplit(opened);
    setDestination("manuscript");
    setMode("write");
  };
  // Commits pending edits, then writes project.json and the text copies immediately.
  useLayoutEffect(() => {
    bindProject(project, mutate);
  }, [project, mutate]);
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
    libraryIds.current = new Set(projects.map((p) => p.id));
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
      setDestination(linkedSection ? "manuscript" : (location?.destination ?? "manuscript"));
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
        try {
          saved = await storage.load(id);
        } catch (e) {
          failure = e;
        }
        let p: Project | null;
        try {
          p = queue.open(id, saved);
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
                  run: () => {
                    discardJournal(appStorage(), id);
                    queue.open(id, e.disk);
                    enter(e.disk, false, sectionId);
                  },
                },
                {
                  label: "Keep journal copy",
                  primary: true,
                  run: () => {
                    discardJournal(appStorage(), id);
                    queue.open(id, e.disk);
                    enter(
                      {
                        ...e.journal,
                        revision: e.disk.revision + 1,
                        updatedAt: now(),
                      },
                      true,
                      sectionId,
                    );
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
                  run: () => {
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
      const place = choice === "resume" ? readResume() : null;
      // A place naming a project the library no longer lists (trashed, removed) opens the Projects page quietly.
      if (place && libraryIds.current.has(place.projectId)) {
        pendingResume.current = place;
        try {
          await open(place.projectId, place.sectionId);
        } finally {
          if (current.current?.id !== place.projectId) pendingResume.current = null;
        }
      } else if (last && choice === "tabs") await open(last);
    }).finally(() => setReadyForLinks(true));
  }, [open, refreshLibrary, run]);
  useEffect(() => {
    const before = () => {
      void queue.flush().catch(() => {});
      rememberPlace();
    };
    window.addEventListener("blur", before);
    const unload = (e: BeforeUnloadEvent) => {
      rememberPlace();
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
        setDestination(kind === "fragment" ? "fragment-editor" : "manuscript");
        setMode("write");
      },
    });
  const snapshot = () =>
    setNameDialog({
      title: "Keep a named snapshot",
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
  // App-scope keys run through the actions list. Editor-scope keys (focus mode and the like) run
  // from the editor's own key handler, so they are not run twice here.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const id = resolveChord(event, shortcuts);
      const action = id ? getAction(id) : undefined;
      if (!action || action.where === "editor" || action.fixedChord) return;
      if (runAction(action.id, appCtx())) event.preventDefault();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  // Undo alone runs before the editor's own keymap, so a project change (a delete, a ruler move)
  // is undone ahead of an older typing step. It only takes the key while the stack has an entry that
  // is still current; otherwise the editor undoes its own typing as usual.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const id = resolveChord(event, shortcuts);
      if (id !== "edit.undo") return;
      const editorTarget = event.target instanceof Node && editorRef.current?.view.dom.contains(event.target);
      // A text field outside the editor (a toolbar panel's "Page header text") keeps its own undo.
      if (!editorTarget && event.target instanceof Element &&
        event.target.closest('input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"]), textarea, [contenteditable]:not([contenteditable="false"])')) return;
      const layoutTarget = event.target instanceof Element &&
        !!event.target.closest('[role="slider"], [data-toolbar-panel]');
      const stackCanUndo = canUndo(current.current?.id, current.current?.revision);
      const editorCanUndo = !!editorRef.current?.can().undo();
      const editorIsNewer = lastEditorTransactionAt(active) > lastUndoAt();
      if (!(editorTarget ? stackCanUndo : layoutTarget && (stackCanUndo || (editorCanUndo && editorIsNewer)))) return;
      if (runAction("edit.undo", appCtx())) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  });
  useEffect(() => {
    if (project) {
      locations.current[project.id] = { active, mode, destination };
      setTabs((tabs) =>
        tabs.some((t) => t.id === project.id)
          ? tabs.map((t) =>
              t.id === project.id && t.title !== project.title
                ? { ...t, title: project.title }
                : t,
            )
          : [...tabs, { id: project.id, title: project.title }],
      );
    }
  }, [project?.id, project?.title, active, mode, destination]);
  useEffect(() => {
    if (project && destination === "bibliography" && !showBibliography(project))
      setDestination("manuscript");
  }, [project, destination]);
  const item = project?.entries.find((e) => e.id === active);
  // One bibliography for the page, the reader and the Research panel; built
  // only where it is shown so typing elsewhere does not rebuild it.
  const showsBibliography =
    destination === "bibliography" || destination === "research" || mode === "read";
  const bibliography = useMemo(
    () =>
      project && showsBibliography
        ? bibliographyItems(project, project.documentSettings)
        : [],
    [project, showsBibliography],
  );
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
  const selectEntry = (id: string, beside?: boolean) => {
    let next = id;
    if (beside) {
      if (refuseThirdPane({ kind: "entry", id })) return;
      const opened = openBeside(split, active, { kind: "entry", id }, splitRatio);
      if (opened !== split) changeSplit(opened);
      next = opened ? activeOf(opened) : active;
    } else openEntry(id);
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
    const shown = splitOn && split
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
    const shown = editorFor(where.entryId);
    if (shown) {
      openEntry(where.entryId);
      selectFootnoteMarker(shown, footnoteId);
      return;
    }
    pendingFootnote.current = footnoteId;
    openEntry(where.entryId);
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
    destination !== "settings" &&
    destination !== "comments" &&
    destination !== "bibliography";
  const asideResizer = (
    <AsideResizer
      width={asideWidth}
      onWidth={(width) => setAsideWidth(clampAside(width))}
    />
  );
  const rename = (e: Entry) =>
    setNameDialog({
      title: "Rename " + e.kind,
      label: "Title",
      value: e.title,
      action: (title) =>
        mutate((p) => ({
          ...p,
          entries: p.entries.map((x) =>
            x.id === e.id ? { ...x, title, updatedAt: now() } : x,
          ),
        })),
    });
  const remove = (e: Entry) => void run(async () => {
    await queue.flush();
    const starting = current.current;
    if (!starting?.entries.some((x) => x.id === e.id)) return;
    await storage.snapshot(starting.id, `Before deleting “${e.title}”`);
    const before = current.current;
    if (!before || before.id !== starting.id || !before.entries.some((x) => x.id === e.id)) return;
    mutate((p) => ({
      ...p,
      entries: p.entries.filter((x) => x.id !== e.id),
      order: p.order.filter((x) => x !== e.id),
    }), undefined, { label: `Delete ${e.kind}: ${e.title}`, undo: true });
    const p = current.current!;
    // A split showing the deleted entry closes; the other pane's entry stays open.
    const open = splitRef.current;
    const pruned = prune(open, p.entries.map((x) => x.id), researchPdfHolderIds(p));
    const survivor = survivingEntry(open, pruned, (id) => id === e.id);
    splitRef.current = pruned;
    setSplit(pruned);
    if (active === e.id) setActive(survivor || p.order[0] || p.entries[0]?.id || "");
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
    mutate((p) => ({
      ...p,
      entries: p.entries.filter((x) => !ids.has(x.id)),
      order: p.order.filter((x) => !ids.has(x)),
    }), undefined, { label: `Delete ${ids.size} sections`, undo: true });
    const p = current.current!;
    // A split showing a deleted entry closes; a surviving pane stays open.
    const open = splitRef.current;
    const pruned = prune(open, p.entries.map((x) => x.id), researchPdfHolderIds(p));
    const survivor = survivingEntry(open, pruned, (id) => ids.has(id));
    splitRef.current = pruned;
    setSplit(pruned);
    if (ids.has(activeRef.current)) setActive(survivor || p.order[0] || p.entries[0]?.id || "");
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
      forgetResume(id);
      if (pendingResume.current?.projectId === id) pendingResume.current = null;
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
      setNotice(dated ? "Moved to Trash" : "Moved to Trash, but the deletion date could not be saved.", {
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
  const reorder = (id: string, to: number) => mutate((p) => reorderInGroup(p, id, to));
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
    }), { entryId: source.id, transaction: extractionTransaction });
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
  const showVersions = (automatic = false) =>
    void run(async () => {
      await queue.flush();
      setHistory(automatic);
      setPreview(null);
      setVersions(await storage.versions(current.current!.id, automatic));
    });
  const restoreVersion = (target: Project | null = preview, targetName = previewName) =>
    void run(async () => {
      if (!target || !current.current) return;
      if (target.id !== current.current.id) throw new Error("This version belongs to another project. Nothing was restored.");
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
        ...target,
        id: current.current.id,
        revision: current.current.revision + 1,
        updatedAt: now(),
      }));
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
        "Version restored. Your previous writing is kept in a safety snapshot.",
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
    openEntry(entry.id);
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
      const restored = (p: Project): Project => {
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
      setNotice("Restored with a checked safety snapshot.");
    });
  const confirmSourceImport = async (selectedSources: CslImportResult["sources"], updates: SourceFieldUpdate[]) => {
    const before = current.current;
    const result = cslImportPreview;
    if (!before || !result || result.projectId !== before.id)
      throw new Error("The project changed. Review this source import again.");
    if (!selectedSources.length && !updates.length) return;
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
    const nextResearch = { ...research, sources: [
      ...research.sources.map((source) => replacements.get(source.id) ?? source),
      ...selectedSources.map((source) => ({ ...source, id: crypto.randomUUID() })),
    ] };
    validateProject({ ...before, research: nextResearch });
    await queue.flush();
    unchanged();
    if (updates.length) {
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
    setNotice(updates.length ? "Source choices applied with a checked safety snapshot." : "Selected sources added.");
  };
  const insertFootnote = (id: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    // Focus now, not through chain().focus(): that waits a frame, and on a slow frame it would
    // pull focus out of the note field the writer is already typing in.
    editor.view.focus();
    editor.chain().insertContent({ type: "footnoteReference", attrs: { id } }).scrollIntoView().run();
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
  const footnoteNumbers: Record<string, number> = useMemo(() => Object.fromEntries(
    (projectSummary?.referenceOrder ?? []).map((id, index) => [id, index + 1]),
  ), [projectSummary?.referenceOrder]);
  // Reuse the previous per-section reference list while it is unchanged, so
  // typing does not recompute the citation context.
  const sectionRefs = useRef<SectionReferences>([]);
  const citationSections = useMemo(() => {
    const next: SectionReferences = project && projectSummary
      ? project.order.flatMap((id) => project.entries.some((e) => e.id === id && e.kind === "section")
        ? [{ sectionId: id, ids: projectSummary.entries.get(id)?.referenceOrder ?? [] }]
        : [])
      : [];
    const previous = sectionRefs.current;
    if (next.length !== previous.length || next.some((s, i) => s.sectionId !== previous[i].sectionId ||
      s.ids.length !== previous[i].ids.length || s.ids.some((id, j) => id !== previous[i].ids[j])))
      sectionRefs.current = next;
    return sectionRefs.current;
  }, [project, projectSummary]);
  const citationContext = useMemo(() => project
    ? resolveCitationContext({ order: project.order, entries: project.entries, research: project.research }, citationSections)
    : {}, [citationSections, project?.research]);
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
  const scopedWords = goalScope === "manuscript-and-fragments" ? projectSummary?.allWords ?? 0 : projectSummary?.manuscriptWords ?? 0;
  const goals = project ? goalStatus(project, goalDay,
    goalBaseline?.projectId === project.id && goalBaseline.context === goalContext && goalBaseline.date === goalDay
      ? goalBaseline.words : scopedWords, scopedWords) : {};
  const hasGoals = Boolean(goals.daily || goals.total || goals.daysLeft !== undefined);
  const goalsNode = (
    <span className="writing-goals" aria-label="Writing goals">
                  {goals.daily && <span className="goal-daily">{goals.daily.done.toLocaleString()} of {goals.daily.target.toLocaleString()} today</span>}
                  {goals.total && <span className="goal-total">{goals.total.done.toLocaleString()} of {goals.total.target.toLocaleString()}</span>}
                  {goals.daysLeft !== undefined && <span className="goal-deadline">{goals.daysLeft} {goals.daysLeft === 1 ? "day" : "days"} left{goals.perDayNeeded !== undefined ? `, ${goals.perDayNeeded.toLocaleString()} a day` : ""}</span>}
                </span>
  );
  const paneFooter = (entry: Entry, side: PaneName, first: boolean) => (
    <PaneFooter
      side={side}
      status={project?.pageLayout?.mode === "pages" ? pageStatus[entry.id] ?? ONE_PAGE : undefined}
      words={words(entry.text)}
      characters={entry.text.length}
      goals={first && hasGoals ? goalsNode : undefined}
      items={footerChoice}
      sessionWords={sessionWordsOf(project)}
    />
  );
  const patchGoalPreference = (key: "scope" | "dayMode", value: string) => {
    if (key === "scope" && value !== "manuscript" && value !== "manuscript-and-fragments") return;
    if (key === "dayMode" && value !== "local" && value !== "utc") return;
    mutate((p) => ({ ...p, goals: { ...p.goals, [key]: value } }));
    setNotice("Goal settings changed -- daily progress starts from the current word count.");
  };
  const patchGoal = (key: "totalWords" | "dailyWords" | "deadline", value: string) => {
    if (key === "deadline" && value && !isValidGoalDeadline(value)) {
      setError("Enter a valid deadline date.");
      return;
    }
    if (key !== "deadline" && value && (!Number.isSafeInteger(Number(value)) || Number(value) <= 0)) {
      setError("Writing goals must be positive whole numbers.");
      return;
    }
    mutate((p) => {
      const next = { ...p.goals };
      if (!value) delete next[key];
      else if (key === "deadline") next.deadline = value;
      else next[key] = Number(value);
      return { ...p, goals: Object.keys(next).length ? next : undefined };
    });
  };
  // `pane` is set for a writer inside the split: its place from the left and how many panes there are.
  const renderWriter = (entry: Entry, pane?: { index: number; count: number }) => {
    const mountEpoch = editorEpoch;
    return project && (
      <Writer
        key={project.id + ":" + entry.id + ":" + editorEpoch}
        shortcuts={shortcuts}
        focusMode={focusMode}
        proseCheck={proseCheck}
        onToggleFocusMode={() => setFocusMode((value) => !value)}
        onToggleProseCheck={() => setProseCheck((value) => !value)}
        item={entry}
        resolveAsset={resolveAsset}
        onInsertImage={onInsertImage}
        documentSettings={project.documentSettings}
        templateId={project.templateId}
        footnoteNumbers={footnoteNumbers}
        footnotes={(project.research?.footnotes ?? [])
          .filter((n) => footnoteNumbers[n.id])
          .map((n) => ({
            id: n.id,
            number: footnoteNumbers[n.id],
            text: n.text,
            citation: footnoteText(n, project.research!, citationContext[n.id]?.form, citationContext[n.id]?.locator),
            editable: true,
            sourced: !!n.sourceId,
          }))}
        onFootnoteTextChange={(id, text) => {
          if (mountEpoch !== editorEpochRef.current) return;
          if (current.current?.id !== project.id) return; // this editor's project is no longer the open one
          mutate((p) => ({
            ...p,
            research: p.research && {
              ...p.research,
              footnotes: p.research.footnotes.map((n) =>
                n.id === id ? { ...n, text } : n,
              ),
            },
          }));
        }}
        onFootnoteDelete={(id) => {
          if (mountEpoch !== editorEpochRef.current) return;
          if (current.current?.id !== project.id) return;
          // The marker and the empty record must leave in one
          // revision, so the record removal rides on the content
          // change the Writer dispatches right after this call.
          const amendment = {
            projectId: project.id,
            entryId: entry.id,
            undoLabel: "Delete footnote",
            amend: (p: Project): Project => ({
              ...p,
              research: p.research && {
                ...p.research,
                footnotes: p.research.footnotes.filter(
                  (n) => n.id !== id || n.text !== "" || n.sourceId,
                ),
              },
            }),
          };
          pendingContentChange.current = amendment;
          // Safety net: if the content change never reached
          // onEdit, drop the amendment instead of applying it to
          // a later, unrelated edit.
          queueMicrotask(() => {
            if (pendingContentChange.current === amendment)
              pendingContentChange.current = null;
          });
        }}
        onFootnote={(id) => {
          if (cardFits) {
            openCard(id);
            setDestination("research");
            return;
          }
          setFullResearch(true);
          setFocusFootnote(id);
          setFocusSource(undefined);
          setResearchEpoch((n) => n + 1);
          setResearchTab("sources");
          setDestination("research");
        }}
        layout={project.pageLayout}
        onDocumentSettingsChange={(patch) => {
          if (mountEpoch !== editorEpochRef.current) return;
          if (current.current?.id !== project.id) return;
          // Every caller is a Page setup row (Page numbers, Page header text, Different first page,
          // Position): each is one undo step. Typing in Page header text keeps one label, so the
          // undo stack folds the keystrokes into a single step.
          const label = "pageHeaderText" in patch
            ? "Page header text"
            : `Page setup: ${Object.keys(patch).join(", ")} ${JSON.stringify(patch)}`;
          mutate((p) => ({
            ...p,
            documentSettings: { ...p.documentSettings, ...patch },
          }), undefined, { label, undo: true });
        }}
        onLayoutChange={(pageLayout, exported) => {
          if (mountEpoch !== editorEpochRef.current) return;
          if (current.current?.id !== project.id) return;
          const before = current.current;
          const previous = before?.pageLayout ?? {
            ...defaultPageLayout,
            margin: editorSettings(before?.documentSettings).marginInches * 96,
          };
          const changed = Object.keys(pageLayout).filter((key) =>
            JSON.stringify((pageLayout as unknown as Record<string, unknown>)[key]) !==
            JSON.stringify((previous as unknown as Record<string, unknown>)[key]),
          );
          const rulerKeys = changed.filter((key) => key === "margin" || key === "margins");
          const label = rulerKeys.length
            ? `Ruler ${pointerInput.current ? "drag" : `key ${Date.now()}`}: ${rulerKeys.join(" + ")}`
            : `Page layout: ${changed.join(", ")} ${JSON.stringify(pageLayout)}`;
          mutate(
            (p) => {
              const sameMargin =
                pageLayout.margin ===
                (p.pageLayout?.margin ?? editorSettings(p.documentSettings).marginInches * 96);
              // Screen and export margins are one set: a ruler edit moves the export margins in the same undo step.
              const marginsEdited =
                !!pageLayout.margins &&
                JSON.stringify(pageLayout.margins) !== JSON.stringify(p.pageLayout?.margins);
              if (sameMargin && !marginsEdited) return { ...p, pageLayout };
              return {
                ...p,
                pageLayout,
                documentSettings: {
                  ...p.documentSettings,
                  marginInches: exported ? exported.top : pageLayout.margin / 96,
                  ...(exported ? { margins: exported } : {}),
                },
              };
            },
            undefined,
            // Switching Page view or zooming is only how the page is shown; Undo skips it.
            { label, undo: changed.some((key) => key !== "mode" && key !== "zoom") },
          );
        }}
        onEditorReady={callbacksFor(entry.id).editor}
        onWriterCommands={callbacksFor(entry.id).writer}
        onSelectionChange={reattachment ? (editor) => {
          const { from, to, empty } = editor.state.selection;
          const hasText = !empty && !!editor.state.doc.textBetween(from, to, "\n");
          setReattachment((pending) => pending?.projectId === project.id && pending.entryId === entry.id
            ? { ...pending, selection: hasText ? { from, to } : null } : pending);
        } : undefined}
        onExtract={(editor) => { if (current.current?.id !== project.id) return; extract(editor); }}
        onLink={(value, apply) =>
          setNameDialog({
            title: value ? "Edit link" : "Add link",
            label: "Link address",
            value: value || "https://",
            action: (url) => {
              if (!/^https?:\/\//i.test(url))
                throw new Error(
                  "Links must start with http:// or https://",
                );
              apply(url);
            },
          })
        }
        onEdit={(content, text, transaction) => {
          // An editor mounted before the latest restore holds old text: its edit must not overwrite it.
          if (mountEpoch !== editorEpochRef.current) return;
          // A late change from the editor of a project that is no longer open must not land in the open one (a duplicate shares its section ids).
          if (current.current?.id !== project.id) return;
          const amendment = pendingContentChange.current;
          pendingContentChange.current = null;
          mutate((p) => {
            const next = { ...p, entries: p.entries.map((e) => e.id === entry.id ? { ...e, content, text, updatedAt: now() } : e) };
            return amendment?.projectId === p.id && amendment.entryId === entry.id ? amendment.amend(next) : next;
          }, { entryId: entry.id, transaction }, amendment?.undoLabel
            ? { label: amendment.undoLabel, undo: true }
            : undefined);
          if (amendment?.undoLabel) notifyUndo("Deleted footnote");
        }}
        onComment={() => addAnnotation("comment")}
        onPageStatus={(s) =>
          setPageStatus((prev) =>
            prev[entry.id]?.current === s.current && prev[entry.id]?.total === s.total
              ? prev
              : { ...prev, [entry.id]: s },
          )
        }
        header={
          pane ? undefined : entry.origin ? (
            <p className="origin">
              Kept from “{entry.origin.sectionTitle}” --{" "}
              {new Date(entry.origin.removedAt).toLocaleDateString()}
            </p>
          ) : undefined
        }
        editorLabel={pane && pane.index > 0 ? `Writing editor, ${paneNames(pane.count)[pane.index]} pane` : undefined}
        showToolbar={!pane || entry.id === focusedEntryId}
        toolbarTarget={splitOn ? splitToolbar : undefined}
      />
    );
  };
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
  // Scrollspy lines (R1): in Read mode the sidebar line of the section being read is
  // active; a line click eases the Read view to that section (instant from a keyboard
  // or under Reduce Motion), and a wheel or touch by the reader cancels the scroll.
  const readScroller = () => document.querySelector<HTMLElement>(".manuscript-read");
  const readSpy = useReadSpy(mode === "read", sections.map((e) => e.id), readScroller);
  const readActiveId = readSpy.id;
  // Wave 5 A3: the active line fills as the focused pane's editor scrolls (Write mode) or
  // as the reader moves through the section (Read mode). `.writer-scroll` is the element
  // that scrolls in every layout (measured; see scrollspy.ts).
  const writeScroller = () =>
    document.querySelector<HTMLElement>(`.split-pane[data-focused] .writer-scroll`) ??
    document.querySelector<HTMLElement>(".writer-scroll");
  const writeProgress = useWriteProgress(writing, writeScroller);
  const spyProgress = mode === "read" ? readSpy.progress : writeProgress;
  const cancelReadScroll = useRef<() => void>(() => {});
  const scrollToSection = (id: string, viaKeyboard: boolean) => {
    const scroller = readScroller();
    const target = document.getElementById("read-" + id);
    if (!scroller || !target || !scroller.contains(target)) return;
    cancelReadScroll.current();
    const top =
      target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 100;
    const stop = () => cancelReadScroll.current();
    let cancel = () => {};
    cancelReadScroll.current = () => {
      cancel();
      scroller.removeEventListener("wheel", stop);
      scroller.removeEventListener("touchstart", stop);
      cancelReadScroll.current = () => {};
    };
    scroller.addEventListener("wheel", stop, { passive: true });
    scroller.addEventListener("touchstart", stop, { passive: true });
    // The listeners go as soon as the scroll finishes on its own, not only on the next click or wheel.
    cancel = easedScrollTo(scroller, Math.max(0, top), {
      instant: viaKeyboard,
      onDone: () => cancelReadScroll.current(),
    });
  };
  focusedEntry.current = focusedEntryId;
  useEffect(() => {
    const editor = paneEditors.current[focusedEntryId] ?? null;
    if (editorRef.current !== editor) editorReady(editor);
  }, [focusedEntryId, editorReady]);
  // Floating sidebar (wave 5 C2, consumed by C3): measure the room beside the
  // document column with C1's useMarginFit, and pass the left fit + vertical
  // extent down. Read mode, page view and split view feed the context; a
  // destination page or Versions hides the document (no fit), and the key
  // re-measures on changes that resize nothing the hook observes (C3).
  const documentOnScreen = (mode === "read" || writing) && !versions;
  const floatKey = [project?.id, destination, active, project?.pageLayout?.zoom, focusMode].join("|");
  const floatCtx = useMemo(
    () => ({
      mode,
      paged: project?.pageLayout?.mode === "pages",
      split: !!split,
      documentOnScreen,
      key: floatKey,
      zoom: project?.pageLayout?.zoom,
    }),
    [mode, project?.pageLayout?.mode, split, documentOnScreen, floatKey, project?.pageLayout?.zoom],
  );
  // Room the pinned sidebar takes when docked (its --sidebar-width, whether it floats now or
  // not) and the room an open aside takes (panel + the resizer's 3 px: 6 px less its -3 px
  // margin). The fit lays out each floating/docked combination from these, so it never depends
  // on which one is on screen now. Only the research panel gives way to the card.
  const dockedRoom = () => {
    const shell = document.querySelector<HTMLElement>(".sidebar-shell");
    const pinned = !!shell && shell.classList.contains("is-pinned");
    const asideOpen = destination === "fragments" || destination === "research";
    return {
      sidebar: pinned && shell ? parseFloat(shell.style.getPropertyValue("--sidebar-width")) || 0 : 0,
      aside: asideOpen ? asideWidth + 3 : 0,
      asideStays: destination === "fragments" || fullResearch,
    };
  };
  const floatFitRaw = useMarginFit(workspaceRef, floatCtx, floating, SIDEBAR_MAX, dockedRoom);
  const floatFit = {
    fits: floatFitRaw.left.fits,
    width: floatFitRaw.left.width,
    top: floatFitRaw.top,
    bottom: floatFitRaw.bottom,
  };
  // Citation card (C5): shown instead of the research panel while floating is
  // on, the right margin has room and there is one pane. Otherwise the panel
  // renders exactly as before, so the fallback is automatic.
  const cardFits = floating && floatFitRaw.right.fits && !split;
  const showCard = cardFits && !fullResearch && destination === "research";
  // The toast sits left of an aside, and left of the card only when the card reaches down to
  // the toast's corner; otherwise it stays in the corner, clear of the card and the sheet.
  const asideOnScreen = destination === "fragments" || (destination === "research" && !showCard);
  const [cardLow, setCardLow] = useState(false);
  const noticeClear = showCard ? (cardLow ? floatFitRaw.right.width + FLOAT_GAP : 0) : asideOnScreen ? asideWidth : 0;
  // Last input was a pointer (not a key): a pointer open animates, a key open
  // never does. Focus-visible cannot tell: the editor always matches it, and
  // WebKit does not focus a clicked button.
  const pointerInput = useRef(false);
  useEffect(() => {
    const pointer = () => { pointerInput.current = true; };
    const key = () => { pointerInput.current = false; };
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", key, true);
    };
  }, []);
  const researchAside = useRef<HTMLElement>(null);
  useResearchAsideEntrance(researchAside, destination === "research" && !showCard, () => pointerInput.current);
  useProjectSwapMotion(!!project, () => pointerInput.current);
  const openCard = (footnoteId?: string) => {
    cardReturn.current = document.activeElement;
    setCardAnimate(pointerInput.current);
    setCardFootnote(footnoteId);
    setFullResearch(false);
    setCardEpoch((n) => n + 1);
  };
  const historyProps = {
    project, versions, history, preview, previewName,
    onShow: showVersions,
    onClose: () => { setVersions(null); setPreview(null); },
    onSnapshot: snapshot,
    onOpenVersion: (v: Version) =>
      void run(async () => {
        const startedIn = project!.id;
        const loaded = await storage.version(startedIn, v.id, history);
        if (current.current?.id !== startedIn) return; // another project opened during the read
        setPreview(loaded);
        setPreviewName(v.name);
      }),
    onClosePreview: () => setPreview(null),
    onRestoreEntry: restoreEntry,
    onRestoreVersion: () => restoreVersion(),
    onRestoreLoaded: (p: Project, name: string) => restoreVersion(p, name),
    onCompareLoaded: (state: Project, name: string) => { setPreview(state); setPreviewName(name); },
    loadVersion: (v: Version) => storage.version(project!.id, v.id, true),
  };
  // Command palette (E3w). A modal that is up (or opens) keeps the palette shut:
  // the palette sits below .modal-backdrop in z-order.
  const modalOpen = !!(nameDialog || choice || importBusy || importPreview || cslImportPreview || preview);
  useEffect(() => {
    if (modalOpen) setPaletteOpen(false);
  }, [modalOpen]);
  const goToDestination = (id: string) => {
    if (id === "research") openCard();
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
              return setNotice("That project is not in your list (it may be in the Trash).");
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
    select: (entryId) => selectEntry(entryId),
    go: goTo,
    canGo: (id) => id !== "bibliography" || (!!project && showBibliography(project)),
    openSettings: (tab) => {
      if (!project) {
        setLibrarySettingsRequest((n) => n + 1);
        if (tab) openSettingsTab(tab);
        return;
      }
      goTo("settings");
      if (tab) openSettingsTab(tab);
    },
    notify: (text, action) => setNotice(text, action),
    snapshot: snapshotNow,
    refreshLibrary,
    app: appCommands,
  });
  const actionCtx = appCtx();
  const recent = readRecentActions();
  const goActionForRow: Record<string, string> = {
    read: "go:read",
    comments: "go:comments",
    history: "go:history",
    settings: "openSettings",
  };
  const bottomRowOrder = project ? bottomRows(project) : ["read", "comments", "history", "settings"];
  const bottomActionIds = bottomRowOrder.flatMap((row) => goActionForRow[row] ?? []).map((id) => "action:" + id);
  // Applied before the recents sort (which is stable), so a recent destination still lifts to the top.
  const orderBottomRows = <T extends { id: string }>(list: T[]): T[] => {
    const slots = list.flatMap((c, i) => (bottomActionIds.includes(c.id) ? [i] : []));
    const ordered = bottomActionIds.flatMap((id) => list.filter((c) => c.id === id));
    const out = [...list];
    slots.forEach((slot, i) => { out[slot] = ordered[i]; });
    return out;
  };
  const paletteCommands: PaletteCommand[] = [
    ...orderBottomRows(allActions()
      .filter((a) => a.id !== "commandPalette" && (!a.enabled || a.enabled(actionCtx)))
      .map((a) => ({
        id: "action:" + a.id,
        label: a.menuLabel ?? a.label,
        group: a.group,
        hint: hintFor(a.id),
        run: () => { rememberAction(a.id); runAction(a.id, appCtx()); },
      })))
      .sort((x, y) => rank(recent, x.id) - rank(recent, y.id)),
    ...(!project ? [] : [
    ...project.order.flatMap((id) => {
      const e = project.entries.find((x) => x.id === id);
      return e ? [{ id: "entry:" + e.id, label: "Go to " + e.title, group: "Sections", run: () => selectEntry(e.id) }] : [];
    }),
    ...project.entries.filter((e) => e.kind === "fragment").map((e) => ({
      id: "entry:" + e.id, label: "Go to " + e.title, group: "Fragments", run: () => selectEntry(e.id),
    })),
    ]),
  ];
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
      onGoToCitation={(i) => {
        if (!i.footnoteId) return;
        // goToFootnote never leaves Settings by itself.
        goToDestination("manuscript");
        goToFootnote(i.footnoteId);
      }}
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
      <div className="app">
        {!project ? (
          <ProjectLibrary
            projects={library}
            listed={libraryListed}
            templates={[
              ...writingTemplates.filter((t) => !t.hidden),
              ...customTemplates,
            ].map((t) => ({
              id: t.id,
              name: t.name,
            }))}
            onCreate={create}
            colours={
              appearance.palette === "color"
                ? SWATCHES.map((s) => ({
                    id: s,
                    label: s[0].toUpperCase() + s.slice(1),
                    colour: `var(--swatch-${s})`,
                  }))
                : undefined
            }
            onOpen={(id) => void run(() => open(id))}
            onDelete={(s) => void trashProject(s.id)}
            onTrashMany={(list) => void trashProjects(list.map((s) => s.id))}
            onImport={(file) => void run(() => importProject(file))}
            onImportWriting={(file) => void run(() => importWriting(file))}
            dropEnabled={!busy && !importBusy && !importPreview && !nameDialog && !choice}
            onDropError={(message) => setError(message)}
            settings={settingsPage}
            settingsRequest={librarySettingsRequest}
            damagedJournals={damagedJournals}
            onExportJournal={(d) =>
              download(d.key + ".txt", d.raw, "text/plain")
            }
            onDiscardJournal={(d) =>
              void run(async () => {
                discardJournal(
                  appStorage(),
                  d.key.slice(journalKey("").length),
                );
                await refreshLibrary();
              })
            }
            damagedFolders={damagedFolders}
            path={path}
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
              newFragmentId={newFragmentId}
              project={project}
              activeDestination={destination}
              openIds={openIds}
              readActiveId={readActiveId}
              onScrollToSection={scrollToSection}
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
              onDestination={(id) => {
                if (id === "research") openCard();
                setDestination(id);
                setFocusSource(undefined);
                if (id === "read") setMode("read");
                else if (id !== "history") setMode("write");
              }}
              onEntryDetails={(id, patch) =>
                mutate((p) => ({
                  ...p,
                  entries: p.entries.map((e) =>
                    e.id === id ? { ...e, ...patch } : e,
                  ),
                }))
              }
              collectionItems={{
                research: [
                  ...(showBibliography(project)
                    ? [{ id: "bibliography", title: "Bibliography" }]
                    : []),
                  ...(project.research?.sources ?? []).flatMap((s) => [
                    { id: s.id, title: sourceSummary(s) },
                    ...(s.pdf ? [{ id: `pdf:${s.id}`, title: s.pdf.name, depth: 1 as const, beside: { kind: "pdf" as const, sourceId: s.id } }] : []),
                  ]),
                  ...(project.research?.pdfs ?? []).map((pdf) => ({ id: `pdf:${pdf.id}`, title: pdf.name, beside: { kind: "pdf" as const, sourceId: pdf.id } })),
                  ...(project.research?.notes ?? []).map((n) => ({
                    id: n.id,
                    title: previewText(n.text, 70) || "Research note",
                    detail: n.kind,
                  })),
                ],
                comments: (project.annotations ?? [])
                  .filter((a) => !a.resolved)
                  .map((a) => ({ id: a.id, title: a.text })),
                history: (versions ?? []).map((v) => ({
                  id: v.id,
                  title: v.name,
                })),
              }}
              onCollectionSelect={(group, id) => {
                setDestination(group);
                setMode("write");
                if (group === "history")
                  void run(async () => {
                    const loaded = await storage.version(project.id, id, history);
                    if (current.current?.id !== project.id) return; // another project opened during the read
                    setPreview(loaded);
                    setPreviewName(
                      versions?.find((v) => v.id === id)?.name ?? "Snapshot",
                    );
                  });
                if (group === "research" && id === "bibliography")
                  setDestination("bibliography");
                else if (
                  group === "research" &&
                  project.research?.notes.some((n) => n.id === id)
                ) {
                  setFullResearch(true);
                  setResearchTab("notes");
                  setFocusFootnote(undefined);
                  setFocusSource(undefined);
                  setResearchEpoch((n) => n + 1);
                } else if (group === "research") {
                  setFullResearch(true);
                  setResearchTab("sources");
                  setFocusFootnote(undefined);
                  setFocusSource(id);
                  setResearchEpoch((n) => n + 1);
                }
              }}
              onCollectionAdd={(group) => {
                if (group === "comments") addAnnotation();
                else if (group === "history") snapshot();
                else {
                  // Adding a research note needs the panel's Notes tab.
                  setFullResearch(true);
                  setDestination(group);
                  setMode("write");
                  setResearchTab("notes");
                  setFocusFootnote(undefined);
                  setFocusSource(undefined);
                  setResearchEpoch((n) => n + 1);
                  mutate((p) => ({
                    ...p,
                    research: {
                      ...(p.research ?? {
                        sources: [],
                        notes: [],
                        footnotes: [],
                      }),
                      notes: [
                        ...(p.research?.notes ?? []),
                        { id: crypto.randomUUID(), kind: "personal", text: "" },
                      ],
                    },
                  }));
                }
              }}
              active={active}
              mode={mode}
              query={query}
              onQuery={setQuery}
              onRenameProject={(title) => mutate((p) => ({ ...p, title }))}
              hoverReveal={hoverReveal}
              floating={floating}
              floatFit={floatFit}
              onAdd={add}
              onSelect={selectEntry}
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
                setMode("read");
                setDestination("read");
              }}
              onVersions={() => showVersions()}
            />
            <main className="workspace" aria-busy={busy} ref={workspaceRef}>
              <header className="topbar bar bar-main">
                <div className="cluster gap-2">
                  <button
                    className="slot"
                    aria-label="Toggle sidebar"
                    title={`Toggle sidebar (${hintFor("toggleSidebar")})`}
                    onClick={() =>
                      window.dispatchEvent(
                        new Event("personal-word:reveal-sidebar"),
                      )
                    }
                  >
                    <PanelLeftClose size={16} />
                  </button>
                  <nav className="breadcrumb" aria-label="Breadcrumb">
                    <ol>
                      <li aria-current="page">
                        {writing && item ? (
                          <>
                            <button
                              className="breadcrumb-title"
                              title={"Rename " + item.kind}
                              aria-label={"Rename " + item.kind}
                              onClick={() => rename(item)}
                            >
                              {item.title}
                            </button>
                            <button
                              className="delete-entry"
                              title={"Delete " + item.kind}
                              aria-label={"Delete " + item.kind}
                              onClick={() => remove(item)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </>
                        ) : destination === "bibliography" ? (
                          "Bibliography"
                        ) : (
                          "Manuscript"
                        )}
                      </li>
                    </ol>
                  </nav>
                </div>
                <div className="cluster gap-4">
                  <button
                    type="button"
                    className={"save-status " + status.state}
                    aria-haspopup="dialog"
                    onClick={(e) => setHealthAt(e.currentTarget.getBoundingClientRect())}
                  >
                    {status.state === "saved" ? (
                      <Check size={16} />
                    ) : status.state === "error" ? (
                      <AlertCircle size={16} />
                    ) : (
                      <span className="save-dot" />
                    )}
                    {status.state === "saved"
                      ? "Saved"
                      : status.state === "pending"
                        ? "Unsaved edits"
                        : status.state === "saving"
                          ? "Saving…"
                          : "Save failed"}
                  </button>
                  {healthAt && project && (
                    <HealthPopover
                      projectId={project.id}
                      status={status}
                      anchor={healthAt}
                      onClose={() => setHealthAt(null)}
                    />
                  )}
                  <button className="snapshot-button" onClick={snapshot}>
                    <History size={16} /> Snapshot
                  </button>
                  <ExportMenu
                    project={current.current ?? project}
                    open={exportMenuOpen}
                    onOpenChange={setExportMenuOpen}
                    onNotice={setNotice}
                    onError={setError}
                    onExportSettings={() => {
                      pendingSettingsSection.current = "Export document";
                      goToDestination("settings");
                      openSettingsTab("page");
                      // The tab swaps inside the Settings page, not in this component: look again after it draws.
                      requestAnimationFrame(() => requestAnimationFrame(() => {
                        if (!landOnSettingsSection()) pendingSettingsSection.current = null;
                      }));
                    }}
                    onExportComplete={exportCompleteProject}
                    onGoToCitation={(i) => { if (i.footnoteId) goToFootnote(i.footnoteId); }}
                  />
                </div>
              </header>
              {mode === "read" && sections.length > 1 && (
                <nav className="proximity-nav" aria-label="Manuscript sections">
                  {sections.map((section) => (
                    <button
                      key={section.id}
                      aria-label={"Jump to " + section.title}
                      onClick={() =>
                        document
                          .getElementById("read-" + section.id)
                          ?.scrollIntoView({
                            behavior: window.matchMedia(
                              "(prefers-reduced-motion: reduce)",
                            ).matches
                              ? "instant"
                              : "smooth",
                            block: "start",
                          })
                      }
                    >
                      <span>{section.title}</span>
                      <i aria-hidden="true" />
                    </button>
                  ))}
                </nav>
              )}
              {destination === "settings" ? (
                settingsPage
              ) : destination === "bibliography" ? (
                <BibliographyPage
                  items={bibliography}
                  settings={project.documentSettings}
                  paged={reader.paged}
                  onPagedChange={(paged) => setReader({ ...reader, paged })}
                  layout={project.pageLayout ?? { ...defaultPageLayout, mode: "pages" }}
                  pageSettings={exportSettings(project.documentSettings)}
                  templateId={project.templateId}
                  revision={`${project.id}|${project.revision}`}
                  onChange={(patch) =>
                    mutate((p) => ({
                      ...p,
                      documentSettings: {
                        ...p.documentSettings,
                        ...patch,
                      },
                    }))
                  }
                />
              ) : destination === "comments" ? (
                <CommentsPanel
                  project={project}
                  onChange={(annotations) =>
                    mutate((p) => ({ ...p, annotations }))
                  }
                  onAdd={() => addAnnotation()}
                  onReattach={startReattachment}
                  onJump={(annotation) => {
                    pendingJump.current = annotation.id;
                    openEntry(annotation.entryId);
                    setMode("write");
                    setDestination("manuscript");
                    setNotice(annotation.quote ? "Opened commented passage." : "Opened section.");
                  }}
                />
              ) : mode === "read" ? (
                <div
                  className={"manuscript-read" + (reader.paged ? " is-page-view" : "")}
                  style={
                    reader.paged
                      ? ({
                          "--document-font": reader.font,
                          "--document-size": `${reader.size}px`,
                          "--document-line": reader.spacing,
                        } as CSSProperties)
                      : undefined
                  }
                >
                  <div
                    className="cluster gap-3 reader-options"
                    role="toolbar"
                    aria-label="Reading display"
                  >
                    <label className="cluster gap-2">
                      Font
                      <Dropdown
                        label="Font"
                        value={reader.font}
                        onChange={(font) => setReader({ ...reader, font })}
                        options={[
                          {
                            value: "var(--ui-font)",
                            label: "Interface font",
                          },
                          {
                            value: "-apple-system, sans-serif",
                            label: "System sans",
                          },
                          { value: "Georgia, serif", label: "Georgia" },
                          { value: "monospace", label: "Monospace" },
                        ]}
                      />
                    </label>
                    <label className="cluster gap-2">
                      Size
                      <input
                        aria-label="Reading font size"
                        type="number"
                        min="10"
                        max="48"
                        value={reader.size}
                        onChange={(e) =>
                          setReader({ ...reader, size: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label className="cluster gap-2">
                      Line spacing
                      <input
                        aria-label="Reading line spacing"
                        type="number"
                        min="1"
                        max="3"
                        step="0.1"
                        value={reader.spacing}
                        onChange={(e) =>
                          setReader({
                            ...reader,
                            spacing: Math.max(
                              1,
                              Math.min(3, Number(e.target.value) || 1.6),
                            ),
                          })
                        }
                      />
                    </label>
                    <button
                      type="button"
                      aria-pressed={reader.paged}
                      onClick={() => setReader({ ...reader, paged: !reader.paged })}
                    >
                      Page view
                    </button>
                  </div>
                  {reader.paged ? (
                    <>
                      <div className="eyebrow">MANUSCRIPT -- READ ONLY</div>
                      <button
                        className="text-button"
                        onClick={() =>
                          download(
                            project.title + ".txt",
                            sections
                              .map((e) => e.title + "\n\n" + e.text)
                              .join("\n\n"),
                            "text/plain",
                          )
                        }
                      >
                        Export plain text <Download size={16} />
                      </button>
                      {/* Every block is a direct child of the sheet's surface, so pages can break between them. */}
                      <PagedSheet
                        layout={project.pageLayout ?? { ...defaultPageLayout, mode: "pages" }}
                        settings={exportSettings(project.documentSettings)}
                        templateId={project.templateId}
                        contentKey={`${project.id}|${project.revision}|${reader.font}|${reader.size}|${reader.spacing}`}
                        className="read-prose"
                      >
                        <h1>{project.title}</h1>
                        {project.documentSettings?.toc && (
                          <ReadDocument
                            key="contents"
                            content={{ type: "doc", content: [] }}
                            numbers={footnoteNumbers}
                            contents={sections.map((e) => ({ id: e.id, title: e.title }))}
                          />
                        )}
                        {sections.flatMap((e) => [
                          <button
                            key={e.id + ":title"}
                            id={"read-" + e.id}
                            className="read-title"
                            onClick={() => {
                              openEntry(e.id);
                              setMode("write");
                            }}
                          >
                            {e.title} <span>↗</span>
                          </button>,
                          e.text ? (
                            <ReadDocument
                              key={e.id}
                              content={e.content}
                              numbers={footnoteNumbers}
                              resolveAsset={resolveAsset}
                            />
                          ) : (
                            <p key={e.id}>This section is waiting for words.</p>
                          ),
                        ])}
                        {project.research &&
                          Object.keys(footnoteNumbers).length > 0 && [
                            <h2 key="notes" className="reader-heading">Notes</h2>,
                            ...Object.entries(footnoteNumbers).map(([id, number]) => {
                              const note = project.research!.footnotes.find(
                                (n) => n.id === id,
                              );
                              return (
                                <p key={id}>
                                  <sup>{number}</sup>{" "}
                                  {note
                                    ? footnoteText(note, project.research!, citationContext[note.id]?.form, citationContext[note.id]?.locator)
                                    : "Missing note"}
                                </p>
                              );
                            }),
                          ]}
                        {project.documentSettings?.bibliography !== false &&
                          bibliography.some((b) => !b.heading) && [
                            <h2 key="bibliography" className="reader-heading">Bibliography</h2>,
                            ...bibliography.map((b) =>
                              b.heading ? (
                                <h3 key={b.id}>{b.text}</h3>
                              ) : (
                                <p key={b.id} className="reader-entry">
                                  {b.parts.map((part, index) =>
                                    part.italic ? (
                                      <em key={index}>{part.text}</em>
                                    ) : (
                                      <span key={index}>{part.text}</span>
                                    ),
                                  )}
                                </p>
                              ),
                            ),
                          ]}
                      </PagedSheet>
                    </>
                  ) : (
                  <>
                  <div className="eyebrow">
                    CONTINUOUS MANUSCRIPT -- READ ONLY
                  </div>
                  <h1>{project.title}</h1>
                  <button
                    className="text-button"
                    onClick={() =>
                      download(
                        project.title + ".txt",
                        sections
                          .map((e) => e.title + "\n\n" + e.text)
                          .join("\n\n"),
                        "text/plain",
                      )
                    }
                  >
                    Export plain text <Download size={16} />
                  </button>
                  {project.documentSettings?.toc && (
                    <section>
                      <div className="read-prose" style={{ fontFamily: reader.font, fontSize: reader.size, lineHeight: reader.spacing }}>
                        <ReadDocument
                          key="contents"
                          content={{ type: "doc", content: [] }}
                          numbers={footnoteNumbers}
                          contents={sections.map((e) => ({ id: e.id, title: e.title }))}
                        />
                      </div>
                    </section>
                  )}
                  {sections.map((e) => (
                    <section key={e.id} id={"read-" + e.id}>
                      <button
                        className="read-title"
                        onClick={() => {
                          openEntry(e.id);
                          setMode("write");
                        }}
                      >
                        {e.title} <span>↗</span>
                      </button>
                      <div
                        className="read-prose"
                        style={{
                          fontFamily: reader.font,
                          fontSize: reader.size,
                          lineHeight: reader.spacing,
                        }}
                      >
                        {e.text ? (
                          <ReadDocument
                            content={e.content}
                            numbers={footnoteNumbers}
                            resolveAsset={resolveAsset}
                          />
                        ) : (
                          "This section is waiting for words."
                        )}
                      </div>
                    </section>
                  ))}
                  {project.research &&
                    Object.keys(footnoteNumbers).length > 0 && (
                      <section className="reader-footnotes">
                        <h2>Notes</h2>
                        {Object.entries(footnoteNumbers).map(([id, number]) => {
                          const note = project.research!.footnotes.find(
                            (n) => n.id === id,
                          );
                          return (
                            <p key={id}>
                              <sup>{number}</sup>{" "}
                              {note
                                ? footnoteText(note, project.research!, citationContext[note.id]?.form, citationContext[note.id]?.locator)
                                : "Missing note"}
                            </p>
                          );
                        })}
                      </section>
                    )}
                  {project.documentSettings?.bibliography !== false &&
                    bibliography.some((b) => !b.heading) && (
                      <section className="reader-bibliography">
                        <h2>Bibliography</h2>
                        {bibliography.map((b) =>
                          b.heading ? (
                            <h3 key={b.id}>{b.text}</h3>
                          ) : (
                            <p key={b.id}>
                              {b.parts.map((part, index) =>
                                part.italic ? (
                                  <em key={index}>{part.text}</em>
                                ) : (
                                  <span key={index}>{part.text}</span>
                                ),
                              )}
                            </p>
                          ),
                        )}
                      </section>
                    )}
                  </>
                  )}
                </div>
              ) : item ? (
                <div className={"editor-area" + (splitOn ? " is-split" : "")}>
                  {reattachment?.projectId === project.id && reattachment.entryId === item.id && (
                    <div className="reattach-banner" role="region" aria-label="Reattach comment">
                      <span>Select the passage to attach this comment.</span>
                      <button disabled={!reattachment.selection} onMouseDown={(event) => event.preventDefault()} onClick={finishReattachment}>
                        Attach comment to selection
                      </button>
                      <button onClick={() => { setReattachment(null); setDestination("comments"); }}>
                        Cancel reattachment
                      </button>
                    </div>
                  )}
                  {splitOn && (
                    <div className="writer split-toolbar" ref={setSplitToolbar} />
                  )}
                  <div
                    className="split-panes"
                    key="split-panes"
                    data-single={splitOn ? undefined : ""}
                  >
                    {/* One list for one pane and for several, keyed by what each pane shows: a pane
                        keeps its editor (undo history, scroll) when another opens or closes. */}
                    {(splitOn && split ? split.panes : [{ kind: "entry", id: item.id } as PaneContent]).map((content, index, list) => {
                      const names = paneNames(list.length);
                      const entry = content.kind === "entry" ? project.entries.find((e) => e.id === content.id) : undefined;
                      const pdfSource = splitSources(content);
                      const paneShares = splitOn && split ? shares(split) : [1];
                      const focusThis = splitOn && split ? () => changeSplit(focusPane(split, index)) : undefined;
                      return (
                        <Fragment key={content.kind === "entry" ? "e:" + content.id : "p:" + content.sourceId}>
                          {splitOn && split && index > 0 && (
                            <SplitDivider
                              position={paneShares.slice(0, index).reduce((sum, share) => sum + share, 0)}
                              onPosition={(position) => resizePanes(index - 1, position)}
                              label={list.length === 2 ? "Resize split view" : `Resize split view, ${names[index - 1]} divider`}
                              min={list.length === 2 ? 25 : 20}
                              max={list.length === 2 ? 75 : 80}
                            />
                          )}
                          <section
                            className="split-pane"
                            data-side={names[index]}
                            data-focused={splitOn && split && index === split.focused ? "" : undefined}
                            aria-label={names[index][0].toUpperCase() + names[index].slice(1) + " pane"}
                            style={splitOn ? ({ "--pane-share": paneShares[index] } as CSSProperties) : undefined}
                            onPointerDownCapture={focusThis}
                            onFocusCapture={focusThis}
                          >
                            {splitOn && split && (
                              <div className="split-pane-header bar bar-compact bar-main">
                                <span className="split-pane-title">{content.kind === "entry"
                                  ? entry?.title
                                  : pdfSource?.pdf?.name ?? "PDF"}</span>
                                {entry?.origin && (
                                  <span className="split-pane-origin">
                                    Kept from “{entry.origin.sectionTitle}” --{" "}
                                    {new Date(entry.origin.removedAt).toLocaleDateString()}
                                  </span>
                                )}
                                {canClose(split, index) && (
                                  <span className="cluster flush-end">
                                    <button
                                      className="split-close slot"
                                      aria-label={`Close ${names[index]} pane`}
                                      title={`Close ${names[index]} pane`}
                                      onClick={() => closeSplitPane(index)}
                                    >
                                      <X size={16} />
                                    </button>
                                  </span>
                                )}
                              </div>
                            )}
                            {content.kind === "entry"
                              ? entry && (
                                  <>
                                    {renderWriter(entry, splitOn ? { index, count: list.length } : undefined)}
                                    {splitOn && paneFooter(entry, names[index], index === 0)}
                                  </>
                                )
                              : pdfSource
                                ? <PdfPane projectId={project.id} source={pdfSource} />
                                : <p role="alert">This PDF is not stored in this project.</p>}
                          </section>
                        </Fragment>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="empty-editor">
                  <h1>A little room to begin.</h1>
                  <button className="primary" onClick={() => add("section")}>
                    Create a section
                  </button>
                </div>
              )}
              {!(splitOn && item && mode !== "read") && (
                <PaneFooter
                  side="single"
                  status={writing && project.pageLayout?.mode === "pages" ? (item && pageStatus[item.id]) || ONE_PAGE : undefined}
                  words={mode === "read" ? sections.reduce((n, e) => n + words(e.text), 0) : words(item?.text ?? "")}
                  characters={item?.text.length ?? 0}
                  goals={hasGoals ? goalsNode : undefined}
                  items={footerChoice}
                  sessionWords={sessionWordsOf(project)}
                />
              )}
              {showCard && (
                // z-index 39: above the document, below the format bar, its
                // menus and every Popover (all 40), so no menu opens under it.
                <div
                  ref={cardBox}
                  className="citation-card-float"
                  style={{ position: "absolute", right: FLOAT_GAP, zIndex: "var(--layer-card)" }}
                >
                  <CitationCard
                    key={cardEpoch}
                    data={project.research ?? { sources: [], notes: [], footnotes: [] }}
                    onChange={(research) => { if (current.current?.id !== project.id) return; mutate((p) => ({ ...p, research })); }}
                    onInsertFootnote={editorRef.current ? insertFootnote : undefined}
                    footnoteId={cardFootnote}
                    citationContext={citationContext}
                    width={floatFitRaw.right.width}
                    animateIn={cardAnimate}
                    onOpenFullPanel={(target) => {
                      setFocusSource(target.sourceId);
                      setFocusFootnote(target.footnoteId);
                      setResearchTab("sources");
                      setResearchEpoch((n) => n + 1);
                      setFullResearch(true);
                    }}
                    onClose={closeCard}
                  />
                </div>
              )}
            </main>
            {(destination === "fragments" || (destination === "research" && !showCard)) &&
              asideResizer}
            {destination === "fragments" && (
              <aside
                className="research-aside fragment-aside"
                style={{ width: asideWidth }}
              >
                <header>
                  <strong>Fragment library</strong>
                  <button
                    aria-label="Close fragment library"
                    onClick={() => setDestination("manuscript")}
                  >
                    <X size={16} />
                  </button>
                </header>
                <FragmentLibrary
                  project={project}
                  onOpen={(id) => {
                    openEntry(id);
                    setDestination("fragment-editor");
                    setMode("write");
                  }}
                  onTags={(id, tags) =>
                    mutate((p) => ({
                      ...p,
                      entries: p.entries.map((e) =>
                        e.id === id ? { ...e, tags } : e,
                      ),
                    }))
                  }
                  onCopy={(source, fragment) => {
                    void run(async () => {
                      const target = current.current;
                      if (!target) return;
                      await copyFragmentAssets(target.id, source.id, fragment, storage);
                      if (current.current?.id !== target.id) return;
                      mutate((p) => importFragment(p, source, fragment));
                      setNotice("Fragment copied with its source references.");
                    });
                  }}
                  activeIds={
                    mode === "write"
                      ? [
                          ...(split?.panes ?? []).map((pane) => (pane.kind === "entry" ? pane.id : undefined)),
                          item?.id,
                        ].filter((id): id is string => !!id)
                      : undefined
                  }
                  onEdit={(id, content, text) =>
                    current.current?.id !== project.id ? undefined : mutate((p) => ({
                      ...p,
                      entries: p.entries.map((e) =>
                        e.id === id
                          ? { ...e, content, text, updatedAt: now() }
                          : e,
                      ),
                    }))
                  }
                  onInsert={insertFragment}
                  sections={sections.map((e) => ({ id: e.id, title: e.title }))}
                  onAppend={(fragment, sectionId) =>
                    appendFragment(fragment, sectionId, false)
                  }
                  onDelete={remove}
                />
              </aside>
            )}
            {destination === "research" && !showCard && (
              <aside ref={researchAside} className="research-aside" style={{ width: asideWidth }}>
                <header>
                  <strong>Research</strong>
                  <button
                    aria-label="Close research"
                    onClick={() => {
                      setFullResearch(false);
                      setDestination("manuscript");
                    }}
                  >
                    <X size={16} />
                  </button>
                </header>
                <ResearchPanel
                  key={researchEpoch}
                  project={project}
                  onFlush={() => queue.flush()}
                  onUploadPdf={uploadPdf}
                  initialTab={researchTab}
                  focusFootnoteId={focusFootnote}
                  focusSourceId={focusSource}
                  footnoteLocations={footnoteLocations(project)}
                  onGoToFootnote={goToFootnote}
                  onDeleteTextOnlyFootnote={deleteTextOnlyFootnote}
                  bibliography={bibliography}
                  citationContext={citationContext}
                  onInsertNote={insertResearchNote}
                  onImportCsl={(result) => { if (current.current?.id !== project.id) return; setCslImportPreview({ ...result, projectId: project.id }); }}
                  onCaptureQuote={(note, insert) => { if (insert) insertResearchNote(note); }}
                  onAttachPdf={(sourceId, file) => current.current?.id === project.id ? attachPdf(sourceId, file) : Promise.resolve()}
                  onOpenPdf={openPdfBeside}
                  data={project.research}
                  onChange={(research) => {
                    // A panel drawn for another project (closed during a lookup or a PDF read) never writes here.
                    if (current.current?.id !== project.id) return;
                    mutate((p) => ({ ...p, research }));
                  }}
                  onReorderSources={(id, to) => reorderResearch("sources", id, to)}
                  onInsertFootnote={
                    editorRef.current ? insertFootnote : undefined
                  }
                />
              </aside>
            )}
            <HistoryAside {...historyProps} />
          </>
        )}
        {(error || status.state === "error" || mirrorError) && (
          <div className="error-banner" role="alert">
            <AlertCircle size={16} />
            <span>
              {error ||
                (status.state === "error" ? status.message : mirrorError)}
            </span>
            <button
              onClick={() =>
                void run(async () => {
                  await saveAll();
                  await refreshLibrary();
                })
              }
            >
              Retry
            </button>
            <button aria-label="Dismiss error" onClick={() => setError("")}>
              <X size={16} />
            </button>
          </div>
        )}
        {notice && (
          <Notice
            text={notice.text}
            action={notice.action}
            style={noticeClear ? { right: `calc(${noticeClear}px + var(--space-4))` } : undefined}
            onDismiss={() => setNotice("")}
          />
        )}
        <CommandPalette
          open={paletteOpen}
          commands={paletteCommands}
          animateIn={paletteAnimate}
          onClose={() => setPaletteOpen(false)}
        />
        <ProjectDialogs name={nameDialog} choice={choice} busy={busy} setName={setNameDialog} setChoice={setChoice} setBusy={setBusy} run={run} />
        {importBusy && <ImportBusy filename={importBusy.filename} onCancel={cancelImport} />}
        {importPreview && <ImportPreview preview={importPreview} busy={busy} onCancel={() => setImportPreview(null)} onImport={(title) => {
          setBusy(true);
          void run(() => confirmImport(title)).finally(() => setBusy(false));
        }} />}
        {cslImportPreview && <CslImportPreview
          result={cslImportPreview}
          onCancel={() => setCslImportPreview(null)}
          busy={busy}
          onAdd={(selectedSources, updates) => {
            setBusy(true);
            void run(() => confirmSourceImport(selectedSources, updates)).finally(() => setBusy(false));
          }}
        />}
        <HistoryPreview {...historyProps} />
      </div>
    </div>
    </AppContextProvider>
  );
}
