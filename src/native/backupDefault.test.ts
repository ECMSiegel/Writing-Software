import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Mac is faked: no folder is made or read anywhere.
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false, invoke }));

import "../settings/registry";
import { createBackupDefault } from "../app/overlays/BackupDefault";
import { SettingRow } from "../settings/SettingRow";
import { backupFolder } from "../settings/defs/backup";
import { hasStoredSetting, readSetting, resetSetting, useStorage, writeSetting } from "../settings/store";
import { setDesktopForTesting } from "../storage";
import { backupError, backupOpenProjectsOnQuit, dailyBackupDue, defaultBackupFolder, quitBackupDue, seedBackupFolder } from "./backup";

const PATH = "/Users/someone/Documents/Writing Software Backups";
const ON = "Backups are on. Dated copies go to Documents > Writing Software Backups. Change or turn this off in Settings > Storage.";

let data: Map<string, string>;
let full = false;
const fakeStorage = (): Storage => ({
  get length() { return data.size; },
  clear: () => data.clear(),
  getItem: (k: string) => data.get(k) ?? null,
  key: (i: number) => [...data.keys()][i] ?? null,
  removeItem: (k: string) => void data.delete(k),
  setItem: (k: string, v: string) => {
    if (full) throw new Error("QuotaExceededError");
    data.set(k, v);
  },
});

const io = (folder: () => Promise<string> = async () => PATH) => ({
  has: () => hasStoredSetting(backupFolder),
  folder: vi.fn(folder),
  write: (path: string) => writeSetting(backupFolder, path),
});

beforeEach(() => {
  data = new Map();
  full = false;
  useStorage(fakeStorage());
  invoke.mockReset();
});
afterEach(() => {
  setDesktopForTesting(false);
  useStorage(null);
});

describe("a stored backup folder", () => {
  it("is told apart from never chosen, also when it is turned off", () => {
    expect(hasStoredSetting(backupFolder)).toBe(false);
    writeSetting(backupFolder, "");
    expect(hasStoredSetting(backupFolder)).toBe(true);
    resetSetting(backupFolder);
    expect(hasStoredSetting(backupFolder)).toBe(false);
  });
});

