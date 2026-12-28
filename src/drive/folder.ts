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
const refusal = (to: string, from: string) =>
  `Google Drive did not allow writing into “${to}”. Your projects are still saved in “${from}”.`;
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
  const unmark = (id: string) => mark(id, { ws: null, at: null, from: null });
  const parentsOf = async (id: string) => (await drive.details<{ parents?: string[] }>(id, "fields=parents")).parents ?? [];

  /** Into `to`. The file keeps its date: a move is no change of the writing. */
  async function move(f: { id: string; parents?: string[]; modifiedTime: string }, to: string): Promise<void> {
    const query = `addParents=${encodeURIComponent(to)}&removeParents=${encodeURIComponent((f.parents ?? []).join(","))}&fields=id`;
    try {
      await drive.details(f.id, query, { modifiedTime: f.modifiedTime });
    } catch (e) {
      // Deleted meanwhile, or moved by another computer: nothing is owed for it.
      if (!isRefusal(e) || ((e as DriveError).kind !== "gone" && !(await parentsOf(f.id)).includes(to))) throw e;
    }
  }

  /** A folder refused: the one before is the folder again, and what had moved goes back. */
  async function back(folder: Marked): Promise<string> {
    const { from = "" } = folder.appProperties;
    let name = FOLDER_NAME;
    let old = false;
    try {
      name = (await drive.details<{ name: string }>(from, "fields=name")).name;
      // Marked before the other is unmarked, so that no new folder is made in between.
      await mark(from, { ws: "folder", at: String(Number(folder.appProperties.at) + 1) });
      old = true;
    } catch (e) {
      if (!isRefusal(e)) throw e;
    }
    await unmark(folder.id);
    if (old)
      for (const f of await drive.placed())
        if (f.parents?.includes(folder.id)) await move(f, from).catch(() => {});
    return name;
  }

  async function carry(folder: Marked): Promise<void> {
    const to = folder.id;
    const done = new Set<string>();
    tell({ failed: undefined });
    try {
      for (;;) {
        // Listed again after each round: one can have been sent to the old folder meanwhile.
        const left = (await drive.placed()).filter((f) => !done.has(f.id) && !f.parents?.includes(to));
        if (!left.length) break;
        for (const [i, f] of left.entries()) {
          tell({ moving: left.length - i });
          await move(f, to);
          done.add(f.id);
        }
      }
      await mark(to, { from: null });
      tell({ moving: undefined, owed: false, failed: undefined });
    } catch (e) {
      if (isRefusal(e)) {
        const name = await back(folder);
        return tell({ name, moving: undefined, owed: false, failed: refusal(folder.name, name) });
      }
      const left = state.moving;
      const count = left === undefined ? "" : left === 1 ? " 1 project is left." : ` ${left} projects are left.`;
      tell({ moving: undefined, owed: true, failed: `The move to “${folder.name}” stopped.${count}` });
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
      await mark(id, { ws: "folder", at, from });
      // Should one of these not get through, the later time still says which is the folder.
      for (const other of before) if (other.id !== id) await unmark(other.id).catch(() => {});
      tell({ name, owed: false });
      await carry({ id, name, appProperties: { at, from } });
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
    /** Google's window, opened at the press; null: the browser blocked it. */
    opened(popup: { readonly closed: boolean } | null): void {
      if (!popup) return tell({ failed: BLOCKED_FOLDER });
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
