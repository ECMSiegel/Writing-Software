import { emptyLibrary, parseLibrary, type LibraryState } from "./folders";
import { placeDuplicate } from "./duplicatePlacement";

export const PLACE_DUPLICATE_EVENT = "pw:library-place-duplicate";
export type PlaceDuplicateDetail = { originalId: string; copyId: string; handled: boolean; placed: boolean };

type LibraryStorage = { readLibrary(): Promise<unknown>; writeLibrary(state: LibraryState): Promise<void> };

/**
 * The Projects page's library state and its one-at-a-time write queue (used by useLibrary).
 * Never writes a file it could not read: until `load` succeeds, `update` does nothing.
 */
export class LibraryStore {
  current: LibraryState = emptyLibrary;
  private writable = false;
  private writes: Promise<void> = Promise.resolve();
  /** The store has not had `current`: its write is under way, or failed. */
  private unsaved = false;

  constructor(
    private storage: LibraryStorage,
    private hooks: { onState(state: LibraryState): void; onError(message: string): void },
  ) {}

  /** True when the file was read (and so may be written). */
  async load(): Promise<boolean> {
    try {
      // parseLibrary throws for a library of an unknown version: that is a read error too.
      this.current = parseLibrary(await this.storage.readLibrary());
      this.writable = true;
      this.hooks.onState(this.current);
      return true;
    } catch {
      this.hooks.onError("Folders could not be loaded.");
      return false;
    }
  }

  update(fn: (s: LibraryState) => LibraryState): boolean {
    if (!this.writable) return false;
    const next = fn(this.current);
    if (next === this.current) return true;
    this.current = next;
    this.hooks.onState(next);
    this.write(next);
    return true;
  }

  /** The page is being put away: what the store has not had is written again. */
  again(): void {
    if (this.unsaved) this.write(this.current);
  }

  private write(next: LibraryState): void {
    this.unsaved = true;
    // One write at a time, in order, so an older state never lands after a newer one.
    this.writes = this.writes
      .then(() => this.storage.writeLibrary(next))
      .then(() => { this.unsaved = next !== this.current; })
      .catch((e) => {
        // The web version's refusal says why, and what to do. Refused, it is not tried again.
        if (e?.name === "LibraryRefused") this.unsaved = false;
        this.hooks.onError(e?.name === "LibraryRefused" ? e.message : "Folders could not be saved.");
      });
  }

  /** The Duplicate action's request. Synchronous: sets the flags before returning. */
  handlePlaceDuplicate(detail: PlaceDuplicateDetail): void {
    if (detail.handled) return; // another page already took it: exactly one places it
    detail.handled = true;
    detail.placed = this.update((s) => placeDuplicate(s, detail.originalId, detail.copyId));
  }
}

/**
 * Called by the Duplicate action once the project copy exists. Asks the open Projects page to place
 * it through its own write queue; only when no page answers does it read and write the file itself
 * (a library that cannot be read is never written over). Returns false when the copy stays at the
 * top level because the library could not be read or written.
 */
export async function placeCopy(
  storage: LibraryStorage,
  originalId: string,
  copyId: string,
  target: EventTarget = window,
): Promise<boolean> {
  const detail: PlaceDuplicateDetail = { originalId, copyId, handled: false, placed: false };
  target.dispatchEvent(new CustomEvent(PLACE_DUPLICATE_EVENT, { detail }));
  if (detail.handled) return detail.placed;
  try {
    const library = parseLibrary(await storage.readLibrary());
    await storage.writeLibrary(placeDuplicate(library, originalId, copyId));
    return true;
  } catch {
    return false;
  }
}
