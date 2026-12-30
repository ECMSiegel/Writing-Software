// What the save queue said last. Only what shows it is told: the top bar every change, App an error alone, so a save
// does not draw the whole window again. Plain TypeScript. A listener sets state of its own, as App's was set, and not
// useSyncExternalStore: that draws at once, and with it whatever waits, the change just typed included.
import type { SaveStatus } from "../save-queue";

const SAVED: SaveStatus = { state: "saved" };
let status = SAVED;
const listeners = new Set<() => void>();

export const saveStatusNow = (): SaveStatus => status;
/** The error; everything that is none is one and the same "saved". */
export const errorAlone = (s: SaveStatus): SaveStatus => (s.state === "error" ? s : SAVED);

export function setSaveStatus(next: SaveStatus): void {
  if (next.state === status.state && next.message === status.message) return;
  status = next;
  listeners.forEach((listener) => listener());
}

/** Tells the status now and each time what `seen` makes of it changes. The answer stops that. */
export function onSaveStatus(tell: (s: SaveStatus) => void, seen = (s: SaveStatus) => s): () => void {
  let told: SaveStatus | undefined;
  const listener = () => {
    const next = seen(status);
    if (next !== told) tell((told = next));
  };
  listener();
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
