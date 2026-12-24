// The section editors' side of the undo list (CONTRACTS K6). Each keeps its own undo history; here every new event of
// it becomes a mark in the project's list, and the list calls back to undo and redo it, so both always hold the same.
import type { Editor, JSONContent } from "@tiptap/core";
import { closeHistory, isHistoryTransaction, redo, redoDepth, redoNoScroll, undo, undoDepth, undoNoScroll } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Direction } from "./patch";
import { dropMarksOf, onStepApplied, pushMark, setMarkPort, trimMarks } from "./timeline";

type Live = {
  id: string;
  projectId: string;
  sectionId: string;
  editor: Editor;
  /** Puts these words in the editor; false when it cannot. */
  sync?: (content: JSONContent) => boolean;
  onScreen: boolean;
  depth: number;
  /** The next change starts an event of its own: something else was done since the last one. */
  close: boolean;
  /** Its history beside the words it was for, from before each step that changed its words in place. */
  kept: { doc: PMNode; history: History; undos: number; redos: number }[];
};
/** The two halves of the history plugin's state (prosemirror-history 1.5), each a chain of changes back or on from a document. */
type History = { done: unknown; undone: unknown };
const live = new Map<string, Live>();
const byEditor = new WeakMap<Editor, Live>();
let lastId = 0;

/** Enters a section editor, before its state is made. The returned stop is for when it is destroyed: its history is gone. */
export function registerLiveEditor(projectId: string, sectionId: string, editor: Editor, sync?: Live["sync"]): () => void {
  const own: Live = { id: `editor-${++lastId}`, projectId, sectionId, editor, sync, onScreen: true, depth: 0, close: false, kept: [] };
  live.set(own.id, own);
  byEditor.set(editor, own);
  const heard = ({ transaction, appendedTransactions }: { transaction: Transaction; appendedTransactions: Transaction[] }) =>
    note(own, transaction, appendedTransactions);
  editor.on("transaction", heard);
  return () => {
    editor.off("transaction", heard);
    live.delete(own.id);
    byEditor.delete(editor);
    dropMarksOf(own.id);
  };
}

/** False while the keeper holds the editor off the page: its marks stay where they are and are passed over. */
export function setOnScreen(editor: Editor, on: boolean): void {
  const own = byEditor.get(editor);
  if (own) own.onScreen = on;
}

/** Runs before the section writes the change, so that a step made with it finds its mark (`takeTurnMarks`). */
function note(own: Live, transaction: Transaction, appended: readonly Transaction[]): void {
  const was = own.depth;
  own.depth = undoDepth(own.editor.state);
  if (isHistoryTransaction(transaction)) return; // the list moves the item itself
  if ([transaction, ...appended].some((t) => t.docChanged)) own.close = false;
  // One event past its limit the editor drops its oldest twenty: a new event can also make the number smaller.
  if (own.depth === was) return;
  pushMark(own.projectId, { sectionId: own.sectionId, editorId: own.id, at: transaction.time });
  trimMarks(own.projectId, own.sectionId, own.id, own.depth);
  closeOthers(own.projectId, own);
}

const closeOthers = (projectId: string, but?: Live) => {
  for (const own of live.values()) if (own.projectId === projectId && own !== but) own.close = true;
};
onStepApplied(({ projectId }) => closeOthers(projectId));

/**
 * For the editor's `filterTransaction`, the last moment before its history takes `tr` in. `state` is what `tr` starts
 * from: the editor's own, or a newer one when a plugin adds `tr` to a change (which is not marked as such until later).
 */
export function closeGroupOn(editor: Editor, tr: Transaction, state: EditorState): void {
  const own = byEditor.get(editor);
  if (!own || !tr.docChanged || isHistoryTransaction(tr)) return;
  if (state.doc !== editor.state.doc) return; // a part of the change before it, and of its event
  // Added to no change at all: the editor's own repair of the saved words (an empty last paragraph). Nobody did it.
  if (state !== editor.state) tr.setMeta("addToHistory", false);
  if (own.close) closeHistory(tr);
}

/**
 * Puts the words of a step in the editor. Its history is only moved along with them, and loses what was typed in words
 * that go. So when the same words come back (the step undone, or redone), the history they had comes back too.
 */
function syncWords(own: Live, content: JSONContent): boolean {
  const { editor } = own;
  const plugin = editor.state.plugins.find((p) => (p as unknown as { key: string }).key.startsWith("history$"))!;
  const now = () => ({ doc: editor.state.doc, history: plugin.getState(editor.state) as History, undos: undoDepth(editor.state), redos: redoDepth(editor.state) });
  const was = now();
  if (!own.sync?.(content)) return false;
  const is = now();
  if (is.doc.eq(was.doc)) return true;
  const same = own.kept.filter(({ doc }) => doc.eq(is.doc)).reverse();
  own.kept = [...own.kept.slice(-99), was];
  const done = same.find(({ undos }) => undos === is.undos)?.history.done;
  const undone = same.find(({ redos }) => redos === is.redos)?.history.undone;
  if (!done && !undone) return true;
  const historyState = Object.assign(Object.create(Object.getPrototypeOf(is.history)), is.history, done && { done }, undone && { undone });
  editor.view.dispatch(editor.state.tr.setMeta(plugin, { redo: false, historyState }).setMeta("addToHistory", false));
  return true;
}

/**
 * One event of the editor's own history. False: there is none, or nothing of it is left in the text. `inStep`: it is part
 * of a step of the project, and the caret stays in its words; else it goes to where the typing was.
 */
function run(editorId: string, dir: Direction, inStep = false): boolean {
  const own = live.get(editorId);
  if (!own) return false;
  const { editor } = own;
  const [step, other] = dir === "undo" ? [inStep ? undoNoScroll : undo, redoDepth] : [inStep ? redoNoScroll : redo, undoDepth];
  const before = other(editor.state);
  step(editor.state, (tr) => {
    if (inStep) tr.setSelection(editor.state.selection.map(tr.doc, tr.mapping));
    // What belongs to a step is written with the step, in one change: a crash in between would part a note from its marker.
    editor.view.dispatch(own.onScreen && !inStep ? tr : tr.setMeta("preventUpdate", true));
  });
  return other(editor.state) !== before;
}

setMarkPort({
  onScreen: (id) => !!live.get(id)?.onScreen,
  canStep(id, dir) {
    const own = live.get(id);
    // Gone with its history: what it held of the step is done from the patch.
    return !own || (dir === "undo" ? undoDepth : redoDepth)(own.editor.state) > 0;
  },
  undo: (id, inStep) => run(id, "undo", inStep),
  redo: (id, inStep) => run(id, "redo", inStep),
  syncContent: (entryIds, project) =>
    entryIds.filter((id) => {
      const shown = [...live.values()].filter((own) => own.projectId === project.id && own.sectionId === id && own.onScreen);
      const saved = project.entries.find((e) => e.id === id);
      return !saved || !shown.length || !shown.every((own) => syncWords(own, saved.content));
    }),
});
