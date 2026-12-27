import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Kept,
  type Steps,
  type Stopped,
  conflictChoice,
  damagedJournalChoice,
  journalCopyFile,
  keepJournalCopy,
  keepStrayEntries,
  keptNotice,
  realSteps,
  recoveryChoice,
  setAsideFromLibrary,
  setJournalAside,
  stoppedChoice,
  trashedJournal,
  trashedNotice,
} from "./recoveryChoices";
import { collectJournal, holdInJournal, JournalChanged, NoRoomToHold } from "../recoveryCopy";
import { DamagedJournal, entryKey, journalKey, RecoveryConflict, SaveQueue } from "../save-queue";
import { entry, newProject, type Project } from "../model";
import { setDesktopForTesting, storage } from "../storage";
import type { ChoiceDialog } from "./ProjectDialogs";
import { NO_ROOM } from "../storeHomes/web/idb";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => false), invoke: vi.fn() }));

/** The app stops here: from now on nothing reads or writes. */
class Crash extends Error {}

type Fault = "" | "crash before" | "crash after" | "fail";
/** What the store can do to the project's own key: nothing, keep another project, or answer one read wrong. */
type Store = "" | "write does not land" | "another project is stored" | "one read back is wrong" | "write fails";

/**
 * One memory `localStorage`, the preview home's and the journal's alike. It counts writes, and the `at`-th write can
 * crash the app (before or after it happens) or fail on its own.
 */
function rig() {
  const data: Record<string, string> = {};
  const m = { writes: 0, at: 0, how: "" as Fault, dead: false, store: "" as Store, wrongRead: "", log: [] as string[] };
  const alive = () => {
    if (m.dead) throw new Crash("the app has stopped");
  };
  const write = (run: () => void) => {
    alive();
    const mine = ++m.writes === m.at;
    if (mine && m.how === "crash before") {
      m.dead = true;
      alive();
    }
    if (mine && m.how === "fail") throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    run();
    if (mine && m.how === "crash after") {
      m.dead = true;
      alive();
    }
  };
  const isProject = (k: string) => k === "folio.preview.project." + ID;
  const storage = Object.defineProperties(data, {
    getItem: {
      value: (k: string) => {
        alive();
        if (isProject(k) && m.wrongRead) {
          const wrong = m.wrongRead;
          m.wrongRead = "";
          return wrong;
        }
        return data[k] ?? null;
      },
    },
    setItem: {
      value: (k: string, v: string) =>
        write(() => {
          m.log.push("set " + k);
          if (isProject(k) && m.store === "write fails") {
            m.store = "";
            throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
          }
          if (isProject(k) && m.store === "write does not land") {
            m.store = "";
            return;
          }
          if (isProject(k) && m.store === "another project is stored") {
            m.store = "";
            data[k] = JSON.stringify(otherThan(JSON.parse(v) as Project));
            return;
          }
          if (isProject(k) && m.store === "one read back is wrong") {
            m.store = "";
            m.wrongRead = JSON.stringify(otherThan(JSON.parse(v) as Project));
          }
          data[k] = String(v);
        }),
    },
    removeItem: {
      value: (k: string) =>
        write(() => {
          m.log.push("remove " + k);
          delete data[k];
        }),
    },
  }) as unknown as Storage;
  return { storage, data, m };
}
type Rig = ReturnType<typeof rig>;

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const paragraph = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

/** Two sections, a footnote and a comment; `tag` marks the words, the footnote and the comment as one writing. */
function writing(base: Project, tag: "SAVED" | "JOURNAL" | "OTHER"): Project {
  return {
    ...base,
    entries: base.entries.map((e, i) => (i ? e : { ...e, content: paragraph(tag + "WORD"), text: tag + "WORD" })),
    research: { ...base.research!, footnotes: [{ id: "f1", text: tag + "NOTE" } as never] },
    annotations: [
      { id: "c1", entryId: base.entries[0].id, quote: "", text: tag + "COMMENT", resolved: false, createdAt: base.createdAt, kind: "comment" },
    ],
  };
}
const otherThan = (p: Project): Project => writing(p, "OTHER");

function essay(): Project {
  const p = newProject("Essay");
  const second = { ...entry("section", "Second"), content: paragraph("SECONDSECTION"), text: "SECONDSECTION" };
  return writing({ ...p, id: ID, revision: 5, order: [...p.order, second.id], entries: [...p.entries, second] }, "SAVED");
}

/** Which writing a project holds: one of them whole, or a mixture. */
function held(p: Project): "SAVED" | "JOURNAL" | "OTHER" | "mixed" {
  const text = JSON.stringify([p.entries[0].content, p.research?.footnotes, p.annotations]);
  const found = (["SAVED", "JOURNAL", "OTHER"] as const).filter((t) => ["WORD", "NOTE", "COMMENT"].some((k) => text.includes(t + k)));
  const all = found.length === 1 && ["WORD", "NOTE", "COMMENT"].every((k) => text.includes(found[0] + k));
  return all ? found[0] : "mixed";
}

