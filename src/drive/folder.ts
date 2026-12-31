/**
 * The folder in Drive the projects are saved in: one choice for the account, kept as a mark on the folder itself, so
 * that another computer follows it. Choosing marks the new folder before it unmarks the old one, and then moves the
 * project files over. The move is owed (`from`) until none is left, also over a reload, and changes no file's writing.
 */
import { type Drive, DriveError, FOLDER_NAME, type Marked } from "./driveApi";
import type { Clock } from "./sync";

export type FolderState = {
  /** A folder can be chosen: Google's chooser is there. */
  chooser?: boolean;
  /** The name of the folder the projects are saved in. */
  name?: string;
  /** Drive could not be asked for it. */
  unread?: boolean;
  /** Google's chooser is open. */
  choosing?: boolean;
  /** Projects still to be moved there. */
  moving?: number;
  /** A move has stopped and is still owed. */
  owed?: boolean;
  /** Why the last choice or move did not get through. */
  failed?: string;
};

export const BLOCKED_FOLDER = "The browser blocked the folder window. Allow pop-ups for this page, then try again.";
const FOLDER = "application/vnd.google-apps.folder";
/** Before the id of a folder that refused: the move that is owed goes back out of it; out of any, with a star. */
const BACK = "back:";
const ANY = "*";
type Placed = { id: string; parents?: string[]; modifiedTime: string };
const notAllowed = (to: string) => `Google Drive did not allow writing into “${to}”.`;
const refusal = (to: string, from: string) => `${notAllowed(to)} Your projects are still saved in “${from}”.`;
const isRefusal = (e: unknown) => e instanceof DriveError && (e.kind === "other" || e.kind === "gone");

