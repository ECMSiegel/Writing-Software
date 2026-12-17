import {
  Editor,
  useEditor,
  type Extensions,
  type JSONContent,
} from "@tiptap/react";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorProps } from "@tiptap/pm/view";
import { CellSelection, cellAround } from "@tiptap/pm/tables";
import Placeholder from "@tiptap/extension-placeholder";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useMemo,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import { handleCaretScroll, KeyCaretInView } from "../caretScroll";
import { screenplayStyles, screenplayAttributes } from "./formatting";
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
import { CurrentLine } from "./currentLine";
import { composeHeld, heldRepair, holdOnMount, isHolding, isMountRepair, releaseHeld } from "./mountRepair";

/** What a section's editor reads from the body it is shown in: refs, state setters and callbacks. */
export type SectionPorts = {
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
      () => (get().settingsRef.current?.firstLineIndent ? 0.5 : 0),
    ),
    Placeholder.configure({ placeholder: "" }),
    CurrentLine,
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
      const sent = holding ? heldEdit(editor, transaction, appendedTransactions) : transaction.docChanged ? transaction : null;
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