type Kind = "conflict" | "damaged";

/** A saved project, and the journal beside it: the same revision with other writing, or one that cannot be read. */
function world(kind: Kind, r: Rig = rig()) {
  vi.stubGlobal("localStorage", r.storage);
  const saved = essay();
  const other = writing(saved, "JOURNAL");
  r.data["folio.preview.project." + ID] = JSON.stringify(saved);
  const { entries, ...rest } = other;
  const ids = entries.map((e) => e.id);
  const header = kind === "conflict" ? { ...rest, entryIds: ids, journaled: [ids[0]] } : { ...rest, updatedAt: "2031-03-04T12:00:00.000Z", entryIds: [...ids, "gone"], journaled: [ids[0], "gone"] };
  r.data[journalKey(ID)] = JSON.stringify(header);
  r.data[entryKey(ID, ids[0])] = JSON.stringify(entries[0]);
  return r;
}

const journalOf = (r: Rig) => Object.fromEntries(Object.entries(r.data).filter(([k]) => k.startsWith("folio.recovery")));
const keptOf = (r: Rig) =>
  Object.keys(r.data)
    .filter((k) => k.startsWith("folio.preview.recovery-aside."))
    .map((k) => JSON.parse(r.data[k]) as { of: string; header: string; entries: Record<string, string> });
const storedProject = (r: Rig) => JSON.parse(r.data["folio.preview.project." + ID]) as Project;

type Ran = { opened: Project | null; notice?: string; stopped: Stopped | null; downloads: string[] };

/** App's open up to the question, then one of its buttons pressed. */
async function ask(r: Rig, before?: Stopped, hooked?: (s: Steps) => Steps, leave = async () => {}) {
  const ran: Ran = { opened: null, stopped: null, downloads: [] };
  const queue = new SaveQueue((c) => storage.save(c), r.storage, () => {});
  const { project: saved, refusal } = await storage.open(ID);
  const callbacks = {
    journal: r.storage,
    before,
    download: (name: string) => void ran.downloads.push(name),
    opened: async (result: { project: Project; notice: { text: string } }) => {
      await leave();
      ran.opened = result.project;
      ran.notice = result.notice.text;
    },
    stopped: (s: Stopped) => void (ran.stopped = s),
  };
  let dialog: ChoiceDialog | null = null;
  try {
    queue.open(ID, saved);
  } catch (e) {
    if (!hooked) dialog = recoveryChoice(e, { ...callbacks, saved, disk: saved, refusal });
    else {
      const shown = { journal: collectJournal(r.storage, ID)!, saved };
      const steps = hooked(realSteps({ saved, refusal, journal: r.storage }));
      if (e instanceof RecoveryConflict) dialog = conflictChoice({ ...callbacks, shown, steps, disk: e.disk, copy: e.journal });
      else if (e instanceof DamagedJournal) dialog = damagedJournalChoice({ ...callbacks, shown, steps, disk: saved, damaged: e });
    }
  }
  const press = async (label: string) => {
    await dialog!.actions.find((a) => a.label === label)!.run();
    return ran;
  };
  return { dialog, press, ran };
}

/** A new app over the same storage. "asks" is the question again; otherwise what opens, saved as App then saves it. */
async function coldStart(r: Rig): Promise<{ asks: boolean; project: Project | null }> {
  r.m.dead = false;
  r.m.at = 0;
  r.m.store = "";
  r.m.wrongRead = "";
  const queue = new SaveQueue((c) => storage.save(c), r.storage, () => {});
  const { project: saved } = await storage.open(ID);
  let project: Project;
  try {
    project = queue.open(ID, saved)!;
  } catch (e) {
    if (e instanceof RecoveryConflict || e instanceof DamagedJournal) return { asks: true, project: null };
    throw e;
  }
  if (project !== saved) {
    queue.enqueue(project);
    await queue.flush();
  }
  return { asks: false, project };
}

/** Every word, footnote and comment of both copies is still somewhere: stored, journaled, kept or in history. */
function nothingLost(r: Rig) {
  const all = JSON.stringify(r.data);
  for (const tag of ["SAVED", "JOURNAL"])
    for (const what of ["WORD", "NOTE", "COMMENT"]) expect(all, tag + what + " is nowhere").toContain(tag + what);
}

const choices: [Kind, string, "SAVED" | "JOURNAL"][] = [
  ["conflict", "Keep disk copy", "SAVED"],
  ["conflict", "Keep journal copy", "JOURNAL"],
  ["damaged", "Set aside and open", "SAVED"],
];

beforeEach(() => setDesktopForTesting(false));
afterEach(() => vi.unstubAllGlobals());

