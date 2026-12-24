import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import {
  clearJournalIfUnchanged,
  collectJournal,
  copyOfStored,
  holdInJournal,
  JournalChanged,
  journalUnchanged,
  NoRoomToHold,
  ReadBackMismatch,
  strayEntries,
} from "./recoveryCopy";
import { type Change, entryKey, journalKey, recover, RecoveryConflict, sameStored } from "./save-queue";
import { entry, newProject, type Project, validateProject } from "./model";
import { setDesktopForTesting, storage } from "./storage";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => false), invoke: vi.fn() }));
const mocked = vi.mocked(invoke);

/** Like the real one, Object.keys() gives the stored keys and nothing else. `log` names every write and removal. */
function memoryStorage(log: string[] = []): Storage {
  const data: Record<string, string> = {};
  return Object.defineProperties(data, {
    getItem: { value: (k: string) => data[k] ?? null, configurable: true },
    setItem: { value: (k: string, v: string) => void (log.push("set " + k), (data[k] = String(v))), configurable: true },
    removeItem: { value: (k: string) => void (log.push("remove " + k), delete data[k]), configurable: true },
  }) as unknown as Storage;
}
const contents = (s: Storage) => ({ ...(s as unknown as Record<string, string>) });
const doctor = (s: Storage, member: "getItem" | "setItem", value: unknown) => Object.defineProperty(s, member, { value, configurable: true });
const full = () => {
  throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
};

const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
/** Its entries have no `origin`, as an older project's do. */
function essay(): Project {
  const p = newProject("Essay");
  p.entries[0].content = body("First words.");
  const second = { ...entry("section", "Second"), content: body("Second words.") };
  const entries = [...p.entries, second].map(({ origin: _none, ...e }) => e) as Project["entries"];
  return { ...p, revision: 5, order: [...p.order, second.id], entries };
}
const reworded = (p: Project, text: string, revision = p.revision): Project => ({
  ...p,
  revision,
  entries: p.entries.map((e, i) => (i ? e : { ...e, content: body(text), text })),
});
/** As the Rust store answers: every entry has `origin`, null when it had none, and its keys come in another order. */
const fromMac = (p: Project): Project => {
  const { entries, ...rest } = structuredClone(p);
  return { entries: entries.map(({ id, ...e }) => ({ ...e, origin: e.origin ?? null, id })), ...rest } as unknown as Project;
};

beforeEach(() => {
  mocked.mockReset();
  setDesktopForTesting(false);
  vi.stubGlobal("localStorage", memoryStorage());
});
afterEach(() => {
  setDesktopForTesting(false);
  vi.unstubAllGlobals();
});

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const header = journalKey(ID);
const [one, two, stray] = ["one", "two", "stray"].map((e) => entryKey(ID, e));
function brokenJournal(log: string[] = []) {
  const s = memoryStorage(log);
  s.setItem(header, "{broken");
  s.setItem(one, "not json either");
  s.setItem(two, '{"updatedAt":"2026-12-01T10:00:00.000Z"}');
  s.setItem(stray, "named by no header");
  s.setItem(entryKey("another-project", "one"), "someone else's");
  s.setItem("folio.lastProject", ID);
  log.length = 0;
  return s;
}

describe("a raw copy of the journal", () => {
  it("holds the header and every entry as they are, though nothing parses, stray entries included", () => {
    expect(collectJournal(brokenJournal(), ID, "2026-12-22T10:00:00.000Z")).toEqual({
      format: "personal-word-recovery-copy",
      version: 1,
      of: "journal",
      projectId: ID,
      keptAt: "2026-12-22T10:00:00.000Z",
      key: header,
      header: "{broken",
      entries: { [one]: "not json either", [two]: '{"updatedAt":"2026-12-01T10:00:00.000Z"}', [stray]: "named by no header" },
    });
  });

  it("is null without a header", () => {
    const s = brokenJournal();
    s.removeItem(header);
    expect(collectJournal(s, ID)).toBeNull();
  });

  it("of entries without a header has an empty header; there is none beside a header or without entries", () => {
    const log: string[] = [];
    const s = brokenJournal(log);
    expect(strayEntries(s, ID)).toBeNull();
    s.removeItem(header);
    const copy = strayEntries(s, ID)!;
    expect(copy).toMatchObject({ of: "journal", key: header, header: "", entries: { [one]: "not json either", [stray]: "named by no header" } });
    s.setItem(header, "written since");
    expect(clearJournalIfUnchanged(s, copy)).toBe(false);
    s.removeItem(header);
    expect(clearJournalIfUnchanged(s, copy)).toBe(true);
    expect(strayEntries(s, ID)).toBeNull();
    expect(Object.keys(contents(s))).toContain(entryKey("another-project", "one"));
  });

  it("of the saved copy holds the whole project, and never counts as the journal", () => {
    const p = essay();
    const copy = copyOfStored(p);
    expect(copy).toMatchObject({ of: "saved copy", projectId: p.id, entries: {} });
    expect(JSON.parse(copy.header)).toEqual(p);
    const s = memoryStorage();
    s.setItem(journalKey(p.id), copy.header);
    expect(clearJournalIfUnchanged(s, copy)).toBe(false);
    expect(s.getItem(journalKey(p.id))).toBe(copy.header);
  });
});

