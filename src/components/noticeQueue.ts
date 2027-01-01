// The one line of notices: one is on screen at a time and the next waits for it, except that a newer
// undo notice takes the older one's place, so no second undo notice is ever here, and that the answer to a key
// press goes first. Plain TypeScript.
import type { NoticeAction } from "./Notice";

/** The undo step a notice offers to take back. `scope`: the project's id, or "library" for the Projects page. */
export type UndoFor = { scope: string; stepId: number };
type Posted = { text: string; action?: NoticeAction; undoFor?: UndoFor; first?: boolean };
export type QueuedNotice = Posted & { id: number };

export const isUndo = (n: Posted): boolean => n.action?.label === "Undo";

let queue: readonly QueuedNotice[] = [];
let lastId = 0;
const listeners = new Set<() => void>();

function set(next: readonly QueuedNotice[]): void {
  queue = next;
  listeners.forEach((listener) => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The one on screen. */
export const current = (): QueuedNotice | null => queue[0] ?? null;

/** How long the one on screen stays, in ms. While another waits, one with no button stays only until it can have been
 *  read: a second, and 60 ms for each letter. */
export function stay(): number {
  const [n, next] = queue;
  if (!n) return 0;
  return isUndo(n) ? 20_000 : n.action ? 10_000 : next ? Math.min(6_000, 1_000 + 60 * n.text.length) : 6_000;
}

/** `first`: it answers a key press, so it goes before all others. The one on screen comes back after it, whole; an
 *  older answer is dropped. */
export function postNotice(n: Posted): void {
  if (!n.action && queue.some((q) => q.text === n.text)) return;
  const item = { ...n, id: ++lastId };
  if (n.first) return set([item, ...queue.filter((q) => !q.first)]);
  const at = isUndo(item) ? queue.findIndex(isUndo) : -1;
  set(at < 0 ? [...queue, item] : queue.map((q, i) => (i === at ? item : q)));
}

/** Its time is up, it was dismissed, or its action ran. */
export function finishNotice(id: number): void {
  if (queue.some((q) => q.id === id)) set(queue.filter((q) => q.id !== id));
}

/** Takes back a notice that is no longer true, on screen or waiting ("Restoring..." once it is done). */
export function withdrawNotice(text: string): void {
  if (queue.some((q) => q.text === text)) set(queue.filter((q) => q.text !== text));
}

export function clearNotice(): void {
  if (queue.length) set(queue.slice(1));
}

/** A project restored or erased by hand is no longer one an Undo can bring back: its notice loses it, and goes with
 *  the last. */
export function leftRecentlyDeleted(projectId: string): void {
  for (const { action } of queue) {
    const at = action?.restores?.indexOf(projectId) ?? -1;
    if (at >= 0) action!.restores!.splice(at, 1);
  }
  const next = queue.filter((q) => q.action?.restores?.length !== 0);
  if (next.length < queue.length) set(next);
}

/** Removes the notices of an undo step that fail `keep`, on screen or waiting. */
export function dropUndo(keep: (u: UndoFor) => boolean): void {
  const next = queue.filter((q) => !q.undoFor || keep(q.undoFor));
  if (next.length < queue.length) set(next);
}