export function folderKeeper(drive: Drive, clock: Clock, say: (state: FolderState) => void, chooser?: boolean) {
  let state: FolderState = { chooser };
  /** Google's chooser was opened here: only then is its answer taken. */
  let asked = false;
  let unwatch: (() => void) | undefined;
  const tell = (next: FolderState) => say((state = { ...state, ...next }));
  /** One thing at a time. */
  let last: Promise<unknown> = Promise.resolve();
  const queue = (work: () => Promise<void>) => (last = last.then(work)) as Promise<void>;

  const mark = (id: string, appProperties: Record<string, string | null>) =>
    drive.details(id, "fields=id", { appProperties });
  const unmark = (id: string) => mark(id, { ws: null, at: null, from: null, then: null });
  const parentsOf = async (id: string) => (await drive.details<{ parents?: string[] }>(id, "fields=parents")).parents ?? [];

  /** False: another computer has moved it on meanwhile, so that it is asked first which folder is chosen now. */
  async function move(f: Placed, to: string): Promise<boolean> {
    try {
      await drive.move(f, to);
      return true;
    } catch (e) {
      if (!isRefusal(e)) throw e;
      let now: string[];
      try {
        now = await parentsOf(f.id);
      } catch (e) {
        // Deleted meanwhile: nothing is owed for it.
        if (e instanceof DriveError && e.kind === "gone") return true;
        throw e;
      }
      if (now.includes(to)) return true;
      // It is where it was: the folder refused, also when that was said as "not found".
      if (now.join() === (f.parents ?? []).join()) throw e;
      return false;
    }
  }

  /**
   * A folder refused: the one before is the folder again, and what had moved is owed to it. Marked before the other is
   * unmarked, so that no new folder is made in between.
   */
  async function back(folder: Marked): Promise<void> {
    const { from = "", then } = folder.appProperties;
    const at = String(Number(folder.appProperties.at) + 1);
    let old: Marked | null = null;
    try {
      const { name, trashed } = await drive.details<{ name: string; trashed?: boolean }>(from, "fields=name,trashed");
      if (!trashed) {
        old = { id: from, name, appProperties: { at, from: then ?? BACK + folder.id } };
        await mark(from, { ws: "folder", ...old.appProperties });
      }
    } catch (e) {
      if (!isRefusal(e)) throw e;
      old = null;
    }
    // The later time says which is the folder, should this not get through.
    await unmark(folder.id).catch((e) => {
      if (!old) throw e;
    });
    if (old) return carry(old, folder.name);
    tell({ name: FOLDER_NAME, moving: undefined, owed: false, failed: refusal(folder.name, FOLDER_NAME) });
  }

  /** Moves what is owed to the folder. `refused`: the name of the one it comes back from. */
  async function carry(folder: Marked, refused?: string): Promise<void> {
    const to = folder.id;
    const { at = "0", from = "" } = folder.appProperties;
    // On the way back only what had moved is moved; what cannot be stays where it is.
    const only = from.startsWith(BACK) ? from.slice(BACK.length) : null;
    const done = new Set<string>();
    const again = new Set<string>();
    tell({ name: folder.name, failed: undefined });
    try {
      for (;;) {
        const [latest] = await drive.folders();
        // Chosen later, on another computer: that one is the folder, and what was moved here goes there.
        if (latest && latest.id !== to && Number(latest.appProperties.at ?? 0) > Number(at)) {
          await unmark(to).catch(() => {});
          return await carry(latest);
        }
        // Listed again after each round: one can have been sent to the old folder meanwhile.
        const left = (await drive.placed()).filter((f) =>
          !done.has(f.id) && !f.parents?.includes(to) && (!only || only === ANY || f.parents?.includes(only)));
        if (!left.length) break;
        for (const [i, f] of left.entries()) {
          tell({ moving: left.length - i });
          try {
            if (!(await move(f, to))) {
              // Once more after a new look. Then it is left: Drive's list can be behind for a while.
              if (again.has(f.id)) done.add(f.id);
              again.add(f.id);
              break;
            }
          } catch (e) {
            if (!only || !isRefusal(e)) throw e;
          }
          done.add(f.id);
        }
      }
      await mark(to, { from: null, then: null });
      tell({ moving: undefined, owed: false, failed: refused && refusal(refused, folder.name) });
    } catch (e) {
      const { moving } = state;
      if (isRefusal(e) && !only) {
        try {
          return await back(folder);
        } catch {
          return tell({ moving: undefined, owed: true, failed: `${notAllowed(folder.name)} Google Drive could not be reached to go back.` });
        }
      }
      const count = moving === undefined ? "" : moving === 1 ? " 1 project is left." : ` ${moving} projects are left.`;
      tell({ moving: undefined, owed: true,
        failed: `${refused ? `${notAllowed(refused)} ` : ""}The move ${only ? "back " : ""}to “${folder.name}” stopped.${count}` });
    }
  }

  async function look(): Promise<void> {
    try {
      const [folder] = await drive.folders();
      tell({ name: folder?.name ?? FOLDER_NAME, unread: false });
      if (folder?.appProperties.from) await carry(folder);
      else if (state.owed) tell({ owed: false, failed: undefined });
    } catch {
      // It is looked at again: at the next start, with the connection back, and when Settings shows the folder.
      if (state.name === undefined) tell({ unread: true });
    }
  }

  async function choose(id: string): Promise<void> {
    tell({ failed: undefined });
    let before: Marked[] = [];
    let name = "that folder";
    try {
      before = await drive.folders();
      // What the window said of it is not believed.
      const found = await drive.details<{ name: string; mimeType: string; trashed?: boolean; capabilities?: { canAddChildren?: boolean } }>(
        id, "fields=name,mimeType,trashed,capabilities/canAddChildren");
      if (found.mimeType !== FOLDER || found.trashed) return tell({ failed: "That is not a folder that can be used." });
      name = found.name;
      if (found.capabilities?.canAddChildren === false) return tell({ failed: refusal(name, before[0]?.name ?? FOLDER_NAME) });
      const old = before[0];
      if (old?.id === id) return look();
      const at = String(Math.max(clock.now(), Number(old?.appProperties.at ?? 0) + 1));
      // "-": there was no folder; projects can be somewhere all the same.
      const from = old?.id ?? "-";
      const owed = old?.appProperties.from;
      const then = owed && (owed.startsWith(BACK) ? BACK + ANY : owed);
      await mark(id, { ws: "folder", at, from, then: then ?? null });
      // Should one of these not get through, the later time still says which is the folder.
      for (const other of before) if (other.id !== id) await unmark(other.id).catch(() => {});
      tell({ name, owed: false });
      await carry({ id, name, appProperties: { at, from, then } });
    } catch (e) {
      tell({ failed: isRefusal(e) ? refusal(name, before[0]?.name ?? FOLDER_NAME)
        : "Google Drive could not be reached; the folder is as it was." });
    }
  }

  /** A window closed by hand says nothing. */
  function watch(popup: { readonly closed: boolean }): void {
    if (!state.choosing) return;
    unwatch = popup.closed
      ? clock.after(1_000, () => void (state.choosing && tell({ choosing: false })))
      : clock.after(500, () => watch(popup));
  }

  return {
    /** Reads the folder's name, and goes on with a move that is owed. */
    look: () => queue(look),
    /** The folder picked in Google's window. */
    choose: (id: string) => queue(() => choose(id)),
    /** Google's window, opened at the press; null: it could not be, and `why`. */
    opened(popup: { readonly closed: boolean } | null, why = BLOCKED_FOLDER): void {
      if (!popup) return tell({ failed: why });
      unwatch?.();
      asked = true;
      tell({ choosing: true, failed: undefined });
      watch(popup);
    },
    /** What that window said. Without an id it was cancelled; Drive confirms an id before anything is believed. */
    answered(id: unknown): void {
      if (!asked) return;
      asked = false;
      unwatch?.();
      tell({ choosing: false });
      if (typeof id === "string" && id) void queue(() => choose(id));
    },
    stop: () => unwatch?.(),
  };
}