describe("a choice with nothing going wrong", () => {
  it.each(choices)("%s: %s opens that copy, keeps both and removes the journal", async (kind, label, chosen) => {
    const r = world(kind);
    const before = storedProject(r);
    const journal = journalOf(r);
    const { press } = await ask(r);
    const ran = await press(label);
    expect(ran.stopped).toBeNull();
    expect(held(ran.opened!)).toBe(chosen);
    expect(journalOf(r)).toEqual({});
    const kept = keptOf(r);
    expect(kept).toHaveLength(2);
    expect(kept.find((c) => c.of === "journal")).toMatchObject({ header: journal[journalKey(ID)] });
    expect(JSON.parse(kept.find((c) => c.of === "saved copy")!.header)).toEqual(before);
    // Keeping the saved copy writes nothing to the store; the journal's copy is the next revision.
    if (chosen === "SAVED") expect(storedProject(r)).toEqual(before);
    else expect(storedProject(r).revision).toBe(before.revision + 1);
    nothingLost(r);
    expect(held((await coldStart(r)).project!)).toBe(chosen);
  });

  it("the journal is removed header first, after both copies are kept and read back", async () => {
    const r = world("conflict");
    const { press } = await ask(r);
    r.m.log.length = 0;
    await press("Keep journal copy");
    const at = (start: string) => r.m.log.findIndex((line) => line.startsWith(start));
    expect(r.m.log.filter((line) => line.startsWith("set folio.preview.recovery-aside."))).toHaveLength(2);
    expect(at("set folio.preview.recovery-aside.")).toBeLessThan(at("set " + journalKey(ID)));
    expect(at("set " + journalKey(ID))).toBeLessThan(at("set folio.preview.project."));
    expect(at("set folio.preview.project.")).toBeLessThan(at("remove " + journalKey(ID)));
    expect(at("remove " + journalKey(ID))).toBeLessThan(at("remove folio.recovery-entry."));
  });
});

// Every write of each choice, in turn: the app dies just before it, dies just after it, or it fails on its own.
describe.each(choices)("%s: %s, with every write broken in turn", (kind, label, chosen) => {
  it.each<Fault>(["crash before", "crash after", "fail"])("%s", async (how) => {
    const clean = world(kind);
    const first = await ask(clean);
    const started = clean.m.writes;
    await first.press(label);
    const writes = clean.m.writes - started;
    expect(writes).toBeGreaterThanOrEqual(3);
    const end = held((await coldStart(clean)).project!);
    for (let n = 1; n <= writes; n++) {
      const where = `${how} write ${n} of ${writes}`;
      const r = world(kind);
      const { press, ran } = await ask(r);
      Object.assign(r.m, { at: r.m.writes + n, how });
      await press(label);
      // A stop opens nothing and says so.
      if (ran.stopped) {
        expect(ran.opened, where).toBeNull();
        expect(ran.stopped.why, where).toMatch(/Nothing was opened\./);
      }
      if (ran.opened) expect(held(ran.opened), where).toBe(chosen);
      r.m.dead = false;
      nothingLost(r);
      const again = await coldStart(r);
      // What opens without asking is the chosen copy or the saved copy, never a third writing.
      if (!again.asks) expect(["SAVED", chosen], where).toContain(held(again.project!));
      else {
        // The same question, answered again, ends as a run with no stop does.
        const second = await ask(r);
        expect((await second.press(label)).opened, where).not.toBeNull();
        expect(held((await coldStart(r)).project!), where).toBe(end);
      }
      nothingLost(r);
    }
  });
});

/** The steps with one of them failing before it does anything, or the app stopping just after it did. */
function hook(r: Rig, step: keyof Steps, nth: number, how: "Failure" | "Crash"): (s: Steps) => Steps {
  return (real) => {
    let calls = 0;
    const wrapped = (run: () => unknown) => {
      const mine = ++calls === nth;
      if (mine && how === "Failure") throw new Error("refused");
      const answer = run();
      const stop = () => {
        r.m.dead = true;
        throw new Crash("the app has stopped");
      };
      if (!mine) return answer;
      return answer instanceof Promise ? answer.then(stop) : stop();
    };
    const inner = real[step] as (...args: unknown[]) => unknown;
    const isAsync = step === "keep" || step === "commit" || step === "settle";
    return {
      ...real,
      [step]: (...args: unknown[]) => {
        if (!isAsync) return wrapped(() => inner(...args));
        return (async () => wrapped(() => inner(...args)))();
      },
    } as Steps;
  };
}

it("F6: a choice that worked, but the project on screen cannot be saved: nothing opens, and it says why and where the copy is", async () => {
  const r = world("conflict");
  const { press, ran } = await ask(r, undefined, undefined, () => Promise.reject(new Error("The disk is full.")));
  await press("Keep journal copy");
  expect(ran.opened).toBeNull();
  expect(ran.stopped!.why).toBe("The disk is full. Nothing was opened.");
  expect(ran.stopped!.kept.map((k) => k.name).sort()).toEqual(["Recovery journal", "Saved copy"]);
  nothingLost(r);
});

