import type { Project } from "../model";
import type { AppContext } from "../actions/context";

// `after` is the project revision right after the change: Undo is only offered while the project
// is still at that revision, so it can never roll back writing done since.
export type UndoEntry = { label: string; before: Project; after: number; at: number };

// Passed to mutate for an undo restore: the change is taken as it is (no comment remapping).
export type RestoreOptions = { label?: string; undo?: boolean; restore?: boolean };

const LIMIT = 20;
const FOLD_MS = 1000;
const entries: UndoEntry[] = [];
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

export function clearUndo(): void {
  entries.length = 0;
  editorAt.clear();
}

export function pushUndo(entry: UndoEntry): void {
  const previous = entries.at(-1);
  if (
    previous &&
    previous.before.id === entry.before.id &&
    previous.label === entry.label &&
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

export function undoLast(ctx: AppContext): boolean {
  const entry = entries.at(-1);
  if (!entry) return false;
  if (!ctx.project || ctx.project.id !== entry.before.id || ctx.project.revision !== entry.after) {
    clearUndo();
    return false;
  }
  const currentEntry = ctx.activeEntryId
    ? ctx.project.entries.find((candidate) => candidate.id === ctx.activeEntryId)
    : undefined;
  const restoredEntry = ctx.activeEntryId
    ? entry.before.entries.find((candidate) => candidate.id === ctx.activeEntryId)
    : undefined;
  const restoreEditor =
    currentEntry && restoredEntry &&
    JSON.stringify(currentEntry.content) !== JSON.stringify(restoredEntry.content);
  const contentChanged = entry.before.entries.some((restored) => {
    const now = ctx.project!.entries.find((candidate) => candidate.id === restored.id);
    return !!now && now.content !== restored.content &&
      JSON.stringify(now.content) !== JSON.stringify(restored.content);
  });
  entries.pop();
  // The app's mutate always moves the revision on by one.
  const restoredRevision = ctx.project.revision + 1;
  // A restore puts back exactly what entry.before held, comments included: no comment remapping.
  const restore: RestoreOptions = { restore: true };
  ctx.mutate((project) => ({ ...entry.before, revision: project.revision }), restore);
  // The project now holds exactly entry.before, the state the entry below ended in. That entry
  // stays undoable only if nothing happened between the two changes; otherwise the chain ends here.
  const below = entries.at(-1);
  if (below && below.before.id === entry.before.id && below.after === entry.before.revision)
    entries[entries.length - 1] = { ...below, after: restoredRevision };
  else entries.length = 0;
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
  return true;
}
