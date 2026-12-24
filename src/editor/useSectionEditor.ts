import {
  Editor,
  Extension,
  useEditor,
  type Extensions,
  type JSONContent,
} from "@tiptap/react";
import { Plugin, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { GapCursor } from "@tiptap/pm/gapcursor";
import type { EditorProps, EditorView } from "@tiptap/pm/view";
import { CellSelection, cellAround } from "@tiptap/pm/tables";
import Placeholder from "@tiptap/extension-placeholder";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useMemo,
  useState,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import { handleCaretScroll, KeyCaretInView } from "../caretScroll";
import { screenplayStyles, screenplayAttributes } from "./formatting";
import { ParagraphDirection } from "./paragraphDirection";
import { documentExtensions } from "./extensions";
import { Find } from "./find";
import { Pagination, menuPositionInCell } from "./pagination";
import { FocusMode, ProseCheck } from "./writingAids";
import type { ProseIssue } from "./proseCheck";
import { indentKeys } from "./indent";
import { allActions, getAction, runAction } from "../actions/registry";
import type { AppContext } from "../actions/context";
import { resolveChord, type ShortcutOverrides } from "../shortcuts/store";
import { parseChord, sameChord } from "../shortcuts/chords";
import type { DocumentSettings } from "../research/types";
import type { Entry } from "../model";
import { onScreenFace } from "./documentFont";
import { editorSettings } from "../research/documentSettingsDefaults";
import { paragraphsOf } from "../setup/rows";
import { CurrentLine } from "./currentLine";
import { composeHeld, heldRepair, holdOnMount, isHolding, isMountRepair, releaseHeld } from "./mountRepair";
import { passRiders } from "./projectRider";
import type { SectionHistoryPort } from "./sectionHistory";
import { edgeMove } from "./sectionEdgeKeys";
import { withAppended } from "../organization/commentTransfer";
import { liveExtensions } from "./live";
import { pressedOnWords, wordsSelected } from "./live/selectionMenu";

export type SectionEdge = "previous" | "next";
export const SectionEdgeContext = createContext<((id: string, direction: SectionEdge) => void) | undefined>(undefined);

/** What a section's editor reads from the body it is shown in: refs, state setters and callbacks. */
export type SectionPorts = {
  onEdge?: (direction: SectionEdge) => void;
  onEdit: (
    content: JSONContent,
    text: string,
    transaction: Transaction,
  ) => void;
  onSelectionChange?: (editor: Editor) => void;
  focusModeRef: MutableRefObject<boolean>;
  proseCheckRef: MutableRefObject<boolean>;
  itemRef: MutableRefObject<Entry>;
  analysisRevisionRef: MutableRefObject<{ entryId: string; revision: number }>;
  dismissedIssuesRef: MutableRefObject<Set<string>>;
  settingsRef: MutableRefObject<Partial<DocumentSettings> | undefined>;
  shortcutsRef: MutableRefObject<ShortcutOverrides>;
  actionCtxRef: MutableRefObject<AppContext>;
  writerRootRef: RefObject<HTMLDivElement | null>;
  setTableMenuAt: Dispatch<SetStateAction<{ x: number; y: number } | null>>;
  setProseIssues: Dispatch<SetStateAction<ProseIssue[]>>;
  setProsePage: Dispatch<SetStateAction<number>>;
  setProsePending: Dispatch<SetStateAction<boolean>>;
  setProseUnavailable: Dispatch<SetStateAction<boolean>>;
  setTick: Dispatch<SetStateAction<number>>;
};

/** True when the page's caret is not where the editor thinks it is: a key came before the editor read a click or an
 *  arrow the browser moved. The editor's old caret must not decide that this is the section's edge. */
function caretNotReadYet(view: EditorView): boolean {
  const { selection, doc } = view.state;
  const page = view.dom.ownerDocument.getSelection();
  if (!(selection instanceof TextSelection) || !page?.focusNode || !view.dom.contains(page.focusNode)) return false;
  return Selection.near(doc.resolve(view.posAtDOM(page.focusNode, page.focusOffset))).head !== selection.head;
}

/** Runs after the page, table and gap-cursor keys, which get the first chance to move within a section. */
function sectionEdgeNavigation(get: () => SectionPorts) {
  return Extension.create({
    name: "sectionEdgeNavigation",
    priority: 1,
    addProseMirrorPlugins() {
      return [new Plugin({ props: {
        handleKeyDown(view, event) {
          const onEdge = get().onEdge;
          if (!onEdge || view.composing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return false;
          const pressed = event.key;
          if (pressed !== "ArrowUp" && pressed !== "ArrowDown" && pressed !== "ArrowLeft" && pressed !== "ArrowRight") return false;
          let key: typeof pressed = pressed;
          const { selection } = view.state;
          if (!selection.empty || caretNotReadYet(view)) return false;
          // Direction is a display decoration on the paragraph, not a document attribute.
          if ((key === "ArrowLeft" || key === "ArrowRight") && selection.$head.depth > 0) {
            const block = view.nodeDOM(selection.$head.before());
            if (block instanceof Element && getComputedStyle(block).direction === "rtl")
              key = key === "ArrowLeft" ? "ArrowRight" : "ArrowLeft";
          }
          const vertical = key === "ArrowUp" || key === "ArrowDown";
          const atEdge = !vertical || selection instanceof GapCursor ||
            view.endOfTextblock(key === "ArrowUp" ? "up" : "down");
          const direction = edgeMove(view.state, key, false, atEdge);
          if (!direction) return false;
          onEdge(direction);
          return true;
        },
      } })];
    },
  });
}

/**
 * The editor's extensions and props. Each reads the body's refs and setters through `get` when it runs,
 * so an editor kept across a remount (SC-21's trial) reads the body it is shown in now.
 */
function sectionEditorParts(
  get: () => SectionPorts,
  editorLabel: string,
  editorRef: { current: Editor | null },
): { extensions: Extensions; editorProps: EditorProps } {
  const extensions = [
    ...documentExtensions({ smart: true }),
    ParagraphDirection,
    KeyCaretInView,
    Pagination,
    Find,
    FocusMode.configure({ enabled: () => get().focusModeRef.current }),
    ProseCheck.configure({
      enabled: () => get().proseCheckRef.current,
      getContext: () => ({
        entryId: get().itemRef.current.id,
        revision: get().analysisRevisionRef.current.revision,
      }),
      getDismissed: () => get().dismissedIssuesRef.current,
      onIssues: (issues) => {
        get().setProseIssues(issues);
        get().setProsePage(0);
        get().setProsePending(false);
      },
      onPending: () => get().setProsePending(true),
      onUnavailable: () => get().setProseUnavailable(true),
    }),
    indentKeys(
      () => onScreenFace(get().settingsRef.current) === "mono",
      () => (paragraphsOf(editorSettings(get().settingsRef.current)) === "indent" ? 0.5 : 0),
    ),
    Placeholder.configure({ placeholder: "" }),
    CurrentLine,
    ...(get().onEdge ? [sectionEdgeNavigation(get)] : []),
    ...liveExtensions(get),
  ];
  const { shortcutsRef, actionCtxRef, writerRootRef, setTableMenuAt, settingsRef, itemRef } = {
    shortcutsRef: { get current() { return get().shortcutsRef.current; } },
    actionCtxRef: { get current() { return get().actionCtxRef.current; } },
    writerRootRef: { get current() { return get().writerRootRef.current; } },
    setTableMenuAt: (value: { x: number; y: number } | null) => get().setTableMenuAt(value),
    settingsRef: { get current() { return get().settingsRef.current; } },
    itemRef: { get current() { return get().itemRef.current; } },
  };
  const editorProps: EditorProps = {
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
          // A right press on selected words opens their menu instead (live/selectionMenu.ts).
          if (pressedOnWords(view) || !cell || !view.dom.contains(cell) || !root) return false;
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
          !wordsSelected(activeEditor.state) &&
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
  };
  return { extensions, editorProps };
}

/**
 * SC-22, an editor that holds its repairs on load (the mode only): the batch, appended transactions included,
 * decides whether the document changed, and the edit is handed on as one exact mapping from the saved document
 * (the held repair, if still unwritten, then the whole batch). An edit that cannot be composed is still written,
 * with its own transaction: comments then detach rather than move wrongly.
 */
function heldEdit(editor: Editor, transaction: Transaction, appended: readonly Transaction[]): Transaction | null {
  const batch = [transaction, ...appended];
  if (isMountRepair(transaction) || !batch.some((t) => t.docChanged)) return null;
  const repair = heldRepair(editor);
  if (!repair && !appended.some((t) => t.docChanged)) return transaction;
  try {
    return composeHeld(repair ?? [], batch, editor.state.doc);
  } catch (error) {
    console.error("Held repair not composed", error);
    return transaction;
  }
}

/** The editor's update, selection and transaction callbacks, reading the body through `get` when they run. */
function sectionCallbacks(get: () => SectionPorts, contentRef: { current: JSONContent | undefined }) {
  return {
    onUpdate: ({ editor, transaction, appendedTransactions }: { editor: Editor; transaction: Transaction; appendedTransactions: Transaction[] }) => {
      const holding = isHolding(editor);
      // What the editor added to the change (a repaired table) is handed on with it, or the comments let go (C14).
      const sent = holding ? heldEdit(editor, transaction, appendedTransactions)
        : transaction.docChanged ? withAppended(transaction, appendedTransactions, editor.state.doc) : null;
      if (sent) {
        const { analysisRevisionRef, itemRef, onEdit } = get();
        const content = editor.getJSON();
        contentRef.current = content;
        if (analysisRevisionRef.current.entryId === itemRef.current.id)
          analysisRevisionRef.current.revision += 1;
        else
          analysisRevisionRef.current = {
            entryId: itemRef.current.id,
            revision: (itemRef.current.contentRevision ?? 0) + 1,
          };
        passRiders(transaction, appendedTransactions, sent);
        onEdit(content, editor.getText(), sent);
        if (holding) releaseHeld(editor);
      }
    },
    onSelectionUpdate: ({ editor }: { editor: Editor }) => {
      get().setTick((x) => x + 1);
      get().onSelectionChange?.(editor);
    },
    onTransaction: () => get().setTick((x) => x + 1),
  };
}

/**
 * Makes the section's editor once per mount. Everything the two memoised
 * option objects read is a ref or a state setter (editorLabel is read once),
 * so the editor is never re-created by a render.
 */
export function useSectionEditor(
  input: SectionPorts & { item: Entry; editorLabel: string; holdMountRepair?: boolean },
): { editor: Editor | null; editorRef: MutableRefObject<Editor | null>; hasHeldRepair: () => boolean } {
  const initialContentRef = useRef(input.item.content);
  const editorRef = useRef<Editor | null>(null);
  // The first render's refs and setters, as before: each is stable for the body's life.
  const parts = useMemo(() => {
    const first = input;
    return sectionEditorParts(() => first, input.editorLabel, editorRef);
  }, []);
  const editor = useEditor({
    extensions: parts.extensions,
    content: initialContentRef.current,
    editorProps: parts.editorProps,
    ...sectionCallbacks(() => input, initialContentRef),
    // Not []: empty deps make tiptap re-apply these options after every render, which puts back the first aria-label.
  }, [parts.extensions]);
  // SC-22: in the mode, each editor's repairs on load are made in the first layout effect after it is made: before
  // paint, before the body's own effects dispatch and before Tiptap emits create (a timeout). Not during render:
  // the prose check's plugin view sets the shell's state when the document changes.
  const hold = input.holdMountRepair;
  useLayoutEffect(() => {
    if (hold && editor && !isHolding(editor)) holdOnMount(editor);
  }, [hold, editor]);
  editorRef.current = editor;
  const hasHeldRepair = useCallback(() => !!editorRef.current && !!heldRepair(editorRef.current), []);
  return { editor, editorRef, hasHeldRepair };
}

/**
 * SC-21's trial only: an editor with a single owner from its creation, not attached to any page. A body
 * attaches it with `mount` and detaches it with `unmount`; `get` names the body it is shown in now.
 */
export function createSectionEditor(content: JSONContent, editorLabel: string, get: () => SectionPorts): Editor {
  const editorRef: { current: Editor | null } = { current: null };
  const parts = sectionEditorParts(get, editorLabel, editorRef);
  const editor = new Editor({
    element: null,
    extensions: parts.extensions,
    content,
    editorProps: parts.editorProps,
    ...sectionCallbacks(get, { current: content }),
  });
  editorRef.current = editor;
  return editor;
}

/** SC-9: what a kept editor carries from body to body: the body it reports to now and its holder. */
type Keeping = { get: () => SectionPorts; holder: object | null };
const keeping = new WeakMap<Editor, Keeping>();

/** Between bodies an editor reaches none: an edit is dropped with a warning, nothing is re-rendered. */
function parkedPorts(last: SectionPorts): SectionPorts {
  const none = () => {};
  return {
    ...last,
    onEdit: () => console.warn("An edit from a section editor out of view was dropped"),
    onSelectionChange: undefined,
    setTick: none, setTableMenuAt: none, setProseIssues: none, setProsePage: none, setProsePending: none, setProseUnavailable: none,
  };
}

/** SC-9: a section editor in the mode, with one owner from its creation (SC-21's route); its repairs on load held (SC-22). */
function createKeptEditor(content: JSONContent, editorLabel: string, get: () => SectionPorts): Editor {
  const keep: Keeping = { get, holder: null };
  const editorRef: { current: Editor | null } = { current: null };
  const parts = sectionEditorParts(() => keep.get(), editorLabel, editorRef);
  const editor = new Editor({
    element: null,
    extensions: parts.extensions,
    content,
    editorProps: parts.editorProps,
    ...sectionCallbacks(() => keep.get(), { current: content }),
  });
  editorRef.current = editor;
  keeping.set(editor, keep);
  holdOnMount(editor);
  return editor;
}

/** Reads any input the page has not handed to the editor yet, so it is written while the body is still the holder. */
function completeInput(editor: Editor) {
  try {
    (editor.view as unknown as { domObserver?: { flush(): void } }).domObserver?.flush();
  } catch {
    // no view (headless): nothing pending
  }
}

/** How a kept editor gets and loses its view: on the page, a detached element; headless tests pass their own. */
export type KeptView = { mount(editor: Editor): void; unmount(editor: Editor): void };
const PAGE_VIEW: KeptView = { mount: (editor) => editor.mount(document.createElement("div")), unmount: (editor) => editor.unmount() };

/**
 * SC-9: one attachment of a section's kept editor to the body that shows it. The keeper's editor when it still holds
 * one for the saved content (exclusive checkout), else a new one; it reads this body through `get` from now on. `detach`
 * (the body's layout cleanup) does nothing once a later attachment holds the editor; otherwise it completes pending
 * input, points the editor at no body, removes its view and hands it back (parked, or destroyed once).
 */
export function attachKept(history: SectionHistoryPort, item: Entry, editorLabel: string, get: () => SectionPorts,
  view: KeptView = PAGE_VIEW): { editor: Editor; resumed: boolean; detach: () => void } {
  const kept = history.resume(item.id, item.content);
  const resumed = kept && keeping.has(kept) ? kept : null;
  if (kept && !resumed) kept.destroy(); // not made here: never shown
  const editor = resumed ?? createKeptEditor(item.content, editorLabel, get);
  if (!resumed) history.lend(item.id, editor);
  const keep = keeping.get(editor)!;
  const mine = {};
  keep.holder = mine;
  keep.get = get;
  view.mount(editor);
  const detach = () => {
    if (keep.holder !== mine) return;
    keep.holder = null;
    completeInput(editor);
    const parked = parkedPorts(get());
    keep.get = () => parked;
    view.unmount(editor);
    history.park(item.id, editor);
  };
  return { editor, resumed: !!resumed, detach };
}

/** SC-9: the kept editor of a body in the mode, attached in a layout effect (never in render: checkout is exclusive). */
export function useKeptSectionEditor(history: SectionHistoryPort, item: Entry, editorLabel: string, ports: SectionPorts,
  host: RefObject<HTMLElement | null>): Editor | null {
  const onEdge = useContext(SectionEdgeContext);
  const latest = useRef(ports);
  latest.current = { ...ports, onEdge: onEdge ? (direction) => onEdge(item.id, direction) : undefined };
  const first = useRef({ history, item, editorLabel });
  const [editor, setEditor] = useState<Editor | null>(null);
  useLayoutEffect(() => {
    const { history, item, editorLabel } = first.current;
    // Mounted straight into the body's element (ProseMirror removes its view from there on unmount).
    const view: KeptView = { mount: (editor) => editor.mount(host.current!), unmount: (editor) => editor.unmount() };
    const attached = attachKept(history, item, editorLabel, () => latest.current, view);
    setEditor(attached.editor);
    return attached.detach;
  }, []);
  return editor;
}