describe("Keep journal copy, stopped: what the next opening gives", () => {
  const before = () => JSON.stringify(essay().entries[0].content);
  async function stopped(hooked: ((r: Rig) => (s: Steps) => Steps) | null, store: Store = "") {
    const r = world("conflict");
    const saved = storedProject(r);
    const journal = journalOf(r);
    const { press, ran } = await ask(r, undefined, hooked?.(r) ?? ((s) => s));
    r.m.store = store;
    await press("Keep journal copy");
    r.m.dead = false;
    expect(ran.opened).toBeNull();
    nothingLost(r);
    return { r, ran, saved, journal };
  }

  it.each<[string, keyof Steps, number, "Failure" | "Crash"]>([
    ["before keeping the journal", "keep", 1, "Failure"],
    ["when keeping the saved copy fails", "keep", 2, "Failure"],
    ["while keeping the journal", "keep", 1, "Crash"],
    ["with both kept", "keep", 2, "Crash"],
  ])("%s: the store and the journal are byte for byte, and it asks again", async (_when, step, nth, how) => {
    const { r, saved, journal } = await stopped((r) => hook(r, step, nth, how));
    expect(storedProject(r)).toEqual(saved);
    expect(journalOf(r)).toEqual(journal);
    expect((await coldStart(r)).asks).toBe(true);
  });

  it("the journal holds the winner and the app quits before the write: the winner opens and is saved", async () => {
    const { r, saved } = await stopped((r) => hook(r, "hold", 1, "Crash"));
    expect(storedProject(r)).toEqual(saved);
    const again = await coldStart(r);
    expect(held(again.project!)).toBe("JOURNAL");
    expect(storedProject(r).revision).toBe(saved.revision + 1);
  });

  it("the write fails with an error: the journal is put back and it asks again", async () => {
    const { r, ran, saved, journal } = await stopped(null, "write fails");
    expect(ran.stopped!.why).toBe(`${NO_ROOM} Nothing was opened.`);
    expect(ran.stopped!.kept.map((k) => k.name)).toEqual(["Recovery journal", "Saved copy"]);
    expect(storedProject(r)).toEqual(saved);
    expect(journalOf(r)).toEqual({ ...journal });
    expect((await coldStart(r)).asks).toBe(true);
    expect(JSON.stringify(storedProject(r).entries[0].content)).toBe(before());
  });

  it("the write is reported but did not land: the journal holds the winner, which opens and is saved", async () => {
    const { r, ran, saved } = await stopped(null, "write does not land");
    expect(ran.stopped!.why).toContain("did not read back");
    expect(storedProject(r)).toEqual(saved);
    const again = await coldStart(r);
    expect(held(again.project!)).toBe("JOURNAL");
    expect(held(storedProject(r))).toBe("JOURNAL");
  });

  it("the write landed and the app quits before or after the read-back: the winner opens", async () => {
    const { r } = await stopped((r) => hook(r, "commit", 1, "Crash"));
    expect(held(storedProject(r))).toBe("JOURNAL");
    expect(held((await coldStart(r)).project!)).toBe("JOURNAL");
  });

  it("the store keeps another valid project: it asks, that one beside the winner", async () => {
    const { r, ran } = await stopped(null, "another project is stored");
    expect(ran.stopped!.why).toBe("The saved copy did not read back the same as what was written. Nothing was opened.");
    expect(held(storedProject(r))).toBe("OTHER");
    expect((await coldStart(r)).asks).toBe(true);
    // Answered again, the winner is what is left open.
    const second = await ask(r, ran.stopped!);
    expect(held((await second.press("Keep journal copy")).opened!)).toBe("JOURNAL");
    expect(keptOf(r).length).toBeGreaterThanOrEqual(2);
  });

  it("the read-back is wrong but the store is right: the winner opens", async () => {
    const { r } = await stopped(null, "one read back is wrong");
    expect(held(storedProject(r))).toBe("JOURNAL");
    const again = await coldStart(r);
    expect(held(again.project!)).toBe("JOURNAL");
  });

  it("the journal changed before the clear: nothing is removed, the changed journal is kept and it asks", async () => {
    const changing = (r: Rig) => (real: Steps): Steps => ({
      ...real,
      commit: async (disk, winner) => {
        const stored = await real.commit(disk, winner);
        const typed = writing(winner, "OTHER");
        r.data[journalKey(ID)] = JSON.stringify({ ...typed, revision: winner.revision + 1 });
        return stored;
      },
    });
    const { r, ran } = await stopped(changing);
    expect(ran.stopped!.why).toBe("The recovery journal changed since you were asked. Nothing was opened.");
    expect(ran.stopped!.kept.map((k) => k.name)).toEqual(["Recovery journal", "Saved copy", "Recovery journal"]);
    expect(keptOf(r).some((c) => c.header.includes("OTHERWORD"))).toBe(true);
    // The newer of the two opens.
    expect(held((await coldStart(r)).project!)).toBe("OTHER");
  });

  it("the journal is cleared and the app stops: the winner opens", async () => {
    const { r } = await stopped((r) => hook(r, "clear", 1, "Crash"));
    expect(journalOf(r)).toEqual({});
    expect(held((await coldStart(r)).project!)).toBe("JOURNAL");
  });

  it("a clear that refuses opens nothing, and the next opening still has the winner", async () => {
    const { r, ran } = await stopped(() => (s) => ({ ...s, clear: () => false }));
    expect(ran.stopped!.why).toBe("The recovery journal changed since you were asked. Nothing was opened.");
    expect(held((await coldStart(r)).project!)).toBe("JOURNAL");
  });
});

