import {
  EditorContent,
  type Editor,
  type JSONContent,
} from "@tiptap/react";
import type { CitationPart } from "../research/citations";
import { useFootnoteNumbers } from "./useFootnoteNumbers";
import { type Transaction } from "@tiptap/pm/state";
import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type Dispatch,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import type { PageLayout, paperGeometry } from "./formatting";
import { trackPlace } from "./arrival";
import { OPEN_FIND_EVENT, openFind, takePendingFind } from "./find";
import { paginate, paginationKey } from "./pagination";
import { focusModeKey, proseCheckKey } from "./writingAids";
import type { ProseIssue } from "./proseCheck";
import type { AppContext } from "../actions/context";
import type { ShortcutOverrides } from "../shortcuts/store";
import type { FootnoteNote } from "./FootnoteArea";
import { SideRuler } from "./SideRuler";
import { PageLabels } from "./PageLabels";
import { PageEdges, type PageEdge } from "./PageEdges";
import type { LayoutTraits } from "../layoutTraits";
import { exportSettings } from "../research/documentSettingsDefaults";
import type { DocumentSettings } from "../research/types";
import type { Annotation, Entry } from "../model";
import { commentHighlightsKey, highlightsBehind } from "../comments/commentHighlights";
import { useCommentView } from "../comments/commentViewStore";
import { useSetting } from "../settings/store";
import { focusMode as focusModeSetting } from "../settings/defs/writing";
import type { rulerDragHandlers } from "./rulerDrag";
import { useSectionNotes } from "./useSectionNotes";
import { SectionNotes } from "./SectionNotes";
import { useKeptSectionEditor, useSectionEditor, type SectionPorts } from "./useSectionEditor";
import type { SectionHistoryPort } from "./sectionHistory";

export type SectionBodyProps = {
  item: Entry;
  editorLabel: string;
  layout: PageLayout;
  geometry: ReturnType<typeof paperGeometry>;
  /** The shell's page style; the body sets the page count variable from its own sheets on top. */
  paperStyle: CSSProperties;
  fitScale: number;
  documentSettings?: Partial<DocumentSettings>;
  templateId?: string;
  layoutTraits?: LayoutTraits;
  footnoteNumbers?: Record<string, number>;
  inlineCitations?: Record<string, CitationPart[]>;
  footnotes?: FootnoteNote[];
  onFootnote?: (id: string) => void;
  onFootnoteTextChange?: (id: string, text: string) => void;
  onFootnoteDelete?: (id: string) => void;
  onDocumentSettingsChange?: (patch: Partial<DocumentSettings>) => void;
  focusMode: boolean;
  proseCheck: boolean;
  shortcuts: ShortcutOverrides;
  onEdit: (content: JSONContent, text: string, transaction: Transaction) => void;
  onSelectionChange?: (editor: Editor) => void;
  /** App's registration, unchanged (src/app/paneWriter.tsx). */
  onEditorReady?: (editor: Editor | null) => void;
  onPageCountChange?: (count: number) => void;
  /** The shell's; the body's key handler runs actions through it. */
  actionCtxRef: MutableRefObject<AppContext>;
  /** The shell's root, for the table menu position. */
  writerRootRef: RefObject<HTMLDivElement | null>;
  /** Created by the shell (its ruler drag reads it), set on the paper here. */
  paperRef: RefObject<HTMLDivElement | null>;
  setTableMenuAt: Dispatch<SetStateAction<{ x: number; y: number } | null>>;
  /** The shell's re-render on every selection change and transaction. */
  setTick: Dispatch<SetStateAction<number>>;
  prose: {
    dismissed: Set<string>;
    setIssues: Dispatch<SetStateAction<ProseIssue[]>>;
    setPending: Dispatch<SetStateAction<boolean>>;
    setUnavailable: Dispatch<SetStateAction<boolean>>;
    setPage: Dispatch<SetStateAction<number>>;
  };
  ruler: { shown: boolean; sideShown: boolean; shownTopGap: number } & Pick<
    ReturnType<typeof rulerDragHandlers>,
    | "startRulerDrag"
    | "updateRulerDrag"
    | "finishRulerDrag"
    | "cancelRulerDrag"
    | "adjustMarginWithSideKey"
    | "adjustTopGapWithKey"
  >;
  /** The shell's setEditor. */
  onEditor: (editor: Editor | null) => void;
  /** The shell's setSheets. */
  onSheets: (count: number) => void;
  /** The shell's setOverlong. */
  onOverlongFootnote: (overlong: boolean) => void;
  /** SC-10c: the body's pages are counted (its first count after the editor exists, and each later one). */
  onCounted?: () => void;
  /** SC-22: true only in the mode; the section's repairs on load stay in its editor until the first edit. */
  holdMountRepair?: boolean;
  /** SC-9: only in the mode; the section's editor is kept while it is out of view and comes back with its history. */
  history?: SectionHistoryPort;
};

