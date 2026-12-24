import {
  type Editor,
  type JSONContent,
} from "@tiptap/react";
import { NotePeekHost, type PeekNote } from "../research/NotePeek.tsx";
import { markerNextToCaret } from "../research/notePeek.ts";
import type { CitationPart } from "../research/citations";
import { type Transaction } from "@tiptap/pm/state";
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  defaultPageLayout,
  paperGeometry,
  type PageLayout,
} from "./formatting";
import "./editor.css";
import "./toolbar-motion.css";
import { useDock } from "../components/dock";
import { FindBar } from "./FindBar";
import { exportMarginsFromScreen } from "../page/margins";
import { paragraphRange } from "./paragraphTarget";
import { EditorContextMenu } from "./EditorContextMenu";
import { createCommentAnchor } from "./commentAnchors";
import { showDraft } from "../comments/CommentLayer";
import { beginDraft, getCommentView, setCommentView } from "../comments/commentViewStore";
// Here, where the old Writer imported writingAids: SectionBody brings it (and its focus-options stylesheet) in at the same place in the CSS order.
import { SectionBody } from "./SectionBody";
import { SectionSlots, type ScrollerApi, type ScrollProps as SlotScrollProps, type SlotBase } from "./SectionSlots";
import { SectionEdgeContext, type SectionEdge } from "./useSectionEditor";
import type { BodyMap } from "./bodyRegistry";
export type { ScrollerApi, SectionBinding, SectionWrite } from "./SectionSlots";
/** SC-12: plain arrow keys may carry the caret into the neighbouring section. */
export type ScrollProps = SlotScrollProps & { onEdge?: (id: string, direction: SectionEdge) => void };
import type { ProseIssue } from "./proseCheck";
import type { ToolbarPanel } from "../toolbar/registry";
import { useAppContext, type AppContext, type WriterCommands } from "../actions/context";
import { MENU_REFRESH } from "../actions/menuModel";
import { type ShortcutOverrides } from "../shortcuts/store";
import { type FootnoteNote } from "./FootnoteArea";
import type { LayoutTraits } from "../layoutTraits";
import { blankPageClick } from "./blankClick";
import { editorSettings } from "../research/documentSettingsDefaults";
import {
  type DocumentSettings,
} from "../research/types";
import { type Entry } from "../model";
import { useDocumentFontOptions } from "../fonts/registry";
import { documentFontStack } from "./documentFont";
import { useSetting } from "../settings/store";
import { caretBlink, caretColour, currentLineSetting, selectionColour } from "../settings/defs/surface";
import { rulerDragHandlers, type RulerDrag } from "./rulerDrag";
import { layoutKeyOf, pageVars as buildPageVars } from "./pageVars";
import { WriterOverlays } from "./WriterOverlays";
import { RulerStrip } from "./RulerStrip";
import { useFocusBarReveal } from "./useFocusBarReveal";
import { usePaneScale } from "./usePaneScale";
import { useViewedSection } from "./useViewedSection";
import { FormatBar } from "./FormatBar";
import { headingStyleOf } from "../page/headingLook";
import { useRulerPrefs } from "./useRulerPrefs";
import { toolbarHidden, toolbarOrder as toolbarOrderSetting } from "../settings/defs/toolbar";
import { focusHideToolbar } from "../settings/defs/focus";

const NO_SHORTCUT_OVERRIDES: ShortcutOverrides = {};

/** The props of one pane's writer (the shell); unchanged from the old `Writer`. */
export type WriterProps = {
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
  /** SC-6: scroll through sections, one body per section; absent, one body exactly as W0-S. */
  scroll?: ScrollProps;
  pausedHistory?: ScrollProps["history"];
};

