import type { Project } from "../model";
import type { AppContext } from "../actions/context";

// `after` is the project revision right after the change: Undo is only offered while the project
// is still at that revision, so it can never roll back writing done since.
// A `discrete` entry (each Keep as fragment) is a step of its own: it never folds into the entry
// before it, and no later entry folds into it. Entries fold only when their `group` values are equal
// (both absent counts as equal): a note's typing is grouped by note and by editing session.
export type UndoEntry = { label: string; before: Project; after: number; at: number; discrete?: boolean; group?: string };

// Passed to mutate for an undo restore: the change is taken as it is (no comment remapping).
// A change that was undone and can come back. `project` is the project as it stood just before the
// undo; `expect` is the revision the project must be at for Redo to be safe, so a redo can never
// put an old project back over writing done since.
export type RedoEntry = { label: string; project: Project; expect: number; at: number };

export type RestoreOptions = { label?: string; undo?: boolean; restore?: boolean; discrete?: boolean; group?: string };

const LIMIT = 20;
const FOLD_MS = 1000;
const entries: UndoEntry[] = [];
const redoEntries: RedoEntry[] = [];
const editorAt = new Map<string, number>();
// contentChanged: some section's text differs between the project before and after the undo, so
// every open editor (both split panes) must reload from the restored project.
type UndoneListener = (info: { contentChanged: boolean }) => void;
const listeners = new Set<UndoneListener>();

export function onUndone(listener: UndoneListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function recordEditorTransaction(entryId: string, at: number): void {
  editorAt.set(entryId, Math.max(editorAt.get(entryId) ?? 0, at));
}

export function lastEditorTransactionAt(entryId?: string | null): number {
  return entryId ? editorAt.get(entryId) ?? 0 : 0;
}

export function clearRedo(): void {
  redoEntries.length = 0;
}

export function clearUndo(): void {
  entries.length = 0;
  clearRedo();
  editorAt.clear();
}

export function pushUndo(entry: UndoEntry): void {
  // Any new undoable change ends redo.
  clearRedo();
  const previous = entries.at(-1);
  if (
    previous &&
    !previous.discrete &&
    !entry.discrete &&
    previous.before.id === entry.before.id &&
    previous.label === entry.label &&
    previous.group === entry.group &&
    // Only a direct continuation folds: anything in between (typing, another change) must stay.
    previous.after === entry.before.revision &&
    entry.at >= previous.at &&
    entry.at - previous.at <= FOLD_MS
  ) {
    entries[entries.length - 1] = { ...entry, before: previous.before };
    return;
  }
  entries.push(entry);
  if (entries.length > LIMIT) entries.splice(0, entries.length - LIMIT);
}

export function lastUndoAt(): number {
  return entries.at(-1)?.at ?? 0;
}

export function canUndo(projectId?: string, revision?: number): boolean {
  const last = entries.at(-1);
  return !!last && !!projectId && last.before.id === projectId && (revision === undefined || last.after === revision);
}

// Puts `target` back as the project (an undo or a redo), moves the open editor onto its text and
// tells the listeners. `onRestored` runs right after mutate, before the editor and the listeners.
function restoreProject(ctx: AppContext, target: Project, onRestored?: (restoredRevision: number) => void): number {
  const current = ctx.project!;
  const currentEntry = ctx.activeEntryId
    ? current.entries.find((candidate) => candidate.id === ctx.activeEntryId)
    : undefined;
  const restoredEntry = ctx.activeEntryId
    ? target.entries.find((candidate) => candidate.id === ctx.activeEntryId)
    : undefined;
  const restoreEditor =
    currentEntry && restoredEntry &&
    JSON.stringify(currentEntry.content) !== JSON.stringify(restoredEntry.content);
  const contentChanged = target.entries.some((restored) => {
    const now = current.entries.find((candidate) => candidate.id === restored.id);
    return !!now && now.content !== restored.content &&
      JSON.stringify(now.content) !== JSON.stringify(restored.content);
  });
  // The app's mutate always moves the revision on by one.
  const restoredRevision = current.revision + 1;
  // A restore puts back exactly what target held, comments included: no comment remapping.
  const restore: RestoreOptions = { restore: true };
  ctx.mutate((project) => ({ ...target, revision: project.revision }), restore);
  onRestored?.(restoredRevision);
  if (restoreEditor && restoredEntry && ctx.editor) {
    ctx.editor
      .chain()
      .setContent(restoredEntry.content, { emitUpdate: false })
      .command(({ tr }) => {
        tr.setMeta("addToHistory", false);
        return true;
      })
      .run();
  }
  for (const listener of listeners) listener({ contentChanged });
  return restoredRevision;
}

export function canRedo(projectId?: string, revision?: number): boolean {
  const top = redoEntries.at(-1);
  return !!top && !!projectId && top.project.id === projectId && (revision === undefined || top.expect === revision);
}

export function undoLast(ctx: AppContext): boolean {
  const entry = entries.at(-1);
  if (!entry) return false;
  if (!ctx.project || ctx.project.id !== entry.before.id || ctx.project.revision !== entry.after) {
    clearUndo();
    return false;
  }
  entries.pop();
  const undoneFrom = ctx.project;
  restoreProject(ctx, entry.before, (restoredRevision) => {
    redoEntries.push({ label: entry.label, project: undoneFrom, expect: restoredRevision, at: Date.now() });
    if (redoEntries.length > LIMIT) redoEntries.splice(0, redoEntries.length - LIMIT);
    // The project now holds exactly entry.before, the state the entry below ended in. That entry
    // stays undoable only if nothing happened between the two changes; otherwise the chain ends here.
    const below = entries.at(-1);
    if (below && below.before.id === entry.before.id && below.after === entry.before.revision)
      entries[entries.length - 1] = { ...below, after: restoredRevision };
    else entries.length = 0;
  });
  return true;
}

export function redoLast(ctx: AppContext): boolean {
  const top = redoEntries.at(-1);
  if (!top) return false;
  if (!ctx.project || ctx.project.id !== top.project.id || ctx.project.revision !== top.expect) {
    clearRedo();
    return false;
  }
  redoEntries.pop();
  const redoneFrom = ctx.project;
  restoreProject(ctx, top.project, (restoredRevision) => {
    const next = redoEntries.at(-1);
    if (next) redoEntries[redoEntries.length - 1] = { ...next, expect: restoredRevision };
    // Added straight to the undo list: it neither folds with the entry below nor clears redo.
    entries.push({ label: top.label, before: redoneFrom, after: restoredRevision, at: Date.now() });
    if (entries.length > LIMIT) entries.splice(0, entries.length - LIMIT);
  });
  return true;
}
