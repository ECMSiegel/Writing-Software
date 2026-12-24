// The section editor's part in the one undo list: its typing steps are marks there (undo/editorMarks.ts), its own undo
// keys and the page's Undo go through the list, and a step of the project changes its words in place.
import { Extension, type Editor, type JSONContent } from "@tiptap/core";
import { EditorState, Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";
import type { Mark, Node as PMNode, Slice } from "@tiptap/pm/model";
import type { AppContext, UndoSource } from "../../actions/context";
import { closeGroupOn, registerLiveEditor } from "../../undo/editorMarks";
import { inTextField } from "../../undo/undoKeys";
import { heldRepair, normalizeOnMount, releaseHeld } from "../mountRepair";
import type { LivePart } from "./index";

export const part: LivePart = {
  order: 0,
  build(ports) {
    let leave: (() => void) | undefined;
    const ctx = (): AppContext | undefined => ports().actionCtxRef?.current;
    /** False without an open project (a test's bare editor): the editor's own undo answers. */
    const press = (redo: boolean, source: UndoSource): boolean => {
      const app = ctx();
      if (!leave || !app) return false;
      if (redo) app.performRedo(source);
      else app.performUndo(source);
      return true;
    };
    return Extension.create({
      name: "undoMarks",
      onBeforeCreate() {
        const [project, section] = [ctx()?.project, ports().itemRef?.current];
        if (!project || !section) return;
        const { editor } = this;
        leave = registerLiveEditor(project.id, section.id, editor, (content) => applyContentInPlace(editor, content));
      },
      onDestroy() {
        leave?.();
        leave = undefined;
      },
      addKeyboardShortcuts() {
        const undo = () => press(false, "key");
        const redo = () => press(true, "key");
        // The keys of Tiptap's own undo and redo.
        return { "Mod-z": undo, "Mod-я": undo, "Shift-Mod-z": redo, "Shift-Mod-я": redo, "Mod-y": redo };
      },
      addProseMirrorPlugins() {
        const { editor } = this;
        return [new Plugin({
          filterTransaction(tr, state) {
            closeGroupOn(editor, tr, state);
            return true;
          },
          props: {
            handleDOMEvents: {
              beforeinput(_, event) {
                const { inputType, target } = event as InputEvent;
                if (inputType !== "historyUndo" && inputType !== "historyRedo") return false;
                // A caption's own undo: the browser does it, and the editor's history must not answer too.
                if (inTextField(target)) return true;
                if (!press(inputType === "historyRedo", "menu")) return false;
                event.preventDefault();
                return true;
              },
            },
          },
        })];
      },
    });
  },
};

/**
 * Makes the editor's document `content` in one change that is no undo event and no edit of the section. Only the
 * paragraphs whose words differ are touched, each between its first and last difference; what differs only in marks or
 * attributes moves no position. So the typing steps the editor has still work, but for words inside such a stretch.
 * What the editor adds to such words by itself (the empty last paragraph, a missing cell) it keeps, unsaved as on load.
 * False: the editor could not take it (or its own plugins changed it again) and must be drawn again.
 */
export function applyContentInPlace(editor: Editor, content: JSONContent): boolean {
  const { doc, schema, selection, tr } = editor.state;
  try {
    const next = schema.nodeFromJSON(content);
    if (!doc.eq(next)) next.check();
    const repair = doc.eq(next) ? null : normalizeOnMount(EditorState.create({ doc: next }));
    const page = repair?.doc ?? next;
    if (doc.eq(page)) return releaseHeld(editor, repair), true;
    if (heldRepair(editor)) return false;
    const swaps: Swap[] = [];
    compare(tr, swaps, doc, page, 0);
    for (const { from, to, slice } of swaps.reverse()) tr.step(new ReplaceStep(from, to, slice)); // from the end: no position moves
    // A caret in changed words goes to their start, as when the section is drawn again.
    const at = swaps.find((s) => selection.from > s.from && selection.from < s.to)?.from;
    if (at !== undefined) tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(at, -1))));
    editor.view.dispatch(tr.setMeta("addToHistory", false).setMeta("preventUpdate", true));
    if (!editor.state.doc.eq(page)) return false;
    return releaseHeld(editor, repair), true;
  } catch {
    return false;
  }
}

type Swap = { from: number; to: number; slice: Slice };

/** What to put where, so that the content of `was`, which starts at `start`, becomes that of `is`. */
function difference(was: PMNode, is: PMNode, start: number): Swap {
  const from = was.content.findDiffStart(is.content)!;
  const { a, b } = was.content.findDiffEnd(is.content)!;
  const over = Math.max(0, from - Math.min(a, b)); // "aa" to "aaa": both ends count the same letter
  return { from: start + from, to: start + a + over, slice: is.slice(from, b + over) };
}

/**
 * Gives `was` (its content starts at `start`) the marks and attributes of `is`: that moves no position. Notes in `swaps`
 * where the words differ, or the blocks.
 */
function compare(tr: Transaction, swaps: Swap[], was: PMNode, is: PMNode, start: number): void {
  for (const key of Object.keys(is.attrs)) {
    if (JSON.stringify(was.attrs[key]) === JSON.stringify(is.attrs[key])) continue;
    if (was.type === was.type.schema.topNodeType) tr.setDocAttribute(key, is.attrs[key]);
    else tr.setNodeAttribute(start - 1, key, is.attrs[key]);
  }
  if (was.content.eq(is.content)) return;
  if (was.inlineContent) {
    const marks = markChanges(was, is);
    if (!marks) return void swaps.push(difference(was, is, start));
    for (const { mark, add, from, to } of marks) if (!add) tr.removeMark(start + from, start + to, mark);
    for (const { mark, add, from, to } of marks) if (add) tr.addMark(start + from, start + to, mark);
    return;
  }
  if (was.childCount !== is.childCount || was.children.some((child, i) => child.type !== is.child(i).type))
    return void swaps.push(difference(was, is, start));
  was.forEach((child, at, i) => compare(tr, swaps, child, is.child(i), start + at + 1));
}

/** The marks to take off and put on in a paragraph; null when its words or anything else in it differ. */
function markChanges(was: PMNode, is: PMNode) {
  const changes: { mark: Mark; add: boolean; from: number; to: number }[] = [];
  const change = (mark: Mark, add: boolean, from: number, to: number) => {
    const last = changes.find((c) => c.to === from && c.add === add && c.mark.eq(mark));
    if (last) last.to = to;
    else changes.push({ mark, add, from, to });
  };
  if (was.content.size !== is.content.size) return null;
  for (let at = 0, to; at < was.content.size; at = to) {
    const [a, b] = [was.childAfter(at), is.childAfter(at)];
    const [old, now] = [a.node!, b.node!];
    to = Math.min(a.offset + old.nodeSize, b.offset + now.nodeSize);
    const same = old.isText && now.isText
      ? old.text!.slice(at - a.offset, to - a.offset) === now.text!.slice(at - b.offset, to - b.offset)
      : old.mark(now.marks).eq(now);
    if (!same) return null;
    for (const mark of old.marks) if (!mark.isInSet(now.marks)) change(mark, false, at, to);
    for (const mark of now.marks) if (!mark.isInSet(old.marks)) change(mark, true, at, to);
  }
  return changes;
}