describe("when the journal has no room for the winner", () => {
  const noRoom = (s: Steps): Steps => ({
    ...s,
    hold: () => {
      throw new NoRoomToHold();
    },
  });

  it("goes on: the winner is stored, read back, and only then is the shown journal removed", async () => {
    const r = world("conflict");
    const { press } = await ask(r, undefined, noRoom);
    r.m.log.length = 0;
    const ran = await press("Keep journal copy");
    expect(ran.stopped).toBeNull();
    expect(held(ran.opened!)).toBe("JOURNAL");
    expect(journalOf(r)).toEqual({});
    expect(r.m.log.findIndex((l) => l.startsWith("set folio.preview.project."))).toBeLessThan(r.m.log.indexOf("remove " + journalKey(ID)));
  });

  it("a failed write leaves the journal as it was", async () => {
    const r = world("conflict");
    const journal = journalOf(r);
    const { press } = await ask(r, undefined, noRoom);
    r.m.store = "write fails";
    const ran = await press("Keep journal copy");
    expect(ran.opened).toBeNull();
    expect(journalOf(r)).toEqual(journal);
    expect((await coldStart(r)).asks).toBe(true);
  });

  it("a store that keeps another project stops this opening; the journal and both kept copies stay", async () => {
    const r = world("conflict");
    const journal = journalOf(r);
    const { press } = await ask(r, undefined, noRoom);
    r.m.store = "another project is stored";
    const ran = await press("Keep journal copy");
    expect(ran.opened).toBeNull();
    expect(ran.stopped!.why).toContain("did not read back");
    expect(journalOf(r)).toEqual(journal);
    expect(keptOf(r)).toHaveLength(2);
    nothingLost(r);
    // The cost accepted: the old journal is now lower than what is stored, so the next opening asks nothing.
    expect(held((await coldStart(r)).project!)).toBe("OTHER");
  });

  it("any other error from the hold still stops", async () => {
    const r = world("conflict");
    const saved = storedProject(r);
    const { press } = await ask(r, undefined, (s) => ({
      ...s,
      hold: () => {
        throw new JournalChanged();
      },
    }));
    const ran = await press("Keep journal copy");
    expect(ran.opened).toBeNull();
    expect(storedProject(r)).toEqual(saved);
  });
});

describe("Keep disk copy and Set aside and open write nothing to the store", () => {
  it.each(choices.filter(([, , chosen]) => chosen === "SAVED"))("%s: %s, stopped before the clear asks again", async (kind, label) => {
    for (const [step, nth, how] of [
      ["keep", 1, "Failure"],
      ["keep", 2, "Failure"],
      ["keep", 2, "Crash"],
      ["clear", 1, "Failure"],
    ] as const) {
      const r = world(kind);
      const saved = storedProject(r);
      const journal = journalOf(r);
      const { press, ran } = await ask(r, undefined, hook(r, step, nth, how));
      await press(label);
      r.m.dead = false;
      expect(ran.opened, step).toBeNull();
      expect(storedProject(r)).toEqual(saved);
      expect(journalOf(r)).toEqual(journal);
      expect((await coldStart(r)).asks, step).toBe(true);
    }
    const r = world(kind);
    const saved = storedProject(r);
    const { press } = await ask(r, undefined, hook(r, "clear", 1, "Crash"));
    await press(label);
    r.m.dead = false;
    expect(journalOf(r)).toEqual({});
    expect(held((await coldStart(r)).project!)).toBe("SAVED");
    expect(storedProject(r)).toEqual(saved);
  });
});

