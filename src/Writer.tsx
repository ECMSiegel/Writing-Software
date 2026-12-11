import {
  useEditor,
  EditorContent,
  type Editor,
  type JSONContent,
} from "@tiptap/react";
import { NotePeekHost, type PeekNote } from "./research/NotePeek.tsx";
import { markerNextToCaret } from "./research/notePeek.ts";
import type { CitationPart } from "./research/citations";
import { useFootnoteNumbers } from "./editor/useFootnoteNumbers";
import { handleCaretScroll, KeyCaretInView } from "./caretScroll";
import { reportsUnzoomedRects, totalZoom } from "./components/floating";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorProps } from "@tiptap/pm/view";
import { CellSelection, cellAround } from "@tiptap/pm/tables";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Ellipsis,
  type LucideIcon,
} from "lucide-react";
import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  useCallback,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  defaultPageLayout,
  paperGeometry,
  type PageLayout,
  screenplayStyles,
  screenplayAttributes,
} from "./editor/formatting";
import "./editor/editor.css";
import "./editor/toolbar-motion.css";
import { useDock } from "./components/dock";
import { documentExtensions } from "./editor/extensions";
import { Find, OPEN_FIND_EVENT, openFind, takePendingFind } from "./editor/find";
import { FindBar } from "./editor/FindBar";
import { exportMarginsFromScreen, marginsLinked, withEdge } from "./page/margins";
import { paragraphRange } from "./editor/paragraphTarget";
import { Pagination, menuPositionInCell, paginate, paginationKey } from "./editor/pagination";
import { TableContextMenu } from "./editor/TableContextMenu";
import {
  FocusMode,
  ProseCheck,
  focusModeKey,
  proseCheckKey,
} from "./editor/writingAids";
import type { ProseIssue } from "./editor/proseCheck";
import { indentKeys } from "./editor/indent";
import { PanelButton } from "./editor/ToolbarControls";
import { FONT_FACES, configuredAlwaysVisible, configuredOverflowOrder, configuredToolbarOrder, getToolbarGroup, type ToolbarContext, type ToolbarPanel } from "./toolbar/registry";
import { allActions, getAction, hintForLabel, runAction, visibleLabel } from "./actions/registry";
import { useAppContext, type AppContext, type WriterCommands } from "./actions/context";
import { resolveChord, type ShortcutOverrides } from "./shortcuts/store";
import { parseChord, sameChord } from "./shortcuts/chords";
import {
  FootnoteBlock,
  FootnoteRows,
  noteAreaLabel,
  type FootnoteNote,
} from "./editor/FootnoteArea";
import { useFootnoteLayout } from "./editor/useFootnoteLayout";
import { SideRuler } from "./editor/SideRuler";
import { PageLabels } from "./editor/PageLabels";
import type { LayoutTraits } from "./layoutTraits";
import { blankPageClick } from "./editor/blankClick";
import { editorSettings, exportSettings } from "./research/documentSettingsDefaults";
import {
  type DocumentSettings,
} from "./research/types";
import { type Entry } from "./model";
import { sameFont } from "./fonts/names";
import { useDocumentFontOptions, useInterfaceFont } from "./fonts/registry";
import { documentFontStack, onScreenFace } from "./editor/documentFont";
import { readSetting, useSetting, writeSetting } from "./settings/store";
import { caretBlink, caretColour, currentLineSetting, selectionColour } from "./settings/defs/surface";
import { contrastRatio } from "./looks/controls";
import { CurrentLine } from "./editor/currentLine";
import { rulerSide, rulerTop } from "./settings/defs/page";
import { toolbarHidden, toolbarOrder as toolbarOrderSetting } from "./settings/defs/toolbar";
import { focusHideToolbar } from "./settings/defs/focus";

type ToolbarGroup = string;

type GroupWidths = Partial<Record<ToolbarGroup, number>>;
type RulerDrag = {
  kind: "margin" | "topGap";
  edge?: "left" | "right" | "top" | "bottom";
  /** "y" for the side ruler: the vertical pointer distance moves the margin. */
  axis?: "x" | "y";
  scale: number;
  startX: number;
  startY: number;
  startValue: number;
  nextValue: number;
};
/** The two ruler switches. The side ruler key is absent before this existed: an old "true" turns both on. */
function readRulerPrefs(): { top: boolean; side: boolean } {
  try {
    const top = readSetting(rulerTop);
    const side = readSetting(rulerSide);
    return { top, side: side === null ? top : side };
  } catch {
    return { top: false, side: false };
  }
}
/** Half the ruler marker's width (editor.css .ruler-margin-marker), so its point sits on the margin. */
const RULER_MARKER_HALF = 6;
const RULER_PREFERENCE_EVENT = "folio-ruler-preference-change";

const NO_SHORTCUT_OVERRIDES: ShortcutOverrides = {};

