import { afterEach, describe, expect, it, vi } from "vitest";
import { BackupFailureBackoff } from "../app/overlays/BackupTimer";
import { backupNow, backupOpenProjectsOnQuit, listBackups, quitBackupDue, settleWithin, QUIT_BACKUP_LIMIT_MS } from "./backup";
import "../settings/registry";
import { allSettings } from "../settings/store";

function localFolderName(date: Date): string {
  const two = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}${two(date.getMinutes())}`;
}

describe("portable project backups", () => {
  afterEach(() => vi.useRealTimers());

  it("writes into a dated project folder and lists the result", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T14:05:00.000Z"));
    const id = `backup-${crypto.randomUUID()}`;
    const madeAt = new Date("2026-12-01T14:05:00.000Z");

    const path = await backupNow(id, "/Backups", 10, "Backup project");
    const backups = await listBackups(id, "/Backups");

    expect(path).toBe(`/Backups/Backup project (${id.slice(0, 8)})/${localFolderName(madeAt)}`);
    expect(backups).toHaveLength(1);
    expect(backups[0].madeAt).toBe("2026-12-01T14:05:00.000Z");
  });

  it("retains only the requested number of this project's backups", async () => {
    vi.useFakeTimers();
    const id = `backup-${crypto.randomUUID()}`;
    for (let day = 1; day <= 6; day += 1) {
      vi.setSystemTime(new Date(`2026-12-0${day}T14:05:00.000Z`));
      await backupNow(id, "/Backups", 5, "Backup project");
    }

    const backups = await listBackups(id, "/Backups");
    expect(backups).toHaveLength(5);
    expect(backups.map(({ madeAt }) => madeAt)).toEqual([
      "2026-12-02T14:05:00.000Z",
      "2026-12-03T14:05:00.000Z",
      "2026-12-04T14:05:00.000Z",
      "2026-12-05T14:05:00.000Z",
      "2026-12-06T14:05:00.000Z",
    ]);
  });

  it("rejects unsupported retention counts in the browser preview", async () => {
    await expect(backupNow(`backup-${crypto.randomUUID()}`, "/Backups", 2, "Backup project"))
      .rejects.toThrow("Choose to keep 5, 10 or 30 backups.");
  });

  it("keeps automatic backups off by default and accepts only supported retention counts", () => {
    const settings = allSettings();
    const folder = settings.find((setting) => setting.id === "backup.folder");
    const keep = settings.find((setting) => setting.id === "backup.keep");
    expect(folder?.default).toBe("");
    expect(keep?.default).toBe(10);
    expect(keep?.parse(5)).toBe(5);
    expect(keep?.parse(10)).toBe(10);
    expect(keep?.parse(30)).toBe(30);
    expect(keep?.parse(3)).toBeUndefined();
  });
});

describe("automatic backup failure backoff", () => {
  it("suppresses a failed project for a day, then permits one retry", () => {
    const backoff = new BackupFailureBackoff();
    const day = 24 * 60 * 60 * 1000;

    expect(backoff.recordFailure("/Backups", "a", 1_000)).toBe(true);
    expect(backoff.shouldSkip("/Backups", "a", 1_000 + day - 1)).toBe(true);
    expect(backoff.recordFailure("/Backups", "a", 1_000 + day - 2)).toBe(false);
    expect(backoff.shouldSkip("/Other", "a", 1_000 + 1)).toBe(false);
    expect(backoff.shouldSkip("/Backups", "a", 1_000 + day)).toBe(false);
    expect(backoff.recordFailure("/Backups", "a", 1_000 + day)).toBe(true);

    backoff.clear();
    expect(backoff.shouldSkip("/Backups", "a", 1_001)).toBe(false);
  });

  it("does not skip project B in the same folder when project A failed", () => {
    const backoff = new BackupFailureBackoff();
    expect(backoff.recordFailure("/Backups", "a", 1_000)).toBe(true);
    expect(backoff.shouldSkip("/Backups", "a", 2_000)).toBe(true);
    expect(backoff.shouldSkip("/Backups", "b", 2_000)).toBe(false);
    expect(backoff.recordFailure("/Backups", "b", 2_000)).toBe(true);
    backoff.clear("/Backups", "a");
    expect(backoff.shouldSkip("/Backups", "a", 3_000)).toBe(false);
    expect(backoff.shouldSkip("/Backups", "b", 3_000)).toBe(true);
  });
});

describe("backups on quit", () => {
  afterEach(() => vi.useRealTimers());
  const HOUR = 60 * 60 * 1000;
  const now = Date.parse("2026-12-02T12:00:00.000Z");

  // A fake native layer: records each backup and lets a test make one fail or hang.
  function fakeIo(options: {
    edits?: Record<string, string | undefined>;
    backupNow?: (id: string) => Promise<string>;
  }) {
    const made: string[] = [];
    return {
      made,
      io: {
        editTimes: async () => options.edits ?? {},
        listBackups: async () => [],
        backupNow: async (id: string) => {
          if (options.backupNow) return options.backupNow(id);
          made.push(id);
          return id;
        },
      },
    };
  }

  it("backs up a project only when it changed and its last backup is over an hour old", () => {
    const project = { updatedAt: new Date(now - 10 * 60_000).toISOString() };
    expect(quitBackupDue(project, undefined, now)).toBe(true);
    expect(quitBackupDue(project, now - 2 * HOUR, now)).toBe(true);
    expect(quitBackupDue(project, now - 30 * 60_000, now)).toBe(false);
    expect(quitBackupDue({ updatedAt: new Date(now - 3 * HOUR).toISOString() }, now - 2 * HOUR, now)).toBe(false);
    expect(quitBackupDue({ updatedAt: "not a date" }, now - 2 * HOUR, now)).toBe(true);
    expect(quitBackupDue({ updatedAt: undefined }, now - 2 * HOUR, now)).toBe(true);
  });

  it("gives up waiting after the time limit so quit is never held up", async () => {
    vi.useFakeTimers();
    let settled = false;
    const never = new Promise<void>(() => {});
    const waiting = settleWithin(never, QUIT_BACKUP_LIMIT_MS).then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(QUIT_BACKUP_LIMIT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(settled).toBe(true);
  });

  it("the quit limit is 3 seconds so it fits inside the 8 second quit watchdog", () => {
    expect(QUIT_BACKUP_LIMIT_MS).toBe(3000);
  });

  it("when project A's backup fails, project B is still backed up", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { made, io } = fakeIo({
      edits: { a: new Date(now).toISOString(), b: new Date(now).toISOString() },
      backupNow: async (id) => {
        if (id === "a") throw new Error("disk gone");
        made.push(id);
        return id;
      },
    });
    await backupOpenProjectsOnQuit([{ id: "a", title: "A" }, { id: "b", title: "B" }], "/Backups", 10, now, io);
    expect(made).toEqual(["b"]);
  });

  it("a project with no edit time from storage counts as changed", async () => {
    const { made, io } = fakeIo({ edits: {} });
    await backupOpenProjectsOnQuit([{ id: "c", title: "C" }], "/Backups", 10, now, io);
    expect(made).toEqual(["c"]);
  });

  it("resolves at the limit when a backup never settles", async () => {
    vi.useFakeTimers();
    const { io } = fakeIo({
      edits: { a: new Date(now).toISOString() },
      backupNow: () => new Promise<string>(() => {}),
    });
    let resolved = false;
    const run = backupOpenProjectsOnQuit([{ id: "a", title: "A" }], "/Backups", 10, now, io).then(() => { resolved = true; });
    await vi.advanceTimersByTimeAsync(QUIT_BACKUP_LIMIT_MS - 1);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await run;
    expect(resolved).toBe(true);
  });

  it("starts no new backup once the limit has passed", async () => {
    vi.useFakeTimers();
    const { made, io } = fakeIo({
      edits: { a: new Date(now).toISOString(), b: new Date(now).toISOString() },
      backupNow: async (id) => {
        if (id === "a") await new Promise((done) => setTimeout(done, QUIT_BACKUP_LIMIT_MS + 500));
        made.push(id);
        return id;
      },
    });
    const run = backupOpenProjectsOnQuit([{ id: "a", title: "A" }, { id: "b", title: "B" }], "/Backups", 10, now, io);
    await vi.advanceTimersByTimeAsync(QUIT_BACKUP_LIMIT_MS + 1000);
    await run;
    expect(made).toEqual(["a"]);
  });

  it("does nothing when no backup folder is set", async () => {
    const { made, io } = fakeIo({});
    await backupOpenProjectsOnQuit([{ id: "off", title: "Off" }], "", 10, now, io);
    expect(made).toEqual([]);
  });
});