describe("the question itself", () => {
  it.each(choices)("%s: %s on a journal that changed since the dialog writes nothing and asks again with the new text", async (kind, label) => {
    const r = world(kind);
    const { press } = await ask(r);
    const saved = storedProject(r);
    const entryText = Object.keys(journalOf(r))[1];
    r.data[entryText] = r.data[entryText].replace("JOURNALWORD", "TYPEDSINCE");
    r.m.log.length = 0;
    const ran = await press(label);
    expect(ran.opened).toBeNull();
    expect(ran.stopped!.why).toBe("The recovery journal changed since you were asked. Nothing was opened.");
    // The only write is the copy of what the journal holds now.
    expect(r.m.log.map((l) => l.replace(/(recovery-aside\.).*/, "$1"))).toEqual(["set folio.preview.recovery-aside."]);
    expect(ran.stopped!.kept.map((k) => k.name)).toEqual(["Recovery journal"]);
    expect(keptOf(r)[0].entries[entryText]).toContain("TYPEDSINCE");
    expect(storedProject(r)).toEqual(saved);

    const again = await ask(r, ran.stopped!);
    expect(again.dialog!.result).toBe(ran.stopped!.why);
    expect(again.dialog!.list!.map((row) => row.name)).toEqual(["Recovery journal"]);
    expect(again.dialog!.list![0].note).toBe("In this browser's storage");
    expect(again.dialog!.list![0].actions).toEqual([]);
    expect((await again.press(label)).opened).not.toBeNull();
    // Kept before the question was asked again, so it is not kept a second time.
    expect(keptOf(r).filter((c) => c.of === "journal")).toHaveLength(1);
  });

  it("a second press keeps no copy that is already kept and unchanged", async () => {
    const r = world("conflict");
    const first = await ask(r);
    r.m.store = "write fails";
    const stop = (await first.press("Keep journal copy")).stopped!;
    const second = await ask(r, stop);
    r.m.store = "write fails";
    await second.press("Keep journal copy");
    expect(keptOf(r)).toHaveLength(2);
    expect(second.ran.stopped!.kept).toHaveLength(2);
  });

  it("says when each copy was last written, and whether the journal may hold more", async () => {
    const r = world("damaged");
    const { dialog } = await ask(r);
    expect(dialog!.title).toBe("The recovery journal for this project is damaged.");
    expect(dialog!.body).toMatch(/^The saved copy last changed [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} [AP]M\. The recovery journal was last written Mar 4, 2031, \d{1,2}:\d{2} [AP]M\./);
    expect(dialog!.body).toContain(" It may hold writing the saved copy does not. Setting it aside keeps a copy of both first. Nothing is deleted.");
    expect(dialog!.actions.map((a) => [a.label, a.primary ?? false, a.keep])).toEqual([
      ["Export journal", false, true],
      ["Set aside and open", true, true],
    ]);
  });

  it("a journal older than the saved copy, or with no date, is not said to hold more", async () => {
    for (const header of ["{broken", JSON.stringify({ updatedAt: "2001-01-01T00:00:00.000Z", journaled: ["gone"], entryIds: ["gone"] })]) {
      const r = world("damaged");
      r.data[journalKey(ID)] = header;
      delete r.data[Object.keys(journalOf(r))[1]];
      const { dialog } = await ask(r);
      expect(dialog!.body).not.toContain("It may hold writing");
      if (header === "{broken") expect(dialog!.body).toContain("last written -- its date could not be read.");
    }
  });

  it("the conflict's buttons stay in their order, none destructive", async () => {
    const r = world("conflict");
    const { dialog, press } = await ask(r);
    expect(dialog!.body).toContain("Both copies are kept first.");
    // Recover from a project.json file refuses a picture the file only names: a later import is for words only.
    expect(dialog!.body).toContain("Exporting the journal first saves its words as a file, which you can import later if the writing has no pictures.");
    expect(dialog!.actions.map((a) => [a.label, a.primary ?? false, a.keep])).toEqual([
      ["Export journal first", false, true],
      ["Keep disk copy", false, true],
      ["Keep journal copy", true, true],
    ]);
    expect(dialog!.list).toBeUndefined();
    const ran = await press("Export journal first");
    expect(ran.downloads).toEqual(["Essay (recovery journal).json"]);
    expect(ran.stopped).toBeNull();
  });

  it("a stop with nothing left to ask still names every kept copy, each with its place", () => {
    const kept: Kept[] = [{ name: "Recovery journal", where: "/Users/me/journal.json" }, { name: "Saved copy", where: "folio.preview.recovery-aside.x" }];
    const dialog = stoppedChoice({ why: "It did not read back. Nothing was opened.", kept })!;
    expect(dialog.result).toBe("It did not read back. Nothing was opened.");
    expect(dialog.actions).toEqual([]);
    expect(dialog.list!.map(({ name, note, actions }) => [name, note, actions.map((a) => a.label)])).toEqual([
      ["Recovery journal", "/Users/me/journal.json", ["Show in Finder"]],
      ["Saved copy", "In this browser's storage", []],
    ]);
    expect(stoppedChoice({ why: "No.", kept: [] })).toBeNull();
  });

  it("is null for any other error", () => {
    const r = world("conflict");
    expect(
      recoveryChoice(new Error("other"), { saved: essay(), disk: essay(), refusal: undefined, journal: r.storage, download: () => {}, opened: () => {}, stopped: () => {} }),
    ).toBeNull();
  });

  it("the notice names the chosen copy and a path only when there is one", () => {
    expect(keptNotice({ what: "recovery journal", path: null })).toEqual({
      text: "A copy of the recovery journal is kept in this browser's storage.",
    });
    const said = keptNotice({ what: "earlier saved copy", path: "/Users/me/x.json", lead: "Recovered." });
    expect(said.text).toBe("Recovered. A copy of the earlier saved copy is kept in /Users/me/x.json.");
    expect(said.action!.label).toBe("Show in Finder");
  });

  it("the notices after each choice", async () => {
    for (const [kind, label, text] of [
      ["conflict", "Keep disk copy", "A copy of the recovery journal is kept in this browser's storage."],
      ["conflict", "Keep journal copy", "Recovered pending edits from the local journal. A copy of the earlier saved copy is kept in this browser's storage."],
      ["damaged", "Set aside and open", "A copy of the recovery journal is kept in this browser's storage."],
    ] as const) {
      const r = world(kind);
      const { press } = await ask(r);
      expect((await press(label)).notice).toBe(text);
    }
  });

  it("settle acts only when the saved copy's tables need repair", async () => {
    const r = world("conflict");
    const steps = realSteps({ saved: essay(), refusal: undefined, journal: r.storage });
    expect(await steps.settle(essay(), collectJournal(r.storage, ID)!)).toBeNull();
  });

  it("a Mac failure, which is plain text, is said as a sentence", async () => {
    const r = world("conflict");
    const { press } = await ask(r, undefined, (s) => ({ ...s, commit: () => Promise.reject("database is locked") }));
    expect((await press("Keep journal copy")).stopped!.why).toBe("database is locked. Nothing was opened.");
  });
});