describe("clearing the journal", () => {
  it("removes exactly the copy's keys, the header first", () => {
    const log: string[] = [];
    const s = brokenJournal(log);
    expect(clearJournalIfUnchanged(s, collectJournal(s, ID)!)).toBe(true);
    expect(log[0]).toBe("remove " + header);
    expect(log.slice(1).sort()).toEqual([one, two, stray].map((k) => "remove " + k).sort());
    expect(Object.keys(contents(s)).sort()).toEqual([entryKey("another-project", "one"), "folio.lastProject"].sort());
  });

  it.each<[string, (s: Storage) => void]>([
    ["the header text changed", (s) => s.setItem(header, "{broken again")],
    ["an entry text changed", (s) => s.setItem(one, "typed since")],
    ["a new entry appeared", (s) => s.setItem(entryKey(ID, "three"), "new")],
    ["an entry of the copy is gone", (s) => s.removeItem(two)],
    ["the header is gone", (s) => s.removeItem(header)],
  ])("removes nothing when %s", (_what, change) => {
    const log: string[] = [];
    const s = brokenJournal(log);
    const copy = collectJournal(s, ID)!;
    change(s);
    log.length = 0;
    const before = contents(s);
    expect(journalUnchanged(s, copy)).toBe(false);
    expect(clearJournalIfUnchanged(s, copy)).toBe(false);
    expect(log).toEqual([]);
    expect(contents(s)).toEqual(before);
  });
});

describe("holding the winner in the journal", () => {
  /** A journal with one changed section, as the save queue writes it. */
  function journalOf(p: Project, log: string[] = []) {
    const s = memoryStorage(log);
    const { entries, ...rest } = p;
    s.setItem(entryKey(p.id, entries[0].id), JSON.stringify(entries[0]));
    s.setItem(journalKey(p.id), JSON.stringify({ ...rest, entryIds: entries.map((e) => e.id), journaled: [entries[0].id] }));
    log.length = 0;
    return s;
  }

  it("leaves a journal that recover reads as the winner, and putBack restores the exact old text", () => {
    const saved = essay();
    const s = journalOf(reworded(saved, "Journal words."));
    const before = contents(s);
    const winner = reworded(saved, "Chosen words.", 6);
    const { held, putBack } = holdInJournal(s, collectJournal(s, saved.id), winner);
    expect(recover(saved, s)).toEqual(winner);
    expect(recover(null, s, saved.id)).toEqual(winner);
    expect(journalUnchanged(s, held)).toBe(true);
    putBack();
    expect(contents(s)).toEqual(before);
  });

  it("with no journal before, putBack leaves none", () => {
    const winner = essay();
    const s = memoryStorage();
    const { putBack } = holdInJournal(s, null, winner);
    expect(recover(null, s, winner.id)).toEqual(winner);
    putBack();
    expect(contents(s)).toEqual({});
  });

  it("putBack leaves a journal that was written after it", () => {
    const winner = essay();
    const s = memoryStorage();
    const { putBack } = holdInJournal(s, null, winner);
    s.setItem(journalKey(winner.id), "newer");
    putBack();
    expect(s.getItem(journalKey(winner.id))).toBe("newer");
  });

  it("entries without a header: refused unless they are given, and putBack leaves them without one", () => {
    const winner = essay();
    const s = memoryStorage();
    const left = entryKey(winner.id, "old");
    s.setItem(left, "left by a crash");
    expect(() => holdInJournal(s, null, winner)).toThrow(JournalChanged);
    expect(contents(s)).toEqual({ [left]: "left by a crash" });
    const { putBack } = holdInJournal(s, strayEntries(s, winner.id), winner);
    expect(recover(null, s, winner.id)).toEqual(winner);
    putBack();
    expect(contents(s)).toEqual({ [left]: "left by a crash" });
  });

  it("throws JournalChanged and writes nothing on a journal nobody was shown", () => {
    const p = essay();
    const log: string[] = [];
    const s = journalOf(p, log);
    const seen = collectJournal(s, p.id)!;
    expect(() => holdInJournal(s, null, p)).toThrow(JournalChanged);
    expect(() => holdInJournal(s, seen, { ...p, id: ID })).toThrow(JournalChanged);
    s.setItem(entryKey(p.id, p.entries[0].id), "typed since");
    log.length = 0;
    expect(() => holdInJournal(s, seen, p)).toThrow(JournalChanged);
    expect(log).toEqual([]);
  });

  it("changes nothing when there is no room", () => {
    const p = essay();
    const s = journalOf(p);
    const before = contents(s);
    doctor(s, "setItem", full);
    const hold = () => holdInJournal(s, collectJournal(s, p.id), p);
    expect(hold).toThrow(NoRoomToHold);
    expect(hold).toThrow("There is not enough room to keep the chosen copy safe.");
    expect(contents(s)).toEqual(before);
  });
});