describe("seeding the default backup folder", () => {
  it("seeds once", async () => {
    const first = io();
    expect(await seedBackupFolder(first)).toBe(PATH);
    expect(readSetting(backupFolder)).toBe(PATH);
    const second = io();
    expect(await seedBackupFolder(second)).toBeNull();
    expect(second.folder).not.toHaveBeenCalled();
  });

  it("skips a stored \"\" (turned off) without asking the Mac for a folder", async () => {
    writeSetting(backupFolder, "");
    const seed = io();
    expect(await seedBackupFolder(seed)).toBeNull();
    expect(seed.folder).not.toHaveBeenCalled();
    expect(readSetting(backupFolder)).toBe("");
  });

  it("does not write over a folder chosen while the Mac was still being asked", async () => {
    const seed = io(async () => {
      writeSetting(backupFolder, "/Chosen meanwhile");
      return PATH;
    });
    expect(await seedBackupFolder(seed)).toBeNull();
    expect(readSetting(backupFolder)).toBe("/Chosen meanwhile");
  });

  it("does nothing in a browser", async () => {
    const seed = io(defaultBackupFolder);
    expect(await seedBackupFolder(seed)).toBeNull();
    expect(hasStoredSetting(backupFolder)).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("seeds again after the setting is reset", async () => {
    await seedBackupFolder(io());
    writeSetting(backupFolder, "");
    resetSetting(backupFolder);
    expect(await seedBackupFolder(io())).toBe(PATH);
  });

  it("writes nothing when the folder is refused", async () => {
    await expect(seedBackupFolder(io(async () => { throw "Operation not permitted"; }))).rejects.toBe("Operation not permitted");
    expect(hasStoredSetting(backupFolder)).toBe(false);
  });

  it("does not report a folder that could not be stored", async () => {
    full = true;
    await expect(seedBackupFolder(io())).rejects.toThrow("The setting could not be saved.");
  });
});

describe("at launch", () => {
  it("turns backups on through the Mac and says so once", async () => {
    setDesktopForTesting(true);
    invoke.mockResolvedValue(PATH);
    const notify = vi.fn();
    const start = createBackupDefault();
    await Promise.all([start(notify), start(notify)]);
    expect(invoke.mock.calls).toEqual([["default_backup_folder"]]);
    expect(readSetting(backupFolder)).toBe(PATH);
    expect(notify.mock.calls).toEqual([[ON]]);
  });

  it("says once why it could not, with the Mac's own words, and writes nothing", async () => {
    setDesktopForTesting(true);
    invoke.mockRejectedValue("Operation not permitted (os error 1)");
    const notify = vi.fn();
    const start = createBackupDefault();
    await start(notify);
    await start(notify);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(hasStoredSetting(backupFolder)).toBe(false);
    expect(notify.mock.calls).toEqual([["Backups could not be turned on: Operation not permitted (os error 1)"]]);
  });

  it("with a store that takes no write, says so and puts no folder to use", async () => {
    setDesktopForTesting(true);
    invoke.mockResolvedValue(PATH);
    full = true;
    const notify = vi.fn();
    await createBackupDefault()(notify);
    expect(notify.mock.calls).toEqual([["Backups could not be turned on: The setting could not be saved."]]);
    expect(readSetting(backupFolder)).toBe("");
  });

  it("says nothing to a writer who turned backups off", async () => {
    setDesktopForTesting(true);
    writeSetting(backupFolder, "");
    const notify = vi.fn();
    await createBackupDefault()(notify);
    expect(invoke).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(readSetting(backupFolder)).toBe("");
  });

  it("does nothing and says nothing in a browser", async () => {
    const notify = vi.fn();
    await createBackupDefault()(notify);
    expect(invoke).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(hasStoredSetting(backupFolder)).toBe(false);
  });
});

describe("the daily copy", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const at = (ms: number) => ({ updatedAt: new Date(ms).toISOString() });
  const copy = (ms: number, revision?: number | null) =>
    ({ path: "/Backups/Essay", madeAt: new Date(ms).toISOString(), ...(revision === undefined ? {} : { revision }) });

  it("is made for a project that has none", () => {
    expect(dailyBackupDue(at(now - 9 * DAY), [], now)).toBe(true);
    expect(dailyBackupDue({ ...at(now - 9 * DAY), revision: 1 }, [], now)).toBe(true);
  });

  it("is not made of a day-old copy of an unchanged project", () => {
    expect(dailyBackupDue(at(now - 3 * DAY), [copy(now - 2 * DAY)], now)).toBe(false);
    expect(dailyBackupDue(at(now - 2 * DAY), [copy(now - 2 * DAY)], now)).toBe(false);
    // The Mac's marker drops the fraction of a second, so an edit already in the copy can look newer than it.
    expect(dailyBackupDue({ ...at(now - 2 * DAY + 900), revision: 4 }, [copy(now - 2 * DAY, 4)], now)).toBe(false);
  });

  it("is made a day later when the project changed since the newest backup", () => {
    expect(dailyBackupDue(at(now - 60_000), [copy(now - DAY)], now)).toBe(true);
    expect(dailyBackupDue(at(now - 60_000), [copy(now - DAY + 1)], now)).toBe(false);
    expect(dailyBackupDue({ ...at(now - 60_000), revision: 5 }, [copy(now - DAY + 1, 4)], now)).toBe(false);
  });

  it("is made when an edit was typed just before a copy and saved just after it", () => {
    // Typed at 11:59:59.900; the copy read revision 4 from the disk and is dated 12:00:00; revision 5 was saved next.
    const project = { updatedAt: "2026-12-20T11:59:59.900Z", revision: 5 };
    const made = [copy(Date.parse("2026-12-19T12:00:00.000Z"), null), copy(Date.parse("2026-12-20T12:00:00.000Z"), 4)];
    expect(dailyBackupDue(project, made, Date.parse("2026-12-21T11:59:59.999Z"))).toBe(false);
    expect(dailyBackupDue(project, made, Date.parse("2026-12-21T12:00:00.000Z"))).toBe(true);
    expect(dailyBackupDue(project, made, Date.parse("2027-02-18T12:00:00.000Z"))).toBe(true);
  });

  it("reads the revision of the last of two copies made in the same second", () => {
    const project = { ...at(now - 3 * DAY), revision: 4 };
    expect(dailyBackupDue(project, [copy(now - 2 * DAY, null), copy(now - 2 * DAY, 4)], now)).toBe(false);
  });

  it("is made again when the newest copy cannot be read", () => {
    expect(dailyBackupDue({ ...at(now - 3 * DAY), revision: 4 }, [copy(now - 2 * DAY, null)], now)).toBe(true);
  });

  it("counts a missing or unreadable edit time as changed", () => {
    expect(dailyBackupDue({}, [copy(now - 2 * DAY)], now)).toBe(true);
    expect(dailyBackupDue({ updatedAt: "not a date" }, [copy(now - 2 * DAY)], now)).toBe(true);
  });
});

describe("the copy at quit", () => {
  // Typed at 11:59:59.900, saved just after a copy that is dated 12:00:00 and holds the edit before it.
  const edited = "2026-12-20T11:59:59.900Z";
  const inCopy = "2026-12-20T11:58:00.000Z";
  const made = Date.parse("2026-12-20T12:00:00.000Z");
  const quitAt = Date.parse("2026-12-20T13:00:00.000Z");

  it("is made of an edit typed just before a copy and saved just after it", async () => {
    const run = async (updatedAt?: string | null) => {
      const copied: string[] = [];
      await backupOpenProjectsOnQuit([{ id: "a", title: "A" }], "/Backups", 10, quitAt, {
        editTimes: async () => ({ a: edited }),
        listBackups: async () => [
          { path: "/Backups/old", madeAt: "2026-12-19T12:00:00Z", revision: null, updatedAt: null },
          { path: "/Backups/new", madeAt: "2026-12-20T12:00:00Z", revision: 4, updatedAt },
        ],
        backupNow: async (id) => { copied.push(id); return id; },
      });
      return copied;
    };
    expect(await run(inCopy)).toEqual(["a"]);
    expect(await run(edited)).toEqual([]);
    // A copy that cannot be read is replaced.
    expect(await run(null)).toEqual(["a"]);
  });

  it("still waits an hour, and goes by the clock where a listing says no more", () => {
    expect(quitBackupDue({ updatedAt: edited }, made, quitAt - 1, inCopy)).toBe(false);
    expect(quitBackupDue({ updatedAt: edited }, made, quitAt)).toBe(false);
    expect(quitBackupDue({ updatedAt: undefined }, made, quitAt, inCopy)).toBe(true);
  });
});

describe("choosing after the Mac refuses Documents", () => {
  const row = () => renderToStaticMarkup(createElement(SettingRow, { def: backupFolder }));

  it("offers Turn off until it is stored, then offers Reset", async () => {
    setDesktopForTesting(true);
    invoke.mockRejectedValue("Operation not permitted");
    await createBackupDefault()(vi.fn());
    expect(row()).toContain(">Turn off<");
    expect(row()).toContain("Will try at next launch");
    writeSetting(backupFolder, "");
    expect(row()).not.toContain(">Turn off<");
    expect(row()).not.toMatch(/settings-reset" disabled/);
    await createBackupDefault()(vi.fn());
    expect(invoke).toHaveBeenCalledTimes(1);
    resetSetting(backupFolder);
    expect(row()).toMatch(/settings-reset" disabled/);
    expect(row()).toContain(">Turn off<");
  });

  it("does not offer a retry in a browser", () => {
    expect(row()).not.toContain(">Turn off<");
    expect(row()).not.toContain("Will try at next launch");
  });

  it("ignores a late refusal when a choice was made in the meantime", async () => {
    setDesktopForTesting(true);
    invoke.mockRejectedValue("Operation not permitted");
    const notify = vi.fn();
    const start = createBackupDefault()(notify);
    writeSetting(backupFolder, "");
    await start;
    expect(notify).not.toHaveBeenCalled();
  });

  it("always supplies a reason, even for an empty rejection", () => {
    for (const error of ["", "  ", new Error(), null]) {
      expect(backupError(error)).toBe("That did not work.");
    }
    expect(backupError("The backup folder could not be made: Operation not permitted (os error 1)"))
      .toBe("Operation not permitted (os error 1)");
  });
});