/** One section's editor, its notes and its paper. Hands its editor, sheet count and overlong-note flag up before paint. */
export function SectionBody(props: SectionBodyProps) {
  return props.history ? <KeptSectionBody {...props} history={props.history} /> : <PlainSectionBody {...props} />;
}

/** Today's body: its editor is made by `useEditor` and goes with the body. */
function PlainSectionBody(props: SectionBodyProps) {
  const ports = useBodyPorts(props);
  const { editor } = useSectionEditor({ item: props.item, editorLabel: props.editorLabel, holdMountRepair: props.holdMountRepair, ...ports });
  return useBodyPaper(props, editor);
}

/** SC-9, in the mode: the section's editor outlives the body (parked on leaving, resumed on return). */
function KeptSectionBody(props: SectionBodyProps & { history: SectionHistoryPort }) {
  const ports = useBodyPorts(props);
  // The editor's view is mounted straight into this element in the body's first layout effect, so its text is there
  // in the same commit as a body made by `useEditor` (SC-23's mount-commit height hold relies on that).
  const host = useRef<HTMLDivElement>(null);
  const editor = useKeptSectionEditor(props.history, props.item, props.editorLabel, ports, host);
  return useBodyPaper(props, editor, <div ref={host} />);
}

/** The refs and setters a section's editor reads from its body (SC-21: shared with the trial's adapter). */
export function useBodyPorts({
  item,
  documentSettings,
  focusMode,
  proseCheck,
  shortcuts,
  onEdit,
  onSelectionChange,
  actionCtxRef,
  writerRootRef,
  setTableMenuAt,
  setTick,
  prose,
}: SectionBodyProps): SectionPorts {
  const settingsRef = useRef(documentSettings);
  settingsRef.current = documentSettings;
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;
  const focusModeRef = useRef(focusMode);
  focusModeRef.current = focusMode;
  const proseCheckRef = useRef(proseCheck);
  proseCheckRef.current = proseCheck;
  const itemRef = useRef(item);
  itemRef.current = item;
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
  const dismissedIssuesRef = useRef(prose.dismissed);
  dismissedIssuesRef.current = prose.dismissed;
  return {
    onEdit,
    onSelectionChange,
    focusModeRef,
    proseCheckRef,
    itemRef,
    analysisRevisionRef,
    dismissedIssuesRef,
    settingsRef,
    shortcutsRef,
    actionCtxRef,
    writerRootRef,
    setTableMenuAt,
    setProseIssues: prose.setIssues,
    setProsePage: prose.setPage,
    setProsePending: prose.setPending,
    setProseUnavailable: prose.setUnavailable,
    setTick,
  };
}