describe("the same as what was sent", () => {
  it("ignores key order and null against missing, and tells one changed word apart", () => {
    const p = essay();
    const back = fromMac(p);
    expect(p.entries[0]).not.toHaveProperty("origin");
    expect(back.entries[0].origin).toBeNull();
    expect(Object.keys(back)).not.toEqual(Object.keys(p));
    expect(sameStored(p, back)).toBe(true);
    expect(sameStored(p, fromMac(reworded(p, "First word.")))).toBe(false);
    expect(sameStored(p, { ...back, order: [...back.order].reverse() })).toBe(false);
    expect(sameStored(p, { ...back, extra: 0 })).toBe(false);
    expect(sameStored({ list: [null] }, { list: [] })).toBe(false);
  });

  it("recover gives the saved copy for a journal that differs only so, and still asks about a changed word", () => {
    const p = essay();
    const s = memoryStorage();
    s.setItem(journalKey(p.id), JSON.stringify(p));
    const saved = fromMac(p);
    expect(recover(saved, s)).toBe(saved);
    expect(() => recover(fromMac(reworded(p, "Other words.")), s)).toThrow(RecoveryConflict);
  });
});

describe("storage.keepRecoveryCopy", () => {
  it("in the preview answers the key that holds the copy, a new one each time", async () => {
    const copy = collectJournal(brokenJournal(), ID)!;
    const keys = [await storage.keepRecoveryCopy(copy), await storage.keepRecoveryCopy(copy)];
    expect(new Set(keys).size).toBe(2);
    expect(Object.keys(contents(localStorage)).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect(key.startsWith(`folio.preview.recovery-aside.${ID}.`)).toBe(true);
      expect(JSON.parse(localStorage.getItem(key)!)).toEqual(copy);
    }
    expect((await storage.list()).projects).toEqual([]);
  });

  it("in the preview throws and stores nothing when there is no room", async () => {
    doctor(localStorage, "setItem", full);
    await expect(storage.keepRecoveryCopy(collectJournal(brokenJournal(), ID)!)).rejects.toThrow("quota");
    expect(contents(localStorage)).toEqual({});
  });

  it("in the preview throws and takes its own key away when it reads back differently", async () => {
    localStorage.setItem("folio.preview.recovery-aside.earlier", "stays");
    const get = localStorage.getItem.bind(localStorage);
    doctor(localStorage, "getItem", (k: string) => get(k)?.slice(1) ?? null);
    await expect(storage.keepRecoveryCopy(collectJournal(brokenJournal(), ID)!)).rejects.toThrow("did not read back");
    expect(contents(localStorage)).toEqual({ "folio.preview.recovery-aside.earlier": "stays" });
  });

  it("on the Mac hands the whole copy to the store and passes its refusal on", async () => {
    setDesktopForTesting(true);
    const copy = collectJournal(brokenJournal(), ID)!;
    mocked.mockResolvedValueOnce("/projects/recovery-set-aside/copy.json");
    expect(await storage.keepRecoveryCopy(copy)).toBe("/projects/recovery-set-aside/copy.json");
    expect(mocked.mock.calls).toEqual([["keep_recovery_copy", { id: ID, copy: JSON.stringify(copy) }]]);
    mocked.mockRejectedValueOnce("This recovery copy is too large to keep.");
    await expect(storage.keepRecoveryCopy(copy)).rejects.toBe("This recovery copy is too large to keep.");
  });
});