export function Writer({
  item,
  onEdit,
  onExtract,
  onLink,
  onInsertImage,
  layout: controlledLayout,
  onLayoutChange,
  onDocumentSettingsChange,
  onPageCountChange,
  onPageStatus,
  onEditorReady,
  onWriterCommands,
  onComment,
  onSelectionChange,
  documentSettings,
  templateId,
  layoutTraits,
  footnoteNumbers,
  inlineCitations,
  footnotes,
  onFootnote,
  peekNote,
  onFootnoteTextChange,
  onFootnoteDelete,
  header,
  footer,
  focusMode = false,
  proseCheck = false,
  onToggleFocusMode,
  onToggleProseCheck,
  toolbarTarget,
  showToolbar = true,
  editorLabel = "Writing editor",
  shortcuts = NO_SHORTCUT_OVERRIDES,
}: {
  /** Split view: the format bar renders into this shared slot instead. */
  toolbarTarget?: HTMLElement | null;
  /** Split view: only the focused pane shows its format bar. */
  showToolbar?: boolean;
  editorLabel?: string;
  documentSettings?: Partial<DocumentSettings>;
  templateId?: string;
  /** The project's page-layout traits (APA numbers the title page); read only by the page labels. */
  layoutTraits?: LayoutTraits;
  footnoteNumbers?: Record<string, number>;
  /** APA in-text citations by marker id: drawn in the sentence, never numbered or listed as notes. */
  inlineCitations?: Record<string, CitationPart[]>;
  footnotes?: FootnoteNote[];
  onFootnote?: (id: string) => void;
  /** The note a footnote number shows in the margin when the pointer rests on it (FP3D). */
  peekNote?: PeekNote;
  onFootnoteTextChange?: (id: string, text: string) => void;
  /** Called just before an empty source-less note's marker is deleted. */
  onFootnoteDelete?: (id: string) => void;
  onEditorReady?: (editor: Editor | null) => void;
  /** Hands the app this writer's commands while it is on screen, null when it leaves. */
  onWriterCommands?: (commands: WriterCommands | null) => void;
  layout?: PageLayout;
  /** `exported` carries the matching export margins in inches when the margins changed. */
  onLayoutChange?: (layout: PageLayout, exported?: ReturnType<typeof exportMarginsFromScreen>) => void;
  onDocumentSettingsChange?: (patch: Partial<DocumentSettings>) => void;
  onPageCountChange?: (count: number) => void;
  onPageStatus?: (status: { current: number; total: number }) => void;
  onComment?: () => void;
  onSelectionChange?: (editor: Editor) => void;
  header?: ReactNode;
  footer?: ReactNode;
  /** The user's rebound chords; empty means the defaults. */
  shortcuts?: ShortcutOverrides;
  focusMode?: boolean;
  proseCheck?: boolean;
  onToggleFocusMode?: () => void;
  onToggleProseCheck?: () => void;
  item: Entry;
  onEdit: (
    content: JSONContent,
    text: string,
    transaction: Transaction,
  ) => void;
  onExtract: (editor: Editor) => void;
  onLink: (current: string, apply: (url: string) => void) => void;
  onInsertImage?: (file: File) => Promise<{
    assetId: string;
    alt: string;
    width?: number | null;
    height?: number | null;
  } | null>;
  resolveAsset?: (id: string) => Promise<string | null>;
}) {
  const settingsRef = useRef(documentSettings);
  settingsRef.current = documentSettings;
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;
  const appContext = useAppContext();
  const [savedToolbarOrder] = useSetting(toolbarOrderSetting);
  const [hiddenToolbarGroups] = useSetting(toolbarHidden);
  const [focusHidesToolbar] = useSetting(focusHideToolbar);
  const [caretColourValue] = useSetting(caretColour);
  const [caretBlinks] = useSetting(caretBlink);
  const [selectionColourValue] = useSetting(selectionColour);
  const [currentLineOn] = useSetting(currentLineSetting);
  // Preferences can change while this writer is open: calculate all three lists per render.
  const TOOLBAR_ORDER = configuredToolbarOrder(savedToolbarOrder, hiddenToolbarGroups);
  const OVERFLOW_ORDER = configuredOverflowOrder(savedToolbarOrder, hiddenToolbarGroups);
  const ALWAYS_VISIBLE = configuredAlwaysVisible(savedToolbarOrder, hiddenToolbarGroups);
  const actionCtxRef = useRef<AppContext>(appContext);
  const documentFontOptions = useDocumentFontOptions();
  const focusModeRef = useRef(focusMode);
  focusModeRef.current = focusMode;
  const proseCheckRef = useRef(proseCheck);
  proseCheckRef.current = proseCheck;
  const itemRef = useRef(item);
  itemRef.current = item;
  const callbacksRef = useRef({
    onToggleFocusMode,
    onToggleProseCheck,
    onExtract,
  });
  callbacksRef.current = { onToggleFocusMode, onToggleProseCheck, onExtract };
  const analysisRevisionRef = useRef({
    entryId: item.id,
    revision: item.contentRevision ?? 0,
  });
  if (analysisRevisionRef.current.entryId !== item.id) {
    analysisRevisionRef.current = {
      entryId: item.id,
      revision: item.contentRevision ?? 0,
    };
  } else if (
    (item.contentRevision ?? 0) > analysisRevisionRef.current.revision
  ) {
    analysisRevisionRef.current.revision = item.contentRevision ?? 0;
  }
  const [proseIssues, setProseIssues] = useState<ProseIssue[]>([]);
  const [prosePending, setProsePending] = useState(false);
  const [proseUnavailable, setProseUnavailable] = useState(false);
  const [dismissedIssues, setDismissedIssues] = useState<Set<string>>(
    () => new Set(),
  );
  const dismissedIssuesRef = useRef(dismissedIssues);
  dismissedIssuesRef.current = dismissedIssues;
  const [prosePage, setProsePage] = useState(0);
  const pageStatusRef = useRef(onPageStatus);
  pageStatusRef.current = onPageStatus;
  const interfaceFont = useInterfaceFont();
  const editorLook = editorSettings(documentSettings);
  const defaultFont = documentFontStack(editorLook.font, interfaceFont, documentSettings?.screenFont);
  const defaultSize = editorLook.fontSize;
  const defaultLine = editorLook.lineSpacing;
  const [localLayout, setLocalLayout] = useState<PageLayout>({
    ...defaultPageLayout,
    margin: editorLook.marginInches * 96,
  });
  const [rulerPrefs, setRulerPrefs] = useState(readRulerPrefs);
  const rulerShown = rulerPrefs.top;
  const sideRulerShown = rulerPrefs.side;
  const [rulerPreview, setRulerPreview] = useState<RulerDrag | null>(null);
  useEffect(() => {
    const sync = () => {
      setRulerPrefs(readRulerPrefs());
    };
    window.addEventListener("storage", sync);
    window.addEventListener(RULER_PREFERENCE_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(RULER_PREFERENCE_EVENT, sync);
    };
  }, []);
  const toggleRuler = (which: "top" | "side") => {
    const next = { ...rulerPrefs, [which]: !rulerPrefs[which] };
    setRulerPrefs(next);
    try {
      // Both keys are written, so an old "true" is never read as "side follows top" again.
      writeSetting(rulerTop, next.top);
      writeSetting(rulerSide, next.side);
      window.dispatchEvent(new Event(RULER_PREFERENCE_EVENT));
    } catch {
      // The ruler remains available for this writer even when storage is unavailable.
    }
  };
  const layout = controlledLayout ?? localLayout;
  const setLayout = (patch: Partial<PageLayout>) => {
    const next = { ...layout, ...patch };
    setLocalLayout(next);
    onLayoutChange?.(next, patch.margins ? exportMarginsFromScreen(patch.margins) : undefined);
  };
  const [pages, setPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [panel, setPanel] = useState<ToolbarPanel | null>(null);
  const [tableMenuAt, setTableMenuAt] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [overflowCount, setOverflowCount] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const rulerDragRef = useRef<RulerDrag | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  // State, not just a ref, so the observer re-attaches when the bar remounts.
  const [barEl, setBarEl] = useState<HTMLDivElement | null>(null);
  const setBar = useCallback((el: HTMLDivElement | null) => {
    barRef.current = el;
    setBarEl(el);
  }, []);
  useDock(barRef, barEl);
  // Focus mode hides the bar until it is needed: the pointer nears the top of
  // the writing area, keyboard focus enters the bar, or the focusToolbar
  // shortcut runs. A pointer reveal animates; a keyboard reveal is instant.
  const [revealed, setRevealed] = useState(false);
  const [revealByKey, setRevealByKey] = useState(false);
  const revealedRef = useRef(false);
  const hideTimer = useRef<number | undefined>(undefined);
  const panelOpenRef = useRef(false);
  panelOpenRef.current = panel !== null;
  // Only the single-pane bar hides in focus mode: split view's shared bar (toolbarTarget set) stays
  // visible, so neither pane jumps and the bar never covers the pane headers.
  const hidesBar = focusMode && focusHidesToolbar && showToolbar && toolbarTarget === undefined;
  const reveal = useCallback((byKey: boolean) => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = undefined;
    revealedRef.current = true;
    setRevealed(true);
    if (byKey) setRevealByKey(true);
  }, []);
  const scheduleHide = useCallback(() => {
    if (!revealedRef.current || hideTimer.current !== undefined) return;
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = undefined;
      if (panelOpenRef.current) return;
      if (barRef.current?.contains(document.activeElement)) return;
      revealedRef.current = false;
      setRevealed(false);
    }, 600);
  }, []);
  const hideNow = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = undefined;
    revealedRef.current = false;
    setRevealed(false);
  }, []);
  useEffect(() => {
    if (!hidesBar) {
      hideNow();
      setRevealByKey(false);
      return;
    }
    let frame = 0;
    let last: PointerEvent | null = null;
    const onMove = () => {
      frame = 0;
      const bar = barRef.current;
      const host = bar?.parentElement;
      if (!bar || !host || !last) return;
      const rect = host.getBoundingClientRect();
      const nearTop =
        last.clientX >= rect.left &&
        last.clientX <= rect.right &&
        last.clientY >= rect.top &&
        last.clientY <= rect.top + 56;
      const overBar = last.target instanceof Node && bar.contains(last.target);
      if (nearTop || (revealedRef.current && overBar)) {
        setRevealByKey(false);
        reveal(false);
      } else scheduleHide();
    };
    const onPointer = (event: PointerEvent) => {
      last = event;
      if (!frame) frame = requestAnimationFrame(onMove);
    };
    document.addEventListener("pointermove", onPointer);
    return () => {
      document.removeEventListener("pointermove", onPointer);
      cancelAnimationFrame(frame);
      window.clearTimeout(hideTimer.current);
      hideTimer.current = undefined;
    };
  }, [hidesBar, reveal, scheduleHide, hideNow]);
  const focusToolbarNow = () => {
    reveal(true);
    barRef.current
      ?.querySelector<HTMLElement>("button:not(:disabled)")
      ?.focus();
  };
  const focusToolbarRef = useRef(focusToolbarNow);
  focusToolbarRef.current = focusToolbarNow;
  const groupEls = useRef<Partial<Record<ToolbarGroup, HTMLElement | null>>>(
    {},
  );
  const groupWidths = useRef<GroupWidths>({});
  const panelTriggers = useRef<
    Partial<Record<ToolbarPanel, HTMLButtonElement | null>>
  >({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const altInputRef = useRef<HTMLInputElement>(null);
  const imageButtonRef = useRef<HTMLButtonElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [altText, setAltText] = useState("");
  const [isInsertingImage, setIsInsertingImage] = useState(false);

  useEffect(() => {
    if (pendingFile) {
      altInputRef.current?.focus();
    }
  }, [pendingFile]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && (file.type === "image/png" || file.type === "image/jpeg")) {
      setPendingFile(file);
      setAltText("");
    }
  };

  const handleCancelImage = () => {
    setPendingFile(null);
    setAltText("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    editorRef.current?.chain().focus().run();
  };

  const handleCommitImage = async () => {
    const editor = editorRef.current;
    if (!pendingFile || !editor) return;
    const file = pendingFile;
    const customAlt = altText.trim();
    setIsInsertingImage(true);
    try {
      if (onInsertImage) {
        const res = await onInsertImage(file);
        if (res && res.assetId) {
          editor
            .chain()
            .focus()
            .insertImage({
              assetId: res.assetId,
              alt: customAlt || res.alt || "",
              width: res.width ?? null,
              height: res.height ?? null,
            })
            .run();
        }
      }
    } finally {
      setIsInsertingImage(false);
      setPendingFile(null);
      setAltText("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };
  const geometry = paperGeometry(layout);
  const linked = marginsLinked(layout);
  const shownMargins =
    rulerPreview?.kind === "margin" && rulerPreview.edge
      ? withEdge(geometry.margins, rulerPreview.edge, rulerPreview.nextValue, linked)
      : geometry.margins;
  const shownTopGap = rulerPreview?.kind === "topGap" ? rulerPreview.nextValue : geometry.topGap;
  const startRulerDrag = (
    kind: RulerDrag["kind"],
    edge: RulerDrag["edge"],
    event: ReactPointerEvent<HTMLDivElement>,
    axis: RulerDrag["axis"] = "x",
  ) => {
    if (event.button !== 0) return;
    const surface = kind === "margin" ? rulerRef.current : footnotePaper.current;
    if (!surface) return;
    const drag: RulerDrag = {
      kind,
      edge,
      axis,
      startX: event.clientX,
      scale: (layout.zoom / 100) * (layout.mode === "pages" ? fitScale : 1),
      startY: event.clientY,
      startValue: kind === "margin" && edge ? geometry.margins[edge] : geometry.topGap,
      nextValue: kind === "margin" && edge ? geometry.margins[edge] : geometry.topGap,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    rulerDragRef.current = drag;
    setRulerPreview(drag);
  };
  const updateRulerDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = rulerDragRef.current;
    if (!drag) return;
    const nextValue = drag.kind === "margin"
      ? Math.min(192, Math.max(48, drag.startValue + (((drag.axis === "y" ? event.clientY - drag.startY : event.clientX - drag.startX)) / drag.scale) * (drag.edge === "left" || drag.edge === "top" ? 1 : -1)))
      : Math.min(200, Math.max(0, drag.startValue + (event.clientY - drag.startY) / drag.scale));
    const updated = { ...drag, nextValue };
    rulerDragRef.current = updated;
    setRulerPreview(updated);
  };
  const finishRulerDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    updateRulerDrag(event);
    const drag = rulerDragRef.current;
    if (drag && drag.nextValue !== drag.startValue) {
      setLayout(drag.kind === "margin"
        ? { margins: withEdge(geometry.margins, drag.edge!, Math.round(drag.nextValue), linked) }
        : { topGap: Math.round(drag.nextValue) });
    }
    rulerDragRef.current = null;
    setRulerPreview(null);
  };
  const cancelRulerDrag = () => {
    rulerDragRef.current = null;
    setRulerPreview(null);
  };
  const adjustMarginWithKey = (event: ReactKeyboardEvent<HTMLDivElement>, edge: "left" | "right") => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const step = event.shiftKey ? 24 : 6;
    const direction = (event.key === "ArrowRight" ? 1 : -1) * (edge === "left" ? 1 : -1);
    const next = event.key === "Home" ? 48 : event.key === "End" ? 192 : Math.min(192, Math.max(48, Math.round(geometry.margins[edge]) + direction * step));
    setLayout({ margins: withEdge(geometry.margins, edge, next, linked) });
  };
  // Side ruler: the top marker (edge "left" in the drag maths) grows the margin when dragged down.
  const adjustMarginWithSideKey = (event: ReactKeyboardEvent<HTMLDivElement>, edge: "top" | "bottom") => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const step = event.shiftKey ? 24 : 6;
    const direction = (event.key === "ArrowDown" ? 1 : -1) * (edge === "top" ? 1 : -1);
    const next = event.key === "Home" ? 48 : event.key === "End" ? 192 : Math.min(192, Math.max(48, Math.round(geometry.margins[edge]) + direction * step));
    setLayout({ margins: withEdge(geometry.margins, edge, next, linked) });
  };
  const adjustTopGapWithKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const step = event.shiftKey ? 16 : 4;
    const next = event.key === "Home" ? 0 : event.key === "End" ? 200 : Math.min(200, Math.max(0, Math.round(geometry.topGap) + (event.key === "ArrowDown" ? step : -step)));
    setLayout({ topGap: next });
  };
  const [, render] = useState(0);
  const initialContentRef = useRef(item.content);
  const editorRef = useRef<Editor | null>(null);
  const writerRootRef = useRef<HTMLDivElement>(null);
  const editorExtensions = useMemo(
    () => [
      ...documentExtensions({ smart: true }),
      KeyCaretInView,
      Pagination,
      Find,
      FocusMode.configure({ enabled: () => focusModeRef.current }),
      ProseCheck.configure({
        enabled: () => proseCheckRef.current,
        getContext: () => ({
          entryId: itemRef.current.id,
          revision: analysisRevisionRef.current.revision,
        }),
        getDismissed: () => dismissedIssuesRef.current,
        onIssues: (issues) => {
          setProseIssues(issues);
          setProsePage(0);
          setProsePending(false);
        },
        onPending: () => setProsePending(true),
        onUnavailable: () => setProseUnavailable(true),
      }),
      indentKeys(
        () => onScreenFace(settingsRef.current) === "mono",
        () => (settingsRef.current?.firstLineIndent ? 0.5 : 0),
      ),
      Placeholder.configure({ placeholder: "" }),
      CurrentLine,
    ],
    [],
  );
  const editorProps = useMemo<EditorProps>(
    () => ({
      attributes: {
        class: "writing-surface",
        "aria-label": editorLabel,
        spellcheck: "true",
      },
      // Caret scrolling in drawn px where WebKit's zoomed rects would misplace it.
      handleScrollToSelection: handleCaretScroll,
      handleDOMEvents: {
        contextmenu: (view, event) => {
          const mouse = event as MouseEvent;
          const target = mouse.target instanceof Element ? mouse.target : null;
          const cell = target?.closest("td, th");
          const root = writerRootRef.current;
          if (!cell || !view.dom.contains(cell) || !root) return false;
          const position = menuPositionInCell(view, cell, mouse.clientX, mouse.clientY, ($p) => !!cellAround($p));
          const $position = view.state.doc.resolve(position);
          if (!cellAround($position)) return false;
          const rect = root.getBoundingClientRect();
          mouse.preventDefault();
          if (!(view.state.selection instanceof CellSelection)) {
            view.dispatch(
              view.state.tr
                .setSelection(TextSelection.near($position, 1))
                .scrollIntoView(),
            );
          }
          setTableMenuAt({
            x: mouse.clientX - rect.left,
            y: mouse.clientY - rect.top,
          });
          return true;
        },
      },
      handleKeyDown: (_, event) => {
        const action = resolveChord(event, shortcutsRef.current);
        const boundAction = action ? getAction(action) : undefined;
        // Every editor action whose key the person may change runs here (keep as
        // fragment has its own check further down).
        if (boundAction && boundAction.where === "editor" && !boundAction.fixedChord && action !== "keepAsFragment") {
          event.preventDefault();
          runAction(boundAction.id, actionCtxRef.current);
          return true;
        }
        // A formatting action rebound away from its default key: the old key does nothing
        // (swallowed before the editor library's own key map sees it).
        if (!boundAction) {
          const pressed = parseChord(event);
          const moved = allActions().some(
            (a) => a.where === "editor" && !a.fixedChord && a.defaultChord && shortcutsRef.current[a.id] &&
              sameChord(a.defaultChord, pressed),
          );
          if (moved) {
            event.preventDefault();
            return true;
          }
        }
        const activeEditor = editorRef.current;
        if (
          (event.key === "ContextMenu" ||
            (event.key === "F10" && event.shiftKey)) &&
          activeEditor &&
          cellAround(activeEditor.state.selection.$from) &&
          writerRootRef.current
        ) {
          const coords = activeEditor.view.coordsAtPos(
            activeEditor.state.selection.from,
          );
          const rect = writerRootRef.current.getBoundingClientRect();
          event.preventDefault();
          setTableMenuAt({
            x: coords.left - rect.left,
            y: coords.bottom - rect.top,
          });
          return true;
        }
        if (
          event.key === "Tab" &&
          onScreenFace(settingsRef.current) === "mono" &&
          activeEditor
        ) {
          event.preventDefault();
          const current =
            activeEditor.getAttributes("paragraph").paragraphStyle;
          const index = screenplayStyles.indexOf(current);
          const next =
            screenplayStyles[(index + (event.shiftKey ? 4 : 1) + 5) % 5];
          activeEditor
            .chain()
            .updateAttributes("paragraph", screenplayAttributes(next))
            .run();
          return true;
        }
        if (action === "keepAsFragment" && itemRef.current.kind === "section") {
          event.preventDefault();
          runAction(action, actionCtxRef.current);
          return true;
        }
        return false;
      },
    }),
    [],
  );
  const editor = useEditor({
    extensions: editorExtensions,
    content: initialContentRef.current,
    editorProps,
    onUpdate: ({ editor, transaction }) => {
      if (transaction.docChanged) {
        const content = editor.getJSON();
        initialContentRef.current = content;
        if (analysisRevisionRef.current.entryId === itemRef.current.id)
          analysisRevisionRef.current.revision += 1;
        else
          analysisRevisionRef.current = {
            entryId: itemRef.current.id,
            revision: (itemRef.current.contentRevision ?? 0) + 1,
          };
        onEdit(content, editor.getText(), transaction);
      }
    },
    onSelectionUpdate: ({ editor }) => {
      render((x) => x + 1);
      onSelectionChange?.(editor);
    },
    onTransaction: () => render((x) => x + 1),
    // Not []: empty deps make tiptap re-apply these options after every render, which puts back the first aria-label.
  }, [editorExtensions]);
  editorRef.current = editor;
  const restartPerSection = documentSettings?.noteNumbering === "per-section";
  useFootnoteNumbers(editor, footnoteNumbers, restartPerSection, inlineCitations);
  const footnotePaper = useRef<HTMLDivElement>(null);
  const footnoteMeasure = useRef<HTMLDivElement>(null);
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const deleteEmptyNote = (id: string) => {
    if (!editor || inlineCitations?.[id]) return;
    const markers: { pos: number; size: number }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (markers.length) return false;
      if (node.type.name !== "footnoteReference") return undefined;
      if (String(node.attrs.id) !== id) return undefined;
      markers.push({ pos, size: node.nodeSize });
      return false;
    });
    const [marker] = markers;
    if (!marker) return;
    setEditingNote(null);
    onFootnoteDelete?.(id);
    editor
      .chain()
      .focus()
      .deleteRange({ from: marker.pos, to: marker.pos + marker.size })
      .setTextSelection(marker.pos)
      .run();
  };
  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(
      editor.state.tr
        .setMeta(focusModeKey, "refresh")
        .setMeta(proseCheckKey, "refresh"),
    );
  }, [editor, focusMode, proseCheck]);
  useEffect(() => {
    setProseUnavailable(false);
    setProsePending(proseCheck);
    setProsePage(0);
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setMeta(proseCheckKey, "refresh"));
  }, [editor, dismissedIssues, item.id, proseCheck]);
  const referencedIds: string[] = [];
  editor?.state.doc.descendants((node) => {
    const id =
      node.type.name === "footnoteReference" ? String(node.attrs.id) : "";
    if (id && !inlineCitations?.[id] && !referencedIds.includes(id)) referencedIds.push(id);
  });
  const referencedKey = referencedIds.join("\n");
  const notes = referencedIds.flatMap((id) => {
    const note = footnotes?.find((item) => item.id === id);
    return note ? [note] : [];
  });
  // Rows show the same numbers as the markers: section-local when numbering restarts per section.
  const numberedNotes = restartPerSection
    ? notes.map((note) => ({ ...note, number: referencedIds.indexOf(note.id) + 1 }))
    : notes;
  const notesKey = JSON.stringify(notes);
  const { plan: footnotePlan, overlong: hasOverlongFootnote } =
    useFootnoteLayout({
      editor,
      layout,
      geometry,
      documentSettings,
      placement: documentSettings?.notes ?? "foot",
      editingNote,
      notesKey,
      paperRef: footnotePaper,
      measureRef: footnoteMeasure,
    });
  // Endnotes (RP-19) can need a sheet past the last text page.
  const endNotes = documentSettings?.notes === "end" ? footnotePlan?.end : undefined;
  const sheets = endNotes
    ? Math.max(
        pages,
        endNotes.page + 1,
        Math.floor((endNotes.top + endNotes.height - 1) / (geometry.height + geometry.gap)) + 1,
      )
    : pages;
  const knownNotes = useRef<Set<string> | null>(null);
  const pendingNotes = useRef<string[]>([]);
  useEffect(() => {
    knownNotes.current = null;
    pendingNotes.current = [];
  }, [item.id]);
  useEffect(() => {
    const ids = new Set(referencedIds);
    const known = knownNotes.current;
    if (known) {
      for (const id of ids) {
        if (!known.has(id) && !pendingNotes.current.includes(id))
          pendingNotes.current.push(id);
      }
    }
    knownNotes.current = ids;
    pendingNotes.current = pendingNotes.current.filter((id) => {
      if (!ids.has(id)) return false;
      const note = notes.find((item) => item.id === id);
      // A note that cites a source already has its text: opening the empty field would hide the citation.
      return !note || (note.text === "" && !note.sourced);
    });
    const ready = pendingNotes.current.find((id) =>
      notes.some((item) => item.id === id && item.editable),
    );
    if (!ready) return;
    pendingNotes.current = pendingNotes.current.filter((id) => id !== ready);
    setEditingNote(ready);
  }, [referencedKey, notesKey]);
  useEffect(() => {
    if (editingNote && !notes.some((item) => item.id === editingNote))
      setEditingNote(null);
  }, [editingNote, notesKey]);
  useEffect(() => {
    onEditorReady?.(editor);
    return () => onEditorReady?.(null);
  }, [editor, onEditorReady]);
  // A pane keeps its editor when another pane opens beside it, so its name ("middle pane") follows.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const props = editor.options.editorProps;
    if (props.attributes && (props.attributes as Record<string, string>)["aria-label"] === editorLabel) return;
    editor.setOptions({ editorProps: { ...props, attributes: { ...props.attributes, "aria-label": editorLabel } } });
  }, [editor, editorLabel]);
  // Stable hand-up object: each call reads the latest commands through actionCtxRef.
  const handUp = useRef<WriterCommands>({
    focusMode: () => actionCtxRef.current.writer?.focusMode(),
    focusToolbar: () => actionCtxRef.current.writer?.focusToolbar(),
    keepAsFragment: () => actionCtxRef.current.writer?.keepAsFragment(),
    canKeepAsFragment: () => !!actionCtxRef.current.writer?.canKeepAsFragment(),
    canComment: () => !!actionCtxRef.current.writer?.canComment(),
    link: () => actionCtxRef.current.writer?.link(),
    comment: () => actionCtxRef.current.writer?.comment(),
    zoomStep: (d) => actionCtxRef.current.writer?.zoomStep(d),
    togglePageView: () => actionCtxRef.current.writer?.togglePageView(),
  });
  useEffect(() => {
    if (!editor) return;
    onWriterCommands?.(handUp.current);
    return () => onWriterCommands?.(null);
  }, [editor, onWriterCommands]);
  useEffect(() => {
    if (!editor) return;
    const read = () => {
      const count =
        layout.mode === "pages"
          ? (paginationKey.getState(editor.state)?.pageCount ?? 1)
          : 1;
      setPages(count);
      onPageCountChange?.(count);
    };
    // Layout props change the CSS variables the pagination plugin reads (and
    // the margins it caches); measure again once they are painted.
    const frame = requestAnimationFrame(() => {
      paginate(editor.view, true);
      read();
    });
    editor.on("transaction", read);
    return () => {
      editor.off("transaction", read);
      cancelAnimationFrame(frame);
    };
  }, [
    editor,
    layout.mode,
    layout.paper,
    layout.margin,
    documentSettings,
    layout.zoom,
    fitScale,
    onPageCountChange,
  ]);
  useEffect(() => {
    // A pane narrower than the page scales the paper down (CSS zoom) instead
    // of scrolling sideways.
    const element = viewport.current;
    if (!element || layout.mode !== "pages") {
      setFitScale(1);
      return;
    }
    const fit = () => {
      const style = getComputedStyle(element);
      const available =
        element.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      const natural = (geometry.width * layout.zoom) / 100;
      const next = Math.min(1, Math.max(0.25, available / natural));
      setFitScale((previous) =>
        Math.abs(previous - next) < 0.001 ? previous : next,
      );
    };
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();
    return () => observer.disconnect();
  }, [editor, layout.mode, layout.zoom, geometry.width]);
  // The pinned ruler (the strip in page view) covers the top of the scroller, so ProseMirror must keep
  // the caret below it: scrollMargin/scrollThreshold top = the ruler's drawn
  // height (measured, since CSS zoom scales it). Off: ProseMirror's defaults.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const ruler = rulerShown && !focusMode ? rulerRef.current : null;
    const apply = () => {
      if (editor.isDestroyed) return;
      // WebKit reports the zoomed ruler's height in its own zoomed space (drawn / zoom).
      const height = ruler
        ? ruler.getBoundingClientRect().height *
          (reportsUnzoomedRects() ? totalZoom(ruler) : 1)
        : 0;
      editor.view.setProps({
        scrollMargin: height ? { top: height + 5, right: 5, bottom: 5, left: 5 } : 5,
        scrollThreshold: height ? { top: height + 5, right: 0, bottom: 0, left: 0 } : 0,
      });
    };
    apply();
    if (!ruler) return;
    const observer = new ResizeObserver(apply);
    observer.observe(ruler);
    return () => observer.disconnect();
  }, [editor, rulerShown, focusMode, layout.mode, layout.zoom, fitScale]);
  useEffect(() => {
    // Pages stack vertically and an ancestor scrolls. Listen on the document
    // and use only scrollers that hold this Writer's pages (in split view the
    // other pane's scroll must not move this pane's page number).
    if (layout.mode !== "pages") return;
    const onScroll = (event: Event) => {
      const element = viewport.current;
      const scroller = event.target;
      if (
        !element ||
        !(scroller instanceof Element) ||
        !scroller.contains(element)
      )
        return;
      const padding = parseFloat(getComputedStyle(element).paddingTop) || 0;
      // The viewport itself is not zoomed, so its box is in screen px.
      const offset =
        scroller === element
          ? element.scrollTop - padding
          : scroller.getBoundingClientRect().top -
            (element.getBoundingClientRect().top + padding);
      const pitch =
        (geometry.height + geometry.gap) * (layout.zoom / 100) * fitScale;
      setCurrentPage(Math.max(1, Math.floor((offset + pitch / 3) / pitch) + 1));
    };
    document.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    return () =>
      document.removeEventListener("scroll", onScroll, { capture: true });
  }, [layout.mode, layout.zoom, fitScale, geometry.height, geometry.gap]);
  useEffect(() => {
    pageStatusRef.current?.({
      current: Math.min(currentPage, sheets),
      total: sheets,
    });
  }, [currentPage, sheets, Boolean(onPageStatus)]);
  useEffect(() => {
    if (!panel) return;
    const dismiss = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest?.("[data-toolbar-panel]")) setPanel(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [panel]);
  const fitToolbar = () => {
    const bar = barRef.current;
    if (!bar) return;
    const widths = groupWidths.current;
    for (const id of Object.keys(groupEls.current) as ToolbarGroup[]) {
      const el = groupEls.current[id];
      if (el) widths[id] = el.offsetWidth;
    }
    const style = getComputedStyle(bar);
    const available =
      bar.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight);
    // Groups are separated by the bar's gap, which is not part of their widths.
    const gap = parseFloat(style.columnGap) || 0;
    const sum = (ids: ToolbarGroup[]) =>
      ids.reduce((total, id) => total + (widths[id] ?? 0), 0);
    let count = OVERFLOW_ORDER.length;
    for (let k = 0; k <= OVERFLOW_ORDER.length; k++) {
      const visible = OVERFLOW_ORDER.slice(k);
      const children = ALWAYS_VISIBLE.length + visible.length + (k ? 1 : 0);
      const total =
        sum(ALWAYS_VISIBLE) +
        sum(visible) +
        (k ? (widths.more ?? 40) : 0) +
        gap * Math.max(0, children - 1);
      if (total <= available) {
        count = k;
        break;
      }
    }
    setOverflowCount(count);
  };
  const linkActive = editor?.isActive("link") ?? false;
  const tableActive = editor?.isActive("table") ?? false;
  useLayoutEffect(() => {
    fitToolbar();
    // Group widths only change when these inputs do; measuring on every
    // keystroke forces a full layout and slows typing.
  }, [
    editor,
    linkActive,
    tableActive,
    documentSettings?.font,
    documentSettings?.screenFont,
    layout.mode,
    overflowCount,
    showToolbar,
    savedToolbarOrder,
    hiddenToolbarGroups,
    toolbarTarget,
  ]);
  useEffect(() => {
    if (!barEl) return;
    const observer = new ResizeObserver(() => fitToolbar());
    observer.observe(barEl);
    return () => observer.disconnect();
  }, [editor, barEl, savedToolbarOrder, hiddenToolbarGroups]);
  // A find asked for from the Projects page (src/editor/find.ts requestFind): take it now or when it arrives.
  useEffect(() => {
    if (!editor) return;
    const take = () => { const query = takePendingFind(item.id); if (query !== null) openFind(editor, query); };
    take();
    window.addEventListener(OPEN_FIND_EVENT, take);
    return () => window.removeEventListener(OPEN_FIND_EVENT, take);
  }, [editor, item.id]);
  if (!editor) return null;
  // What actions can reach in this writer: the app's context plus this editor and its chrome.
  const actionCtx: AppContext = {
    ...appContext,
    editor,
    writer: {
      focusMode: () => callbacksRef.current.onToggleFocusMode?.(),
      focusToolbar: () => focusToolbarRef.current(),
      keepAsFragment: () => {
        const range = paragraphRange(editor.state);
        if (!range) return;
        if (editor.state.selection.empty) editor.commands.setTextSelection(range);
        callbacksRef.current.onExtract(editor);
      },
      // The same guards as the toolbar's Keep as fragment and Comment on selection buttons.
      canKeepAsFragment: () => itemRef.current.kind === "section" && paragraphRange(editor.state) !== null,
      canComment: () => paragraphRange(editor.state) !== null,
      comment: () => {
        const range = paragraphRange(editor.state);
        if (!range) return;
        if (editor.state.selection.empty) editor.commands.setTextSelection(range);
        onComment?.();
      },
      link: () =>
        onLink(editor.getAttributes("link").href ?? "", (url) =>
          editor.chain().focus().setLink({ href: url }).run(),
        ),
      zoomStep: (direction) => {
        const steps = [50, 75, 100, 125, 150];
        const next = direction > 0
          ? steps.find((n) => n > layout.zoom)
          : [...steps].reverse().find((n) => n < layout.zoom);
        if (next) setLayout({ zoom: next });
      },
      togglePageView: () => setLayout({ mode: layout.mode === "pages" ? "continuous" : "pages" }),
    },
  };
  actionCtxRef.current = actionCtx;
  const hidden = OVERFLOW_ORDER.slice(0, overflowCount);
  const closePanel = (name: ToolbarPanel) => {
    const isHidden =
      name === "table"
        ? hidden.includes("insert")
        : hidden.includes(name as ToolbarGroup);
    setPanel(name !== "more" && isHidden ? "more" : null);
    panelTriggers.current[name]?.focus();
  };
  const paragraphAttrs = editor.getAttributes(
    editor.isActive("heading") ? "heading" : "paragraph",
  );
  const setParagraphFormat = (name: string, value: string) =>
    editor
      .chain()
      .updateAttributes("paragraph", { [name]: value })
      .updateAttributes("heading", { [name]: value })
      .run();
  // Page variables are set on the viewport as well as the paper, so the ruler
  // (a sibling of the paper) resolves --page-width to the same box.
  const pageVars = {
    "--paper-zoom": layout.zoom / 100,
    "--document-font": defaultFont,
    "--document-size": `${defaultSize}pt`,
    "--document-line": defaultLine,
    "--document-indent": editorLook.firstLineIndent ? "0.5in" : "0",
    "--page-width": `${geometry.width}px`,
    "--page-height": `${geometry.height}px`,
    "--page-margin": `${geometry.margin}px`,
    "--page-margin-top": `${geometry.margins.top}px`,
    "--page-margin-right": `${geometry.margins.right}px`,
    "--page-margin-bottom": `${geometry.margins.bottom}px`,
    "--page-margin-left": `${geometry.margins.left}px`,
    "--page-top-gap": `${shownTopGap}px`,
    "--content-width": `${geometry.contentWidth}px`,
    "--content-height": `${geometry.contentHeight}px`,
    "--page-gap": `${geometry.gap}px`,
    "--page-count": sheets,
    "--page-scale": fitScale,
    // MY56 surface settings: each is set only when it differs from today, so defaults add nothing.
    ...(caretColourValue ? { "--caret-colour": caretColourValue } : {}),
    // Selected text is black or white, whichever reads better on the chosen colour.
    ...(selectionColourValue
      ? {
          "--selection-colour": selectionColourValue,
          "--selection-text":
            contrastRatio(selectionColourValue, "#000000") >= contrastRatio(selectionColourValue, "#ffffff") ? "#000000" : "#ffffff",
        }
      : {}),
    // Continuous view: the column is this many characters of the document font; the paper and ruler follow it.
    ...(layout.lineLength && layout.lineLength >= 50 && layout.lineLength <= 110
      ? {
          "--line-paper-width": `calc(${Math.round(layout.lineLength)}ch + var(--page-margin-left) + var(--page-margin-right))`,
          "--line-font": defaultFont,
          "--line-size": `${defaultSize}pt`,
        }
      : {}),
    ...(documentSettings?.paragraphLook === "indent" ? { "--document-indent": "0.5in" } : {}),
    ...(documentSettings?.paragraphLook === "space"
      ? { "--document-indent": "0", "--paragraph-margin": "0 0 1em" }
      : {}),
  } as CSSProperties;
  const pageStyle = {
    ...pageVars,
    zoom: (layout.zoom / 100) * (layout.mode === "pages" ? fitScale : 1),
  } as CSSProperties;
  // With a line length the ruler is that many characters of the document font plus the margins. A
  // character is narrower than 1em, so ticks out to that bound cover it (.ruler-ticks clips the rest).
  const rulerTicksWidth =
    layout.lineLength && layout.lineLength >= 50 && layout.lineLength <= 110
      ? Math.max(
          geometry.width,
          Math.round(layout.lineLength) * defaultSize * (96 / 72) + geometry.margins.left + geometry.margins.right,
        )
      : geometry.width;
  const paragraphValue = editor.isActive("heading", { level: 1 })
    ? "1"
    : editor.isActive("heading", { level: 2 })
      ? "2"
      : "0";
  const rawFontValue: string =
    editor.getAttributes("textFormat").fontFamily ?? defaultFont;
  const fontCandidates = [
    ...FONT_FACES,
    ...documentFontOptions.map((option) => option.value),
  ];
  const fontValue =
    fontCandidates.find((candidate) => sameFont(candidate, rawFontValue)) ??
    rawFontValue;
  const size =
    parseFloat(editor.getAttributes("textFormat").fontSize ?? "") ||
    defaultSize;
  const setSize = (n: number) =>
    editor
      .chain()
      .setMark("textFormat", { fontSize: `${Math.min(96, Math.max(8, n))}pt` })
      .run();
  const line = Number(paragraphAttrs.lineHeight ?? defaultLine);
  // Inside the More menu every control is a menu row: it takes part in the
  // sliding highlight and shows its shortcut. Elsewhere only the label span
  // (hidden unless the bar is wide enough) is added.
  const popoverItem = (inMore: boolean) =>
    inMore ? { "data-popover-item": "" } : {};
  const toolbarLabel = (label: string, inMore: boolean) => (
    <>
      <span className="toolbar-label" aria-hidden="true">
        {visibleLabel(label)}
      </span>
      {inMore && hintForLabel(label) && (
        <span className="popover-shortcut row-trail" aria-hidden="true">
          {hintForLabel(label)}
        </span>
      )}
    </>
  );
  const iconButton = (
    t: {
      label: string;
      icon: LucideIcon;
      active: boolean;
      run: () => void;
    },
    inMore: boolean,
  ) => (
    <button
      key={t.label}
      type="button"
      className={inMore ? "toolbar-icon" : "toolbar-icon slot-toolbar"}
      {...popoverItem(inMore)}
      title={t.label}
      aria-label={t.label}
      aria-pressed={t.active}
      onClick={(e) => {
        t.run();
        if (inMore) setPanel(null);
        // Tiptap's focus() defers view.focus() one frame; for a pointer click
        // focus now so a key typed right after does not land on this button.
        // Keyboard activation (detail 0) keeps its old behaviour.
        if (e.detail > 0) editor.view.focus();
      }}
    >
      <t.icon size={16} aria-hidden="true" />
      {toolbarLabel(t.label, inMore)}
    </button>
  );
  const groupBody = (id: ToolbarGroup, inMore = false): ReactNode => {
    const mp = popoverItem(inMore);
    const lab = (label: string) => toolbarLabel(label, inMore);
    // On the bar an icon button is a 28 x 32 slot; in More it is a labelled row.
    const ic = inMore ? "toolbar-icon" : "toolbar-icon slot-toolbar";
    const def = getToolbarGroup(id);
    if (def) {
      const t: ToolbarContext = {
        editor,
        ctx: actionCtx,
        inMore,
        icon: (button) => iconButton(button, inMore),
        panel: (panelId, label, Icon, body, align) => (
          <PanelButton
            inMore={inMore}
            label={label}
            dialogLabel={label}
            icon={Icon}
            {...(align ? { align } : {})}
            open={panel === panelId}
            onToggle={() => setPanel(panel === panelId ? null : panelId)}
            onEscape={() => closePanel(panelId)}
            buttonRef={(el) => {
              panelTriggers.current[panelId] = el;
            }}
          >
            {body}
          </PanelButton>
        ),
        mp,
        ic,
        lab,
        setPanel,
        item,
        layout,
        setLayout,
        documentSettings,
        onDocumentSettingsChange,
        paragraphValue,
        paragraphAttrs,
        setParagraphFormat,
        fontValue,
        documentFontOptions,
        size,
        setSize,
        line,
        tableActive,
        fileInputRef,
        imageButtonRef,
        altInputRef,
        pendingFile,
        altText,
        setAltText,
        isInsertingImage,
        handleFileChange,
        handleCancelImage,
        handleCommitImage,
        focusMode,
        onToggleFocusMode,
        proseCheck,
        onToggleProseCheck,
        proseIssues,
        dismissedIssues,
        setDismissedIssues,
        prosePending,
        proseUnavailable,
        prosePage,
        setProsePage,
        rulerShown,
        sideRulerShown,
        toggleRuler,
      };
      return def.render(t);
    }
    switch (id) {
      case "more":
        return (
          <PanelButton
            inMore={inMore}
            label="More formatting"
            dialogLabel="More formatting"
            icon={Ellipsis}
            align="end"
            isMore
            open={
              panel === "more" ||
              (panel !== null &&
                (hidden.includes(panel as ToolbarGroup) ||
                  (panel === "table" && hidden.includes("insert"))))
            }
            onToggle={() => setPanel(panel === "more" ? null : "more")}
            onEscape={() => closePanel("more")}
            buttonRef={(el) => {
              panelTriggers.current.more = el;
            }}
          >
            <div
              onClickCapture={(event) => {
                if (!(event.target instanceof Element)) return;
                const target = event.target;
                const morePopover = target.closest(".toolbar-popover.is-more");
                const panelAnchor = target.closest("[data-toolbar-panel]");
                if (panelAnchor && morePopover && panelAnchor !== morePopover.parentElement) return;
                // React flushes a capture-phase update before the bubble phase, and with Reduce Motion the
                // popover then unmounts at once, so the item's own onClick would never run: close after the click.
                if (target.closest("[data-popover-item]")) window.setTimeout(() => setPanel((p) => (p === "more" ? null : p)), 0);
              }}
            >
              {TOOLBAR_ORDER.filter((id) => hidden.includes(id)).map((group) =>
                renderGroup(group, true),
              )}
            </div>
          </PanelButton>
        );
    }
  };
  const renderGroup = (id: ToolbarGroup, inMore = false) => (
    <span
      key={id}
      className={
        "toolbar-group cluster gap-0" +
        (id === "right" ? " is-end flush-end" : "") +
        (inMore ? " in-more" : "")
      }
      ref={
        inMore
          ? undefined
          : (el) => {
              groupEls.current[id] = el;
            }
      }
    >
      {!inMore && id !== "history" && id !== "right" && (
        <span className="bar-divider" aria-hidden="true" />
      )}
      {groupBody(id, inMore)}
    </span>
  );
  const bar = showToolbar ? (
    <div
      className="format-bar bar bar-main gap-0"
      role="toolbar"
      aria-label="Formatting"
      ref={setBar}
      data-focus-hidden={hidesBar ? "" : undefined}
      data-toolbar-revealed={hidesBar && revealed ? "" : undefined}
      data-reveal={hidesBar && revealed && revealByKey ? "key" : undefined}
      onFocus={() => {
        if (hidesBar) reveal(true);
      }}
      onBlur={(event) => {
        if (
          hidesBar &&
          !event.currentTarget.contains(event.relatedTarget as Node | null)
        )
          scheduleHide();
      }}
      onKeyDown={(event) => {
        if (!hidesBar || event.key !== "Escape" || panel) return;
        event.preventDefault();
        hideNow();
        editor?.chain().focus().run();
      }}
    >
      {TOOLBAR_ORDER.filter((id) =>
        id === "more" ? hidden.length > 0 : !hidden.includes(id),
      ).map((id) => renderGroup(id))}
    </div>
  ) : null;
  return (
    <div
      className="writer"
      ref={writerRootRef}
      data-focus-toolbar={hidesBar ? "" : undefined}
    >
      {toolbarTarget === undefined
        ? bar
        : toolbarTarget && bar && createPortal(bar, toolbarTarget)}
      <FindBar editor={editor} />
      <div className="writer-scroll">
        {header && <div className="writer-slot">{header}</div>}
        {layout.mode === "pages" && hasOverlongFootnote && (
          <div className="footnote-overflow" role="status">
            <span>A footnote is too long to fit on its page.</span>
            <button
              type="button"
              onClick={() => setLayout({ mode: "continuous" })}
            >
              Switch to continuous view
            </button>
          </div>
        )}
        <div
          onClick={(event) => {
            const target = (event.target as HTMLElement).closest<HTMLElement>(
              "[data-footnote-id]",
            );
            if (target?.dataset.footnoteId)
              onFootnote?.(target.dataset.footnoteId);
          }}
          onMouseDown={(event) => {
            // The pinned ruler strip is chrome, not paper: its grey ends are not a blank-page click.
            // preventDefault keeps the browser from selecting the tick numbers (the markers still work).
            if ((event.target as HTMLElement).closest(".ruler-strip")) {
              if (!(event.target as HTMLElement).closest("[role='slider']")) event.preventDefault();
              return;
            }
            if (editor) blankPageClick(editor.view, event.nativeEvent);
          }}
          ref={viewport}
          className={`editor-viewport ${layout.mode === "pages" ? "is-paged" : "is-continuous"}${currentLineOn ? " show-current-line" : ""}${caretBlinks ? "" : " caret-steady"}${selectionColourValue ? " has-selection-colour" : ""}${documentSettings?.hyphenate ? " hyphenate-on" : ""}`}
          style={pageVars}
        >
          {peekNote && (
            <NotePeekHost
              peekNote={peekNote}
              caretMarker={() => {
                if (!editor) return null;
                const markers: { id: string; pos: number }[] = [];
                editor.state.doc.descendants((node, pos) => {
                  if (node.type.name === "footnoteReference") markers.push({ id: node.attrs.id, pos });
                });
                return markerNextToCaret(markers, editor.state.selection.from);
              }}
            />
          )}
          {rulerShown && !focusMode && (
            <div className="ruler-strip">
            <div
              ref={rulerRef}
              className="document-ruler"
              role="group"
              aria-label="Page margin ruler"
              style={{ zoom: pageStyle.zoom }}
            >
              <div className="ruler-band ruler-band--left" style={{ width: shownMargins.left }} aria-hidden="true" />
              <div className="ruler-band ruler-band--right" style={{ width: shownMargins.right }} aria-hidden="true" />
              <div className="ruler-ticks" aria-hidden="true">
                {Array.from({ length: Math.floor(rulerTicksWidth / 12) + 1 }, (_, i) => (
                  <span
                    key={i}
                    className={`ruler-tick${i % 8 === 0 ? " is-inch" : ""}`}
                    style={{ left: i * 12 }}
                  >
                    {i % 8 === 0 ? i / 8 : null}
                  </span>
                ))}
              </div>
              <div
                className="ruler-margin-marker ruler-margin-marker--left"
                role="slider"
                aria-label="Adjust left page margin"
                aria-valuemin={48}
                aria-valuemax={192}
                aria-valuenow={Math.round(shownMargins.left)}
                aria-valuetext={`${(shownMargins.left / 96).toFixed(2)} inches`}
                tabIndex={0}
                style={{ left: shownMargins.left - RULER_MARKER_HALF }}
                onPointerDown={(event) => startRulerDrag("margin", "left", event)}
                onPointerMove={updateRulerDrag}
                onPointerUp={finishRulerDrag}
                onPointerCancel={cancelRulerDrag}
                onKeyDown={(event) => adjustMarginWithKey(event, "left")}
              />
              <div
                className="ruler-margin-marker ruler-margin-marker--right"
                role="slider"
                aria-label="Adjust right page margin"
                aria-valuemin={48}
                aria-valuemax={192}
                aria-valuenow={Math.round(shownMargins.right)}
                aria-valuetext={`${(shownMargins.right / 96).toFixed(2)} inches`}
                tabIndex={0}
                style={{ right: shownMargins.right - RULER_MARKER_HALF }}
                onPointerDown={(event) => startRulerDrag("margin", "right", event)}
                onPointerMove={updateRulerDrag}
                onPointerUp={finishRulerDrag}
                onPointerCancel={cancelRulerDrag}
                onKeyDown={(event) => adjustMarginWithKey(event, "right")}
              />
            </div>
            </div>
          )}
          <div className="editor-paper" style={pageStyle} ref={footnotePaper}>
            {rulerShown && !focusMode && layout.mode === "continuous" && (
              <div
                className="continuous-top-gap-handle"
                role="slider"
                aria-label="Adjust continuous view top gap"
                aria-valuemin={0}
                aria-valuemax={200}
                aria-valuenow={Math.round(shownTopGap)}
                aria-valuetext={`${Math.round(shownTopGap)} pixels`}
                tabIndex={0}
                onPointerDown={(event) => startRulerDrag("topGap", undefined, event)}
                onPointerMove={updateRulerDrag}
                onPointerUp={finishRulerDrag}
                onPointerCancel={cancelRulerDrag}
                onKeyDown={adjustTopGapWithKey}
              >
                <span className="sr-only">Top of document spacing</span>
              </div>
            )}
            {/* One sheet per page, laid out inside the zoomed paper so it
                scales with zoom in every engine (WebKit does not zoom a
                gradient's px stops, which drew the gaps in the wrong place). */}
            {layout.mode === "pages" &&
              Array.from({ length: sheets }, (_, page) => (
                <div
                  key={page}
                  className="page-sheet"
                  aria-hidden="true"
                  style={{ top: page * (geometry.height + geometry.gap) }}
                />
              ))}
            {layout.mode === "pages" && (
              <PageLabels
                pages={sheets}
                geometry={geometry}
                settings={exportSettings(documentSettings)}
                templateId={templateId}
                layout={layoutTraits}
              />
            )}
            {layout.mode === "pages" &&
              sideRulerShown &&
              !focusMode &&
              Array.from({ length: sheets }, (_, page) => (
                <SideRuler
                  key={page}
                  pageIndex={page}
                  geometry={geometry}
                  onDragStart={(event, edge) =>
                    startRulerDrag("margin", edge, event, "y")}
                  onDragMove={updateRulerDrag}
                  onDragEnd={finishRulerDrag}
                  onDragCancel={cancelRulerDrag}
                  onKeyDown={adjustMarginWithSideKey}
                />
              ))}
            <EditorContent editor={editor} />
            {notes.length > 0 && layout.mode === "continuous" && (
              <FootnoteBlock
                className="footnote-area"
                label={noteAreaLabel(documentSettings?.notes ?? "foot")}
                notes={numberedNotes}
                editingId={editingNote}
                onEdit={setEditingNote}
                onEditEnd={() => setEditingNote(null)}
                onTextChange={onFootnoteTextChange}
                onSourceDetails={onFootnote}
                onDeleteEmpty={deleteEmptyNote}
              />
            )}
            {notes.length > 0 && layout.mode === "pages" && (
              <div
                className="footnote-measure"
                aria-hidden="true"
                ref={footnoteMeasure}
              >
                <FootnoteRows
                  notes={notes}
                  measuring
                  editingId={editingNote}
                  onEdit={setEditingNote}
                  onEditEnd={() => setEditingNote(null)}
                />
              </div>
            )}
            {layout.mode === "pages" && endNotes && (
              <FootnoteBlock
                className="page-endnotes"
                label="Endnotes"
                style={{
                  left: geometry.margin,
                  top: endNotes.top,
                  width: geometry.contentWidth,
                }}
                notes={numberedNotes}
                editingId={editingNote}
                onEdit={setEditingNote}
                onEditEnd={() => setEditingNote(null)}
                onTextChange={onFootnoteTextChange}
                onSourceDetails={onFootnote}
                onDeleteEmpty={deleteEmptyNote}
              />
            )}
            {layout.mode === "pages" &&
              documentSettings?.notes !== "end" &&
              footnotePlan?.pages.map((group) => {
                const groupNotes = group.ids.flatMap((id) =>
                  numberedNotes.filter((note) => note.id === id),
                );
                if (!groupNotes.length) return null;
                return (
                  <FootnoteBlock
                    key={group.page}
                    className="page-footnotes"
                    label={`${noteAreaLabel(documentSettings?.notes ?? "foot")}, page ${group.page + 1}`}
                    style={{
                      left: geometry.margin,
                      top:
                        group.page * (geometry.height + geometry.gap) +
                        geometry.margin +
                        geometry.contentHeight -
                        (footnotePlan.reserves[group.page] ?? 0) +
                        8,
                      width: geometry.contentWidth,
                    }}
                    notes={groupNotes}
                    editingId={editingNote}
                    onEdit={setEditingNote}
                    onEditEnd={() => setEditingNote(null)}
                    onTextChange={onFootnoteTextChange}
                    onSourceDetails={onFootnote}
                    onDeleteEmpty={deleteEmptyNote}
                  />
                );
              })}
          </div>
        </div>
        {footer && <div className="writer-slot">{footer}</div>}
      </div>
      {editor && (
        <TableContextMenu
          editor={editor}
          at={tableMenuAt}
          onClose={() => setTableMenuAt(null)}
        />
      )}
    </div>
  );
}
