import { saveEverything } from "../app/saveGate";
import { appStorage } from "../app/sessionState";
import { collectJournal, strayEntries } from "../recoveryCopy";
import { home } from "../storeHomes/home";
import { isNoRoom } from "../storeHomes/web/idb";

/** The steps of moving a project to the Trash, in the only safe order. Nothing is set aside unless the save worked,
 *  but for a browser with no room left (below). */
export type TrashSteps = {
  /** Writes every pending edit to disk. If it fails, nothing is trashed. */
  flush: () => Promise<void>;
  snapshot: (id: string, name: string) => Promise<unknown>;
  /** Sets the folder aside with its date; false means it moved but the date was not saved. */
  setAside: (id: string) => Promise<boolean>;
  /** Runs only after the folder was set aside: journal, last project, tabs. */
  afterSetAside: () => void;
};

/**
 * With no room left in a browser, the save and the safety version cannot be written, and the move is one of the two
 * steps that make room: it sets a mark and erases nothing. It then goes on without them, but never for a project with
 * writing that is not stored, in the queue or in a recovery journal.
 */
async function mayGoWithout(id: string, error: unknown): Promise<boolean> {
  if (!isNoRoom(error) || home().kind !== "web") return false;
  const all = await saveEverything();
  if (!all.saved && all.unsaved.includes(id)) return false;
  return !(collectJournal(appStorage(), id) ?? strayEntries(appStorage(), id));
}

export async function trashInOrder(id: string, steps: TrashSteps): Promise<boolean> {
  try {
    await steps.flush();
    await steps.snapshot(id, "Before moving to Recently deleted");
  } catch (error) {
    if (!(await mayGoWithout(id, error))) throw error;
  }
  const dateRecorded = await steps.setAside(id);
  steps.afterSetAside();
  return dateRecorded;
}
