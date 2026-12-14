import {
  useEditor,
  type Editor,
  type JSONContent,
} from "@tiptap/react";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorProps } from "@tiptap/pm/view";
import { CellSelection, cellAround } from "@tiptap/pm/tables";
import Placeholder from "@tiptap/extension-placeholder";
import {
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

/**
 * Makes the section's editor once per mount. Everything the two memoised
 * option objects read is a ref or a state setter (editorLabel is read once),
 * so the editor is never re-created by a render.
 */
export function useSectionEditor(input: {
  item: Entry;
  editorLabel: string;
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
}): { editor: Editor | null; editorRef: MutableRefObject<Editor | null> } {
  const {
    item,
    editorLabel,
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
    setProseIssues,
    setProsePage,
    setProsePending,
    setProseUnavailable,
    setTick,
  } = input;
  const initialContentRef = useRef(item.content);
  const editorRef = useRef<Editor | null>(null);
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
      setTick((x) => x + 1);
      onSelectionChange?.(editor);
    },
    onTransaction: () => setTick((x) => x + 1),
    // Not []: empty deps make tiptap re-apply these options after every render, which puts back the first aria-label.
  }, [editorExtensions]);
  editorRef.current = editor;
  return { editor, editorRef };
}
