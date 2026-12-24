import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { fixTables } from "@tiptap/pm/tables";
import { repairTables } from "./tables";

/**
 * SC-22 (SD8): in the scrolling manuscript a section's own repairs on load are made once, kept out of Undo, held
 * in its editor, and written with the writer's first real edit. Nothing is saved by looking (Decision 17).
 */
export const MOUNT_REPAIR = "mountRepair";

/**
 * One transaction that makes the loaded document what the editor's own plugins would make it on its first
 * transaction: every table repaired (tables.ts's repair, then the table library's fixTables, which pads the rows
 * the repair leaves to it) and, when the last block is not a paragraph, TrailingNode's empty paragraph. Tagged
 * MOUNT_REPAIR and outside Undo; null when the document needs nothing.
 */
export function normalizeOnMount(state: EditorState): Transaction | null {
  const tr = state.tr;
  for (let round = 0; round < 3; round++) {
    const now = EditorState.create({ doc: tr.doc });
    const repair = repairTables(now) ?? fixTables(now);
    if (!repair) break;
    for (const step of repair.steps) tr.step(step);
  }
  const paragraph = state.schema.nodes.paragraph;
  if (tr.doc.lastChild?.type !== paragraph) tr.insert(tr.doc.content.size, paragraph.create());
  if (!tr.docChanged) return null;
  return tr.setMeta(MOUNT_REPAIR, true).setMeta("addToHistory", false);
}

export function isMountRepair(tr: Transaction): boolean {
  return tr.getMeta(MOUNT_REPAIR) === true;
}

/**
 * One mapping transaction from the saved document to the editor's document: every applied step of the held batch
 * and then of the edit's batch (root and appended), each transaction checked to start where the last ended and to
 * end on its own document, and the result checked against `final` (the editor's document) when given. Throws on any
 * gap, so an inexact mapping is never handed on. Built on a state of its own: nothing is dispatched to any editor.
 */
export function composeHeld(held: readonly Transaction[], next: readonly Transaction[], final?: PMNode): Transaction {
  const all = [...held, ...next];
  if (!next.length) throw new Error("composeHeld: no edit to compose");
  const tr = EditorState.create({ doc: all[0].before }).tr;
  for (const t of all) {
    if (!tr.doc.eq(t.before)) throw new Error("composeHeld: a transaction does not start where the last one ended");
    for (const step of t.steps)
      if (tr.maybeStep(step).failed) throw new Error("composeHeld: a step does not apply");
    if (!tr.doc.eq(t.doc)) throw new Error("composeHeld: a transaction does not end on its own document");
  }
  if (final && !tr.doc.eq(final)) throw new Error("composeHeld: the result is not the editor's document");
  return tr.setTime(next[0].time);
}

// Per editor: present = the editor holds its repairs (the mode); the value is the held batch, null once written.
const held = new WeakMap<Editor, readonly Transaction[] | null>();

/**
 * Called once, right after the editor is made and before anything else is dispatched to it. Applies
 * normalizeOnMount without the editor's events, so no update reaches the body (nothing is written) and no
 * re-render is asked for during the render that made the editor; the editor's own plugins still see it.
 */
export function holdOnMount(editor: Editor): void {
  if (held.has(editor)) return;
  const tr = normalizeOnMount(editor.state);
  if (!tr) return void held.set(editor, null);
  const { state, transactions } = editor.state.applyTransaction(tr);
  editor.view.updateState(state);
  held.set(editor, transactions);
}

export const isHolding = (editor: Editor): boolean => held.has(editor);
export const heldRepair = (editor: Editor): readonly Transaction[] | undefined => held.get(editor) ?? undefined;
/** The repair is written; or `again`: a step put back the words saved before it, and this repair of them is not. */
export function releaseHeld(editor: Editor, again: Transaction | null = null): void {
  if (held.has(editor)) held.set(editor, again && [again]);
}