/** Everything a body draws and keeps up around its editor: notes, sheets, labels, rulers and the hand-ups. */
export function useBodyPaper(
  {
    item,
    editorLabel,
    layout,
    geometry,
    paperStyle,
    fitScale,
    documentSettings,
    templateId,
    layoutTraits,
    footnoteNumbers,
    inlineCitations,
    footnotes,
    onFootnote,
    onFootnoteTextChange,
    onFootnoteDelete,
    focusMode,
    proseCheck,
    onEditorReady,
    onPageCountChange,
    actionCtxRef,
    paperRef,
    prose,
    ruler,
    onEditor,
    onSheets,
    onOverlongFootnote,
    onCounted,
    onDocumentSettingsChange,
  }: SectionBodyProps,
  editor: Editor | null,
  content?: ReactNode,
) {
  const [pages, setPages] = useState(1);
  const [edge, setEdge] = useState<PageEdge | null>(null);
  const restartPerSection = documentSettings?.noteNumbering === "per-section";
  useFootnoteNumbers(editor, footnoteNumbers, restartPerSection, inlineCitations);
  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(
      editor.state.tr
        .setMeta(focusModeKey, "refresh")
        .setMeta(proseCheckKey, "refresh"),
    );
  }, [editor, focusMode, proseCheck]);
  useEffect(() => {
    prose.setUnavailable(false);
    prose.setPending(proseCheck);
    prose.setPage(0);
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setMeta(proseCheckKey, "refresh"));
  }, [editor, prose.dismissed, item.id, proseCheck]);
  const {
    notes,
    numberedNotes,
    footnotePlan,
    hasOverlongFootnote,
    endNotes,
    sheets,
    editingNote,
    setEditingNote,
    deleteEmptyNote,
    footnoteMeasure,
  } = useSectionNotes({
    editor,
    itemId: item.id,
    inlineCitations,
    footnotes,
    restartPerSection,
    layout,
    geometry,
    documentSettings,
    paperRef,
    onFootnoteDelete,
    pages,
  });
  useLayoutEffect(() => {
    onEditorReady?.(editor);
    return () => onEditorReady?.(null);
  }, [editor, onEditorReady]);
  // After the registration above, which puts the writer back first.
  useLayoutEffect(() => {
    const projectId = actionCtxRef.current.project?.id;
    if (editor && projectId) return trackPlace(projectId, item.id, editor);
  }, [editor, item.id, actionCtxRef]);
  // A pane keeps its editor when another pane opens beside it, so its name ("middle pane") follows.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const props = editor.options.editorProps;
    if (props.attributes && (props.attributes as Record<string, string>)["aria-label"] === editorLabel) return;
    editor.setOptions({ editorProps: { ...props, attributes: { ...props.attributes, "aria-label": editorLabel } } });
  }, [editor, editorLabel]);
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
      onCounted?.(); // SC-10c: the slot's hold ends with this frame either way
      if (editor.isDestroyed) return; // SC-9: a kept editor parked before this frame has no view
      paginate(editor.view, true);
      for (let pass = 0; pass < 3 && paginate(editor.view); pass++); // the gap under a table is known only once its spacer is drawn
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
    // The citation style changes the headings' look, and so their margins (G5), with no document setting changing.
    layoutTraits?.headingLook,
    layout.zoom,
    fitScale,
    onPageCountChange,
    onCounted,
  ]);
  // A find asked for from the Projects page (src/editor/find.ts requestFind): take it now or when it arrives.
  useEffect(() => {
    if (!editor) return;
    const take = () => { const query = takePendingFind(item.id); if (query !== null) openFind(editor, query); };
    take();
    window.addEventListener(OPEN_FIND_EVENT, take);
    return () => window.removeEventListener(OPEN_FIND_EVENT, take);
  }, [editor, item.id]);
  // Hand the editor, the sheet count and the overlong-note flag to the shell before the browser paints.
  useLayoutEffect(() => {
    onEditor(editor);
    return () => onEditor(null);
  }, [onEditor, editor]);
  useLayoutEffect(() => {
    onSheets(sheets);
  }, [onSheets, sheets]);
  useLayoutEffect(() => {
    onOverlongFootnote(hasOverlongFootnote);
  }, [onOverlongFootnote, hasOverlongFootnote]);
  // A kept body (SC-9) draws its paper before it has its editor: the view is mounted into `content` in that commit.
  if (!editor && !content) return null;
  return (
    <div
      className="editor-paper"
      style={{ ...paperStyle, "--page-count": sheets } as CSSProperties}
      ref={paperRef}
    >
      {ruler.shown && !focusMode && layout.mode === "continuous" && (
        <div
          className="continuous-top-gap-handle"
          role="slider"
          aria-label="Adjust continuous view top gap"
          aria-valuemin={0}
          aria-valuemax={200}
          aria-valuenow={Math.round(ruler.shownTopGap)}
          aria-valuetext={`${Math.round(ruler.shownTopGap)} pixels`}
          tabIndex={0}
          onPointerDown={(event) => ruler.startRulerDrag("topGap", undefined, event)}
          onPointerMove={ruler.updateRulerDrag}
          onPointerUp={ruler.finishRulerDrag}
          onPointerCancel={ruler.cancelRulerDrag}
          onKeyDown={ruler.adjustTopGapWithKey}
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
          editing={edge}
        />
      )}
      {layout.mode === "pages" && editor && onDocumentSettingsChange && (
        <PageEdges
          pages={sheets}
          geometry={geometry}
          settings={exportSettings(documentSettings)}
          templateId={templateId}
          layout={layoutTraits}
          editor={editor}
          editing={edge}
          onEditing={setEdge}
          onDocumentSettingsChange={onDocumentSettingsChange}
          notify={(text) => actionCtxRef.current.notify(text)}
        />
      )}
      {layout.mode === "pages" &&
        ruler.sideShown &&
        !focusMode &&
        Array.from({ length: sheets }, (_, page) => (
          <SideRuler
            key={page}
            pageIndex={page}
            geometry={geometry}
            onDragStart={(event, edge) =>
              ruler.startRulerDrag("margin", edge, event, "y")}
            onDragMove={ruler.updateRulerDrag}
            onDragEnd={ruler.finishRulerDrag}
            onDragCancel={ruler.cancelRulerDrag}
            onKeyDown={ruler.adjustMarginWithSideKey}
          />
        ))}
      {content ?? <EditorContent editor={editor} />}
      {editor && <CommentRefresh editor={editor} entryId={item.id} annotations={actionCtxRef.current.project?.annotations} />}
      <SectionNotes
        mode={layout.mode}
        notes={notes}
        numberedNotes={numberedNotes}
        documentSettings={documentSettings}
        editingNote={editingNote}
        setEditingNote={setEditingNote}
        onFootnoteTextChange={onFootnoteTextChange}
        onFootnote={onFootnote}
        deleteEmptyNote={deleteEmptyNote}
        footnoteMeasure={footnoteMeasure}
        endNotes={endNotes}
        geometry={geometry}
        footnotePlan={footnotePlan}
      />
    </div>
  );
}

/** Has one body's editor redraw its comment highlights (C7). Its own component, so that what is typed into a new
 *  comment's card re-renders only this. */
function CommentRefresh({ editor, entryId, annotations }: { editor: Editor; entryId: string; annotations: Annotation[] | undefined }) {
  const { on, selectedId, showResolved, draft } = useCommentView();
  // Where the draft's words are, if they are this body's: not what is typed into its card.
  const drafted = draft?.entryId === entryId ? `${draft.id} ${draft.anchor?.from} ${draft.anchor?.to}` : "";
  // The setting, not the body's prop: in the scrolling view only the caret's body is told that Focus mode is on.
  const [focus] = useSetting(focusModeSetting);
  const refresh = () => {
    if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(commentHighlightsKey, "refresh"));
  };
  useEffect(refresh, [editor, on, selectedId, showResolved, focus, drafted]);
  // The saved list changes with every letter typed in a commented section: ask only when it says something else.
  useEffect(() => {
    if (highlightsBehind(editor.state, annotations, entryId)) refresh();
  }, [annotations]);
  return null;
}
