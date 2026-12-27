import { invoke } from "@tauri-apps/api/core";
import { desktop, storage } from "../storage";
import { home } from "../storeHomes/home";

/** `revision` and `updatedAt` are those inside the newest copy; null when unreadable, missing in the browser preview. */
export type BackupItem = { path: string; madeAt: string; revision?: number | null; updatedAt?: string | null };

// Browser preview stand-in: remembers the backups it "made" in memory.
const preview: (BackupItem & { id: string; folder: string })[] = [];

function safeTitle(title: string): string {
  const safe = title.replace(/[\\/:\u0000-\u001f]/g, " ").replace(/[. ]+$/g, "").trim();
  return safe || "Untitled";
}

function dateFolder(date: Date): string {
  const two = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}${two(date.getMinutes())}`;
}

export async function backupNow(id: string, folder: string, keep = 10, title = "Project"): Promise<string> {
  if (![5, 10, 30].includes(keep)) throw new Error("Choose to keep 5, 10 or 30 backups.");
  if (desktop) return invoke<string>("backup_now", { id, folder, keep });
  if (home().kind === "web") throw new Error("Backups to a folder need the Mac app. Save a copy of the project instead.");
  let made = new Date();
  let path = `${folder.replace(/\/+$/, "")}/${safeTitle(title)} (${id.slice(0, 8)})/${dateFolder(made)}`;
  while (preview.some((item) => item.path === path)) {
    made = new Date(made.getTime() + 60_000);
    path = `${folder.replace(/\/+$/, "")}/${safeTitle(title)} (${id.slice(0, 8)})/${dateFolder(made)}`;
  }
  const madeAt = made.toISOString();
  preview.push({ id, folder, path, madeAt });
  const own = preview.filter((item) => item.id === id && item.folder === folder).sort((a, b) => a.madeAt.localeCompare(b.madeAt));
  for (const old of own.slice(0, Math.max(0, own.length - keep))) {
    preview.splice(preview.indexOf(old), 1);
  }
  return path;
}
export async function listBackups(id: string, folder: string): Promise<BackupItem[]> {
  if (desktop) return invoke<BackupItem[]>("list_backups", { id, folder });
  if (home().kind === "web") return [];
  return preview
    .filter((b) => b.id === id && b.folder === folder)
    .map(({ path, madeAt }) => ({ path, madeAt }));
}

/** The Mac makes Documents > Writing Software Backups and answers where; a browser has no such folder. */
export async function defaultBackupFolder(): Promise<string> {
  return desktop ? invoke<string>("default_backup_folder") : "";
}

/**
 * Gives a writer who never chose a backup folder the default one; null when there was nothing to do.
 * A stored "" is a choice (turned off), so the Mac is not even asked for a folder then.
 */
export async function seedBackupFolder(io: {
  has: () => boolean;
  folder: () => Promise<string>;
  write: (path: string) => boolean;
}): Promise<string | null> {
  if (io.has()) return null;
  const path = await io.folder();
  // Asked again: the writer can have chosen one while the Mac's question about Documents was open.
  if (!path || io.has()) return null;
  // A full or blocked storage keeps it only until the app closes, and "Backups are on" must not be said then.
  if (!io.write(path)) throw new Error("The setting could not be saved.");
  return path;
}

/** Why a backup call failed. The Mac's commands reject with a plain sentence, not an Error. */
export const backupError = (error: unknown): string =>
  (typeof error === "string" ? error : error instanceof Error ? error.message : "")
    .trim().replace(/^The backup folder could not be made:\s*/, "") || "That did not work.";

/** The project went to Recently deleted under a running copy (MOVED_AWAY in backup.rs): nothing the writer needs to hear. */
export const movedAway = (error: unknown): boolean => backupError(error).startsWith("This project was moved while its backup");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// Then finish_quit waits up to 4 seconds more for a running backup (QUIT_WAIT in backup.rs): 7 of the 8 seconds the
// watchdog in quit.rs allows, which leaves room for the flush and the mirror pass.
export const QUIT_BACKUP_LIMIT_MS = 3_000;

// Quitting backs a project up only when it changed since its newest backup, and that backup is over an hour old.
// A project with no backup yet counts as changed. A missing or unreadable edit time counts as changed.
// `copied` is the edit time inside that backup. With it no clock is compared: an edit saved just after the copy counts.
export function quitBackupDue(project: { updatedAt?: string }, latestBackupAt: number | undefined, now: number, copied?: string | null): boolean {
  if (latestBackupAt === undefined) return true;
  if (now - latestBackupAt < HOUR) return false;
  return copied === undefined ? changedSince(project, latestBackupAt) : copied !== project.updatedAt;
}

/** The newest backup and when it was made; the last of two made in the same second, as the Mac's listing has it. */
export function newestBackup(backups: BackupItem[]): { at: number; item: BackupItem } | undefined {
  let newest: { at: number; item: BackupItem } | undefined;
  for (const item of backups) {
    const at = Date.parse(item.madeAt);
    if (!Number.isNaN(at) && (!newest || at >= newest.at)) newest = { at, item };
  }
  return newest;
}

function changedSince(project: { updatedAt?: string }, time: number): boolean {
  const updated = project.updatedAt === undefined ? NaN : Date.parse(project.updatedAt);
  return Number.isNaN(updated) || updated > time;
}

// The daily copy of an open project: it has none, or its newest one is a day old and holds another revision than
// the project has now. Clock times cannot tell: a copy made just before an edit was saved is newer than that edit.
// They are only used where a listing gives no revision (the browser preview).
export function dailyBackupDue(project: { updatedAt?: string; revision?: number }, backups: BackupItem[], now: number): boolean {
  const latest = newestBackup(backups);
  if (!latest) return true;
  if (now - latest.at < DAY) return false;
  const copied = latest.item.revision;
  return copied === undefined || project.revision === undefined ? changedSince(project, latest.at) : copied !== project.revision;
}

// Resolves when the work settles or after the limit, whichever comes first. Never rejects.
export function settleWithin(work: Promise<unknown>, limitMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, limitMs);
    work.then(
      () => { clearTimeout(timer); resolve(); },
      () => { clearTimeout(timer); resolve(); },
    );
  });
}

// The native calls and the fresh edit times, injectable so the tests can fake them.
export type QuitBackupIo = {
  editTimes: () => Promise<Record<string, string | undefined>>;
  listBackups: typeof listBackups;
  backupNow: typeof backupNow;
};

const realQuitBackupIo: QuitBackupIo = {
  editTimes: async () => Object.fromEntries((await storage.list()).projects.map((p) => [p.id, p.updatedAt])),
  listBackups,
  backupNow,
};

// Called from the quit path after the save flush succeeds. Reads the edit times fresh (after the flush),
// backs up each project in turn, and stops starting new ones once the limit has passed. A failure is
// logged and skipped so it never stops quit or the other projects.
export async function backupOpenProjectsOnQuit(
  openProjects: { id: string; title: string }[],
  folder: string,
  keep = 10,
  now = Date.now(),
  io: QuitBackupIo = realQuitBackupIo,
): Promise<void> {
  if (!folder) return;
  let stopped = false;
  const work = (async () => {
    const edits = await io.editTimes().catch(() => ({} as Record<string, string | undefined>));
    for (const project of openProjects) {
      if (stopped) break;
      try {
        const latest = newestBackup(await io.listBackups(project.id, folder));
        if (!quitBackupDue({ updatedAt: edits[project.id] }, latest?.at, now, latest?.item.updatedAt)) continue;
        if (stopped) break;
        await io.backupNow(project.id, folder, keep, project.title);
      } catch (error) {
        console.warn(`Backup on quit failed for ${project.title}:`, error);
      }
    }
  })();
  await settleWithin(work, QUIT_BACKUP_LIMIT_MS);
  // A backup that is already running still finishes; no new one starts after this point.
  stopped = true;
}