describe("storage.commitWinner", () => {
  /** The Mac store, answering `after` to the read that follows the save. */
  function mac(after: (sent: Project) => unknown, winner: Project) {
    setDesktopForTesting(true);
    const calls: string[] = [];
    let change: Change | undefined;
    mocked.mockImplementation(async (cmd: string, args?: unknown) => {
      calls.push(cmd);
      if (cmd === "save_changes") change = (args as { change: Change }).change;
      if (cmd === "read_project") return after(winner);
      return undefined;
    });
    return { calls, change: () => change! };
  }

  it("on the Mac sends the next revision, its base and only the changed entries, and answers the plain read", async () => {
    const saved = essay();
    const winner = reworded(saved, "Chosen words.", 6);
    const store = mac(fromMac, winner);
    expect(await storage.commitWinner(saved, winner)).toEqual(fromMac(winner));
    expect(store.calls).toEqual(["save_changes", "read_project"]);
    expect(store.change().header.revision).toBe(6);
    expect(store.change().baseRevision).toBe(5);
    expect(store.change().entries).toEqual([winner.entries[0]]);
  });

  it("in the preview the saved revision goes to history", async () => {
    const saved = essay();
    localStorage.setItem("folio.preview.project." + saved.id, JSON.stringify(saved));
    const winner = reworded(saved, "Chosen words.", 6);
    expect(await storage.commitWinner(saved, winner)).toEqual(winner);
    expect(await storage.load(saved.id)).toEqual(winner);
    expect(await storage.version(saved.id, "5", true)).toEqual(saved);
  });

  it("refuses before writing: a wrong revision, another project, or a copy that is not valid", async () => {
    const saved = essay();
    const store = mac(fromMac, saved);
    for (const revision of [4, 5, 7])
      await expect(storage.commitWinner(saved, reworded(saved, "Chosen words.", revision))).rejects.toThrow("nothing was saved");
    await expect(storage.commitWinner(saved, { ...saved, id: ID, revision: 6 })).rejects.toThrow("nothing was saved");
    await expect(storage.commitWinner(saved, { ...saved, title: " ", revision: 6 })).rejects.toThrow("not a valid");
    expect(store.calls).toEqual([]);
  });

  it("passes a failed save on as it is and reads nothing", async () => {
    setDesktopForTesting(true);
    mocked.mockRejectedValue("database is locked");
    const saved = essay();
    await expect(storage.commitWinner(saved, reworded(saved, "Chosen words.", 6))).rejects.toBe("database is locked");
    expect(mocked.mock.calls.map((c) => c[0])).toEqual(["save_changes"]);
  });

  it.each<[string, (sent: Project) => unknown]>([
    ["a valid project one word off", (sent) => fromMac(reworded(sent, "Chosen word."))],
    ["the old revision", (sent) => fromMac({ ...sent, revision: 5 })],
    ["no project", () => null],
    ["a project that is not valid", (sent) => ({ ...sent, title: " " })],
    ["an error", () => Promise.reject("database is locked")],
  ])("throws ReadBackMismatch when the store gives back %s", async (_what, after) => {
    const saved = essay();
    const winner = reworded(saved, "Chosen words.", 6);
    mac(after, winner);
    await expect(storage.commitWinner(saved, winner)).rejects.toBeInstanceOf(ReadBackMismatch);
  });

  it("an unsafe font value in a section nobody touched is not a mismatch", async () => {
    const stored = essay();
    stored.entries[1].content = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Second words.", marks: [{ type: "textFormat", attrs: { fontFamily: "a;b", fontSize: null } }] }] }],
    };
    localStorage.setItem("folio.preview.project." + stored.id, JSON.stringify(stored));
    const { project: saved } = await storage.open(stored.id);
    const winner = reworded(saved, "Chosen words.", 6);
    expect(sameStored(await storage.commitWinner(saved, winner), winner)).toBe(true);
  });

  it("on the Mac, where only changed entries are written, an unsafe font still stored is not a mismatch", async () => {
    const raw = essay();
    const unsafe = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Second words.", marks: [{ type: "textFormat", attrs: { fontFamily: "a;b", fontSize: null } }] }] }],
    };
    raw.entries[1].content = structuredClone(unsafe);
    const saved = structuredClone(raw);
    validateProject(saved); // what the app holds: cleaned, as every open leaves it
    const winner = reworded(saved, "Chosen words.", 6);
    // The read that follows gives the untouched section back as it was stored before.
    mac((sent) => {
      const back = fromMac(sent);
      back.entries[1] = { ...back.entries[1], content: structuredClone(unsafe) };
      return back;
    }, winner);
    expect(sameStored(await storage.commitWinner(saved, winner), winner)).toBe(true);
  });
});