describe("a journal whose header is an empty text", () => {
  // Such a journal is called damaged and is kept; it is never "nothing to keep".
  const empty = () => {
    const r = world("damaged");
    r.data[journalKey(ID)] = "";
    return r;
  };
  const damaged = new DamagedJournal(journalKey(ID), "", "empty");

  it("is kept before it is set aside, on the dialog, on the Projects page, for the Trash and when a hold is undone", async () => {
    for (const run of [
      async (r: Rig) => {
        const shown = { journal: collectJournal(r.storage, ID)!, saved: essay() };
        const steps = realSteps({ saved: shown.saved, refusal: undefined, journal: r.storage });
        await setJournalAside({ shown, open: shown.saved, steps, kept: [] });
      },
      async () => void (await setAsideFromLibrary(damaged)),
      async (r: Rig) => {
        const left = trashedJournal(r.storage);
        await left.keep(ID);
        left.clear();
      },
    ]) {
      const r = empty();
      const entries = Object.fromEntries(Object.entries(journalOf(r)).filter(([k]) => k !== journalKey(ID)));
      await run(r);
      expect(keptOf(r).find((c) => c.of === "journal")).toMatchObject({ header: "", entries });
      expect(journalOf(r)).toEqual({});
    }
    const r = empty();
    const before = journalOf(r);
    holdInJournal(r.storage, collectJournal(r.storage, ID)!, essay()).putBack();
    expect(journalOf(r)).toEqual(before);
    expect(journalCopyFile(damaged, r.storage).name).toBe(`${ID} (recovery copy).json`);
  });
});

describe("the Projects page", () => {
  const damaged = (r: Rig, key = journalKey(ID)) => new DamagedJournal(key, r.data[key], "broken");

  it("keeps both copies of a listed project, then removes the journal", async () => {
    const r = world("damaged");
    const saved = storedProject(r);
    const journal = journalOf(r);
    const said = await setAsideFromLibrary(damaged(r));
    expect(said!.text).toBe("A copy of the recovery journal is kept in this browser's storage.");
    expect(journalOf(r)).toEqual({});
    expect(keptOf(r)[0]).toMatchObject({ of: "journal", header: journal[journalKey(ID)] });
    expect(JSON.parse(keptOf(r)[1].header)).toEqual(saved);
    expect(storedProject(r)).toEqual(saved);
  });

  it("keeps only the journal when no project is listed under its name", async () => {
    const r = world("damaged");
    r.data["folio.recovery.corrupt-key"] = "{not json";
    await setAsideFromLibrary(damaged(r, "folio.recovery.corrupt-key"));
    expect(keptOf(r)).toHaveLength(1);
    expect(r.data["folio.recovery.corrupt-key"]).toBeUndefined();
  });

  it("removes nothing when the journal is not what the row showed, or a copy cannot be kept", async () => {
    const r = world("damaged");
    const row = damaged(r);
    const journal = () => journalOf(r);
    r.data[journalKey(ID)] = "written since";
    await expect(setAsideFromLibrary(row)).rejects.toBeInstanceOf(JournalChanged);
    r.data[journalKey(ID)] = row.raw;
    for (const n of [1, 2]) {
      const before = journal();
      Object.assign(r.m, { at: r.m.writes + n, how: "fail" });
      await expect(setAsideFromLibrary(row)).rejects.toThrow("quota");
      expect(journal()).toEqual(before);
    }
    // A press while the same row is being carried out does nothing.
    const both = await Promise.all([setAsideFromLibrary(row), setAsideFromLibrary(row)]);
    expect(both.map((said) => said === null)).toEqual([false, true]);
  });

  it("Export gives the whole journal, or the row's own text when it is gone", () => {
    const r = world("damaged");
    const row = damaged(r);
    const file = journalCopyFile(row, r.storage);
    expect(file.name).toBe(`${ID} (recovery copy).json`);
    expect(JSON.parse(file.text)).toMatchObject({ of: "journal", header: row.raw, entries: collectJournal(r.storage, ID)!.entries });
    r.storage.removeItem(journalKey(ID));
    expect(journalCopyFile(row, r.storage)).toEqual({ name: journalKey(ID) + ".txt", text: row.raw });
  });
});