/** One pane's writer: the formatting bar, Find, rulers, layout and scale, around one `SectionBody`. */
export function WriterShell({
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
  scroll,
  pausedHistory,
}: WriterProps) {
  const appContext = useAppContext();
  const [savedToolbarOrder] = useSetting(toolbarOrderSetting);
  const [hiddenToolbarGroups] = useSetting(toolbarHidden);
  const [focusHidesToolbar] = useSetting(focusHideToolbar);
  const [caretColourValue] = useSetting(caretColour);
  const [caretBlinks] = useSetting(caretBlink);
  const [selectionColourValue] = useSetting(selectionColour);
  const [currentLineOn] = useSetting(currentLineSetting);
  const actionCtxRef = useRef<AppContext>(appContext);
  // SC-6: in the mode the shell's editor is the active body's, set at once on focus or press in a slot (thing 8).
  const [bodies, setBodies] = useState<BodyMap>({});
  const [, setActiveId] = useState(scroll?.caretId);
  const activeRef = useRef(scroll?.caretId);
  const seenCaret = useRef(scroll?.caretId);
  if (scroll && scroll.caretId !== seenCaret.current) {
    seenCaret.current = activeRef.current = scroll.caretId;
    setActiveId(scroll.caretId);
  }
  const isActive = useCallback((id: string) => activeRef.current === id, []);
  const pointerSlot = useRef<string | undefined>(undefined);
  const scrollRef = useRef(scroll);
  scrollRef.current = scroll;
  const onSlot = useCallback((id: string, binding: { isLive(): boolean; onFocus(): void } | null) => {
    pointerSlot.current = id;
    if (activeRef.current !== id) {
      activeRef.current = id;
      setActiveId(id);
    }
    if (!binding?.isLive()) return;
    binding.onFocus();
    if (scrollRef.current && scrollRef.current.caretId !== id) scrollRef.current.onCaret(id);
  }, []);
  const activeBody = scroll && activeRef.current ? bodies[activeRef.current] : undefined;
  const shownItem = (scroll && scroll.entries.find((e) => e.id === activeRef.current)) || item;
  const documentFontOptions = useDocumentFontOptions();
  const itemRef = useRef(item);
  itemRef.current = shownItem;
  const callbacksRef = useRef({
    onToggleFocusMode,
    onToggleProseCheck,
    onExtract,
  });
  callbacksRef.current = { onToggleFocusMode, onToggleProseCheck, onExtract };
  const [proseIssues, setProseIssues] = useState<ProseIssue[]>([]);
  const [prosePending, setProsePending] = useState(false);
  const [proseUnavailable, setProseUnavailable] = useState(false);
  const [dismissedIssues, setDismissedIssues] = useState<Set<string>>(
    () => new Set(),
  );
  const [prosePage, setProsePage] = useState(0);
  const pageStatusRef = useRef(onPageStatus);
  pageStatusRef.current = scroll ? undefined : onPageStatus;
  const editorLook = editorSettings(documentSettings);
  const defaultFont = documentFontStack(editorLook.font);
  const defaultSize = editorLook.fontSize;
  const defaultLine = editorLook.lineSpacing;
  const [localLayout, setLocalLayout] = useState<PageLayout>({
    ...defaultPageLayout,
    margin: editorLook.marginInches * 96,
  });
  const { rulerShown, sideRulerShown, toggleRuler } = useRulerPrefs();
  const [rulerPreview, setRulerPreview] = useState<RulerDrag | null>(null);
  const layout = controlledLayout ?? localLayout;
  const setLayout = (patch: Partial<PageLayout>) => {
    const next = { ...layout, ...patch };
    setLocalLayout(next);
    onLayoutChange?.(next, patch.margins ? exportMarginsFromScreen(patch.margins) : undefined);
  };
  const [currentPage, setCurrentPage] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [panel, setPanel] = useState<ToolbarPanel | null>(null);
  const [tableMenuAt, setTableMenuAt] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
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
  const { hidesBar, revealed, revealByKey, reveal, scheduleHide, hideNow, focusToolbarRef } = useFocusBarReveal({
    focusMode,
    focusHidesToolbar,
    showToolbar,
    panel,
    barRef,
  });
  const geometry = paperGeometry(layout);
  const {
    shownMargins, shownTopGap, startRulerDrag, updateRulerDrag, finishRulerDrag,
    cancelRulerDrag, adjustMarginWithKey, adjustMarginWithSideKey, adjustTopGapWithKey,
  } = rulerDragHandlers({
    layout, geometry, fitScale, rulerPreview, setRulerPreview, rulerDragRef, rulerRef,
    paper: () => (scroll ? slotPaper(viewport.current, pointerSlot.current) : paperRef.current), setLayout,
  });
  // Handed up by the body (SectionBody) in its layout effects, before the browser paints.
  const [soleEditor, setEditor] = useState<Editor | null>(null);
  const [soleSheets, setSheets] = useState(1);
  const [soleOverlong, setOverlong] = useState(false);
  const editor = scroll ? (activeBody?.editor ?? null) : soleEditor;
  const sheets = scroll ? (activeBody?.sheets ?? 1) : soleSheets;
  const overlong = scroll ? Object.values(bodies).some((b) => b.overlong) : soleOverlong;
  // Thing 6: the ruler's scroll margin goes to every live body's view.
  const liveEditors = useMemo(
    () => (scroll ? Object.values(bodies).flatMap((b) => (b.editor ? [b.editor] : [])) : undefined),
    [scroll ? bodies : undefined],
  );
  // Today's per-transaction re-render: the body's editor bumps it on every selection change and transaction.
  const [, setTick] = useState(0);
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;
  const paperRef = useRef<HTMLDivElement>(null);
  const writerRootRef = useRef<HTMLDivElement>(null);
  // Stable hand-up object: each call reads the latest commands through actionCtxRef.
  // FormatBar fills this in with the function that opens its alt-text popover for the selected picture.
  const editImageAltRef = useRef<(() => void) | null>(null);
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
    editImageAlt: () => actionCtxRef.current.writer?.editImageAlt(),
    isPageView: () => actionCtxRef.current.writer?.isPageView() ?? false,
    isFocusMode: () => actionCtxRef.current.writer?.isFocusMode() ?? false,
  });
  useEffect(() => {
    if (!editor) return;
    onWriterCommands?.(handUp.current);
    return () => onWriterCommands?.(null);
  }, [editor, onWriterCommands]);
  // MN-10: the Mac menu's check marks follow Page view and Focus mode, however they were changed.
  useEffect(() => {
    document.dispatchEvent(new Event(MENU_REFRESH));
  }, [layout.mode, focusMode]);
  useViewedSection({ scroller: scrollerRef, scroll, bodies, layout, geometry, fitScale });
  // The window's scroller, kept for the line hold, which scrolls through it.
  const scrollerApi = useRef<ScrollerApi | null>(null);
  const handUpScroller = scroll?.onScroller;
  const onScroller = useCallback((api: ScrollerApi | null) => {
    scrollerApi.current = api;
    handUpScroller?.(api);
  }, [handUpScroller]);
  const headings = headingStyleOf(templateId, layoutTraits?.headingLook);
  const pageVars = buildPageVars({ layout, geometry, defaultFont, defaultSize, headings, shownTopGap, sheets, fitScale, caretColourValue, selectionColourValue, documentSettings });
  const layoutKey = layoutKeyOf(layout, documentSettings, pageVars, [rulerShown && !focusMode, hidesBar && toolbarTarget === undefined]);
  usePaneScale({
    editor, viewport, rulerRef, layout, geometry, fitScale, setFitScale, setCurrentPage, rulerShown, focusMode, currentPage, sheets,
    pageStatusRef, hasPageStatus: Boolean(onPageStatus), liveEditors, layoutKey,
    scrollBy: scroll ? (dy) => scrollerApi.current?.scrollBy(dy) : undefined,
  });
  useEffect(() => {
    if (!panel) return;
    const dismiss = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest?.("[data-toolbar-panel]")) setPanel(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [panel]);
  // What actions can reach in this writer: the app's context plus this editor and its chrome.
  const actionCtx: AppContext | null = editor ? {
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
        const project = appContext.project;
        if (!range || !project) return;
        const { draft } = getCommentView();
        if (draft?.text.trim()) {
          setCommentView(true);
          showDraft();
          const title = draft.entryId !== itemRef.current.id && project.entries.find((e) => e.id === draft.entryId)?.title;
          return appContext.notify(`Finish or cancel the comment you started ${title ? `in ${title} ` : ""}first.`);
        }
        if (editor.state.selection.empty) editor.commands.setTextSelection(range);
        const { from, to } = editor.state.selection;
        const anchor = createCommentAnchor(editor.state.doc, from, to, itemRef.current.contentRevision ?? 0);
        if (!anchor) return appContext.notify("Select words to comment on.");
        setCommentView(true);
        beginDraft({ projectId: project.id, entryId: itemRef.current.id, quote: editor.state.doc.textBetween(from, to, "\n"), anchor });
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
      editImageAlt: () => editImageAltRef.current?.(),
      isPageView: () => layout.mode === "pages",
      isFocusMode: () => focusMode,
    },
  } : null;
  if (actionCtx) actionCtxRef.current = actionCtx;
  const pageStyle = {
    ...pageVars,
    zoom: (layout.zoom / 100) * (layout.mode === "pages" ? fitScale : 1),
  } as CSSProperties;
  // What every body shares (the one body off the mode, each section's body in it).
  const bodyBase: SlotBase = {
    layout, geometry, paperStyle: pageStyle, fitScale, documentSettings, templateId, layoutTraits, footnoteNumbers,
    inlineCitations, footnotes, onFootnote, onDocumentSettingsChange, focusMode, proseCheck, shortcuts, onSelectionChange, onPageCountChange,
    actionCtxRef, writerRootRef, setTableMenuAt, setTick,
    // SC-22: every body in the mode holds its repairs on load; off the mode the prop is absent, as before.
    holdMountRepair: scroll ? true : undefined,
    history: scroll?.history ?? pausedHistory, // Split panes borrow the same editors until scrolling resumes.
    prose: { dismissed: dismissedIssues, setIssues: setProseIssues, setPending: setProsePending, setUnavailable: setProseUnavailable, setPage: setProsePage },
    ruler: {
      shown: rulerShown, sideShown: sideRulerShown, shownTopGap, startRulerDrag, updateRulerDrag, finishRulerDrag,
      cancelRulerDrag, adjustMarginWithSideKey, adjustTopGapWithKey,
    },
  };
  return (
    <div
      className="writer"
      ref={writerRootRef}
      data-focus-toolbar={hidesBar && toolbarTarget === undefined ? "" : undefined}
    >
      {editor && actionCtx && (
        <FormatBar
          editor={editor}
          editorRef={editorRef}
          actionCtx={actionCtx}
          item={shownItem}
          layout={layout}
          fitScale={layout.mode === "pages" ? fitScale : 1}
          setLayout={setLayout}
          documentSettings={documentSettings}
          onDocumentSettingsChange={onDocumentSettingsChange}
          onInsertImage={onInsertImage}
          editImageAltRef={editImageAltRef}
          documentFontOptions={documentFontOptions}
          defaultFont={defaultFont}
          defaultSize={defaultSize}
          defaultLine={defaultLine}
          headingStyle={headings}
          focusMode={focusMode}
          onToggleFocusMode={onToggleFocusMode}
          proseCheck={proseCheck}
          onToggleProseCheck={onToggleProseCheck}
          proseIssues={proseIssues}
          dismissedIssues={dismissedIssues}
          setDismissedIssues={setDismissedIssues}
          prosePending={prosePending}
          proseUnavailable={proseUnavailable}
          prosePage={prosePage}
          setProsePage={setProsePage}
          rulerShown={rulerShown}
          sideRulerShown={sideRulerShown}
          toggleRuler={toggleRuler}
          panel={panel}
          setPanel={setPanel}
          savedToolbarOrder={savedToolbarOrder}
          hiddenToolbarGroups={hiddenToolbarGroups}
          showToolbar={showToolbar}
          toolbarTarget={toolbarTarget}
          barRef={barRef}
          barEl={barEl}
          setBar={setBar}
          hidesBar={hidesBar}
          revealed={revealed}
          revealByKey={revealByKey}
          reveal={reveal}
          scheduleHide={scheduleHide}
          hideNow={hideNow}
        />
      )}
      {editor && <FindBar editor={editor} />}
      {/* SC-8: in the mode the window keeps the reader's place itself (SC-2 case b), so the browser's anchoring is off. */}
      <div className="writer-scroll" ref={scrollerRef} style={scroll ? ({ ...pageVars, overflowAnchor: "none" } as CSSProperties) : pageVars}
        // SC-8b: in the mode a press on the blank below the last section (the scroller itself) is a blank-page click too.
        onMouseDown={scroll ? (event) => {
          const under = event.target === event.currentTarget ? bodyUnder(bodies, event.nativeEvent, event.currentTarget) : null;
          if (under) blankPageClick(under.view, event.nativeEvent);
        } : undefined}>
        {header && <div className="writer-slot">{header}</div>}
        {layout.mode === "pages" && overlong && (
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
            const under = scroll ? bodyUnder(bodies, event.nativeEvent, scrollerRef.current) : editor;
            if (under) blankPageClick(under.view, event.nativeEvent);
          }}
          ref={viewport}
          className={`editor-viewport page-slide ${layout.mode === "pages" ? "is-paged" : "is-continuous"}${currentLineOn ? " show-current-line" : ""}${caretBlinks ? "" : " caret-steady"}${selectionColourValue ? " has-selection-colour" : ""}${documentSettings?.hyphenate ? " hyphenate-on" : ""}`}
        >
          {peekNote && editor && (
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
            <RulerStrip
              rulerRef={rulerRef}
              zoom={pageStyle.zoom as number}
              shownMargins={shownMargins}
              layout={layout}
              geometry={geometry}
              defaultSize={defaultSize}
              startRulerDrag={startRulerDrag}
              updateRulerDrag={updateRulerDrag}
              finishRulerDrag={finishRulerDrag}
              cancelRulerDrag={cancelRulerDrag}
              adjustMarginWithKey={adjustMarginWithKey}
            />
          )}
          {scroll ? (
            <SectionEdgeContext.Provider value={scroll.onEdge}>
              <SectionSlots scroll={{ ...scroll, onScroller }} scroller={scrollerRef} setBodies={setBodies} isActive={isActive} onSlot={onSlot} base={bodyBase} />
            </SectionEdgeContext.Provider>
          ) : (
            <SectionBody
              {...bodyBase}
              item={item}
              editorLabel={editorLabel}
              paperRef={paperRef}
              onEdit={onEdit}
              onFootnoteTextChange={onFootnoteTextChange}
              onFootnoteDelete={onFootnoteDelete}
              onEditorReady={onEditorReady}
              onEditor={setEditor}
              onSheets={setSheets}
              onOverlongFootnote={setOverlong}
            />
          )}
        </div>
        {footer && <div className="writer-slot">{footer}</div>}
        <WriterOverlays where="scroll" scrollerRef={scrollerRef} viewportRef={viewport} scroll={scroll} bodies={bodies} soleEditor={soleEditor} entryId={item.id} layout={layout} layoutKey={layoutKey} />
      </div>
      <WriterOverlays where="edge" scrollerRef={scrollerRef} viewportRef={viewport} scroll={scroll} bodies={bodies} soleEditor={soleEditor} entryId={item.id} layout={layout} layoutKey={layoutKey} />
      {editor && actionCtx && (
        <EditorContextMenu
          editor={editor}
          actionCtx={actionCtx}
          at={tableMenuAt}
          rootRef={writerRootRef}
          onClose={() => setTableMenuAt(null)}
        />
      )}
    </div>
  );
}

/** The paper of the slot `id` (the one last pressed or focused): the top-gap drag measures it (thing 1). */
function slotPaper(viewport: HTMLElement | null, id: string | undefined): HTMLDivElement | null {
  return id ? viewport?.querySelector<HTMLDivElement>(`.section-slot[data-entry="${CSS.escape(id)}"] .editor-paper`) ?? null : null;
}
/**
 * The editor of the body under a pointer press, for a click on blank paper (thing 2). A press outside every slot (the
 * gap between two sections, the blank below the last) goes to the section above it (SC-8b).
 */
function bodyUnder(bodies: BodyMap, event: MouseEvent, scroller: HTMLElement | null): Editor | null {
  const target = event.target as Element | null;
  let id = target?.closest?.<HTMLElement>(".section-slot")?.dataset.entry;
  if (!id) {
    const slots = [...(scroller?.querySelectorAll<HTMLElement>(".section-scroll > .section-slot") ?? [])];
    id = (slots.filter((s) => s.getBoundingClientRect().top <= event.clientY).pop() ?? slots[0])?.dataset.entry;
  }
  return (id && bodies[id]?.editor) || null;
}
