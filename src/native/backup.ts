import { invoke } from "@tauri-apps/api/core";
import { desktop, storage } from "../storage";

export type BackupItem = { path: string; madeAt: string };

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
  let made = new Date();
  let path = `${folder.replace(/\/+$/, "")}/${safeTitle(title)} (${id.slice(0, 8)})/${dateFolder(made)}`;
  for (let minute = 0; preview.some((item) => item.path === path) && minute < 24 * 60; minute += 1) {
    made = new Date(made.getTime() + 60_000);
    path = `${folder.replace(/\/+$/, "")}/${safeTitle(title)} (${id.slice(0, 8)})/${dateFolder(made)}`;
  }
  if (preview.some((item) => item.path === path)) throw new Error("No unused backup minute is available today.");
  const madeAt = made.toISOString();
  preview.push({ id, folder, path, madeAt });
  const own = preview.filter((item) => item.id === id && item.folder === folder).sort((a, b) => a.madeAt.localeCompare(b.madeAt));
  for (const old of own.slice(0, Math.max(0, own.length - keep))) {
    const index = preview.indexOf(old);
    if (index >= 0) preview.splice(index, 1);
  }
  return path;
}
export async function listBackups(id: string, folder: string): Promise<BackupItem[]> {
  if (desktop) return invoke<BackupItem[]>("list_backups", { id, folder });
  return preview
    .filter((b) => b.id === id && b.folder === folder)
    .map(({ path, madeAt }) => ({ path, madeAt }));
}

const HOUR = 60 * 60 * 1000;
// Under the 8 second watchdog in quit.rs, with room for the flush and the finish_quit mirror pass.
export const QUIT_BACKUP_LIMIT_MS = 3_000;

// Quitting backs a project up only when it changed since its newest backup, and that backup is over an hour old.
// A project with no backup yet counts as changed. A missing or unreadable edit time counts as changed.
export function quitBackupDue(project: { updatedAt?: string }, latestBackupAt: number | undefined, now: number): boolean {
  if (latestBackupAt === undefined) return true;
  if (now - latestBackupAt < HOUR) return false;
  const updated = project.updatedAt === undefined ? NaN : Date.parse(project.updatedAt);
  return Number.isNaN(updated) || updated > latestBackupAt;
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
        const backups = await io.listBackups(project.id, folder);
        const times = backups.map((item) => Date.parse(item.madeAt)).filter((time) => !Number.isNaN(time));
        const latest = times.length ? Math.max(...times) : undefined;
        if (!quitBackupDue({ updatedAt: edits[project.id] }, latest, now)) continue;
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