describe("moving a project to the Trash", () => {
  it("keeps its journal before anything is set aside, and a stop there leaves both", async () => {
    const r = world("damaged");
    const saved = storedProject(r);
    const journal = journalOf(r);
    const left = trashedJournal(r.storage);
    await left.keep(ID);
    expect(journalOf(r)).toEqual(journal);
    expect(storedProject(r)).toEqual(saved);
    expect(keptOf(r)[0]).toMatchObject({ header: journal[journalKey(ID)] });
    expect(left.clear()).toContain("recovery-aside");
    expect(journalOf(r)).toEqual({});
  });

  it("a journal that changed after it was kept stays", async () => {
    const r = world("damaged");
    const left = trashedJournal(r.storage);
    await left.keep(ID);
    r.data[journalKey(ID)] = "typed since";
    const journal = journalOf(r);
    left.clear();
    expect(journalOf(r)).toEqual(journal);
  });

  it("stops when the copy cannot be kept, and does nothing where there is no journal", async () => {
    const r = world("damaged");
    Object.assign(r.m, { at: r.m.writes + 1, how: "fail" });
    const journal = journalOf(r);
    await expect(trashedJournal(r.storage).keep(ID)).rejects.toThrow("quota");
    expect(journalOf(r)).toEqual(journal);
    const none = trashedJournal(r.storage);
    await none.keep("no-such-project");
    expect(none.clear()).toBeNull();
    expect(keptOf(r)).toEqual([]);
  });

  it("says where each journal left behind is kept, after what the move says, and nothing more without one", () => {
    expect(trashedNotice("Moved to Recently deleted", [])).toBe("Moved to Recently deleted");
    expect(trashedNotice("Moved to Recently deleted", ["/Users/w/kept/a.json"])).toBe(
      "Moved to Recently deleted. A copy of the recovery journal is kept in /Users/w/kept/a.json.",
    );
    expect(trashedNotice("Moved 2 projects to Recently deleted, but the deletion dates could not be saved.", ["/k/a.json", "folio.preview.recovery-aside.b"])).toBe(
      "Moved 2 projects to Recently deleted, but the deletion dates could not be saved. A copy of the recovery journal is kept in /k/a.json. A copy of the recovery journal is kept in this browser's storage.",
    );
  });
});

describe("sections left in the journal with no header", () => {
  const stray = () => {
    const r = world("damaged");
    delete r.data[journalKey(ID)];
    return r;
  };

  it("are kept, then removed, and the saved project is as it was", async () => {
    const r = stray();
    const entries = journalOf(r);
    const saved = storedProject(r);
    expect(await keepStrayEntries(ID, r.storage)).toEqual(keptNotice({ what: "recovery journal", path: null }));
    expect(keptOf(r)).toEqual([expect.objectContaining({ of: "journal", header: "", entries })]);
    expect(journalOf(r)).toEqual({});
    expect(storedProject(r)).toEqual(saved);
    const at = (start: string) => r.m.log.findIndex((line) => line.startsWith(start));
    expect(at("set folio.preview.recovery-aside.")).toBeLessThan(at("remove folio.recovery"));
  });

  it("stay where they are when no copy can be kept", async () => {
    const r = stray();
    const before = journalOf(r);
    Object.assign(r.m, { at: r.m.writes + 1, how: "fail" });
    await expect(keepStrayEntries(ID, r.storage)).resolves.toBeNull();
    expect(journalOf(r)).toEqual(before);
    expect(keptOf(r)).toEqual([]);
  });

  it("are left alone while there is a header, an empty one included", async () => {
    for (const header of [null, ""]) {
      const r = world("damaged");
      if (header !== null) r.data[journalKey(ID)] = header;
      const before = journalOf(r);
      await expect(keepStrayEntries(ID, r.storage)).resolves.toBeNull();
      expect(journalOf(r)).toEqual(before);
      expect(keptOf(r)).toEqual([]);
    }
  });
});

describe("keepJournalCopy by itself", () => {
  it("returns what settle answered and takes no hold of its own", async () => {
    const r = world("conflict");
    const saved = essay();
    const calls: string[] = [];
    const answer = { project: saved, notice: "Repaired." };
    const steps: Steps = {
      ...realSteps({ saved, refusal: undefined, journal: r.storage }),
      settle: async () => (calls.push("settle"), answer),
      hold: () => (calls.push("hold"), undefined as never),
      commit: async () => (calls.push("commit"), saved),
    };
    const kept: Kept[] = [];
    const shown = { journal: collectJournal(r.storage, ID)!, saved };
    expect(await keepJournalCopy({ disk: saved, winner: saved, shown, steps, kept })).toEqual(answer);
    expect(calls).toEqual(["settle"]);
    expect(kept).toHaveLength(2);
  });
});
