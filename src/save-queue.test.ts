import { afterEach, describe, it, expect, vi } from "vitest";
import {
  SaveQueue,
  recover,
  journalKey,
  entryKey,
  scanJournals,
  RecoveryConflict,
  DamagedJournal,
  type Change,
  type Journal,
  whyOf,
} from "./save-queue";
import { entry, newProject, type Project } from "./model";
import { everyFieldProject } from "./test/everyFieldProject";
function journal(): Journal & { map: Map<string, string>; writes: string[] } {
  const map = new Map<string, string>();
  const writes: string[] = [];
  return {
    map,
    writes,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      writes.push(k);
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
    keys: () => [...map.keys()],
  };
}
const edit = (p: Project, index: number, text: string): Project => ({
  ...p,
  revision: p.revision + 1,
  entries: p.entries.map((e, i) => (i === index ? { ...e, text } : e)),
});
function twoSections(): Project {
  const p = newProject("Essay");
  const second = entry("section", "Second");
  return {
    ...p,
    order: [...p.order, second.id],
    entries: [...p.entries, second],
  };
}
afterEach(() => vi.useRealTimers());

describe("whyOf: what a writer is told when something did not work", () => {
  it.each([
    ["This folder is not a finished backup.", "This folder is not a finished backup."],
    [new Error("Choose to keep 5, 10 or 30 backups."), "Choose to keep 5, 10 or 30 backups."],
    ["Permission denied (os error 13)", "That did not work: Permission denied (os error 13)."],
    ["unable to open database file: /Users/me/Library/Application Support/x/project.sqlite3", "That did not work: unable to open database file."],
    ["", "That did not work."],
  ])("%s", (error, said) => expect(whyOf("That did not work", error)).toBe(said));
});

describe("save scheduling deadlines", () => {
  it("attempts persistence by the maximum wait despite continuous edits", async () => {
    vi.useFakeTimers();
    const p = newProject("Essay");
    const persist = vi.fn(async (_change: Change) => {});
    const q = new SaveQueue(persist, journal(), () => {});

    q.enqueue(p);
    let newest = p;
    for (let revision = 2; revision <= 10; revision++) {
      await vi.advanceTimersByTimeAsync(200);
      newest = { ...p, revision, title: `Revision ${revision}` };
      q.enqueue(newest);
    }
    await vi.advanceTimersByTimeAsync(199);
    expect(persist).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist.mock.calls[0][0].header.revision).toBe(newest.revision);
  });

  it("uses the trailing debounce when typing stops before the maximum wait", async () => {
    vi.useFakeTimers();
    const p = newProject("Essay");
    const persist = vi.fn(async (_change: Change) => {});
    const q = new SaveQueue(persist, journal(), () => {});

    q.enqueue(p);
    await vi.advanceTimersByTimeAsync(249);
    expect(persist).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("does not overlap slow persistence and drains the newest queued edit", async () => {
    vi.useFakeTimers();
    const p = newProject("Essay");
    let release: () => void = () => {};
    const barrier = new Promise<void>((resolve) => (release = resolve));
    const revisions: number[] = [];
    const q = new SaveQueue(
      async (change) => {
        revisions.push(change.header.revision);
        if (change.header.revision === 1) await barrier;
      },
      journal(),
      () => {},
    );

    q.enqueue(p);
    await vi.advanceTimersByTimeAsync(250);
    expect(revisions).toEqual([1]);
    q.enqueue({ ...p, revision: 2, title: "Newest while saving" });
    await vi.advanceTimersByTimeAsync(250);
    expect(revisions).toEqual([1]);

    release();
    await vi.waitFor(() => expect(revisions).toEqual([1, 2]));
  });

  it("bounds a healthy queue's save attempt, not completion of blocked I/O", async () => {
    vi.useFakeTimers();
    const p = newProject("Essay");
    let release: () => void = () => {};
    const barrier = new Promise<void>((resolve) => (release = resolve));
    const persist = vi.fn(async (_change: Change) => barrier);
    const status = vi.fn();
    const q = new SaveQueue(persist, journal(), status);

    q.enqueue(p);
    await vi.advanceTimersByTimeAsync(250);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenLastCalledWith({ state: "saving" });

    await vi.advanceTimersByTimeAsync(5_000);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenLastCalledWith({ state: "saving" });

    release();
    await vi.waitFor(() => expect(status).toHaveBeenLastCalledWith({ state: "saved" }));
  });
});
describe("durable save coordinator", () => {
  it("journals rapid typing immediately and flushes latest state before restart", async () => {
    const j = journal();
    const p = newProject("Essay");
    const persist = vi.fn(async (_c: Change) => {});
    const q = new SaveQueue(persist, j, () => {});
    for (let i = 1; i <= 100; i++)
      q.enqueue({ ...p, revision: i, title: "Revision " + i });
    expect(recover(p, j)!.revision).toBe(100);
    await q.flush();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist.mock.calls[0][0].header.revision).toBe(100);
    expect(j.map.size).toBe(0);
  });
  it("serializes in-flight writes and keeps later edits journaled", async () => {
    const j = journal();
    const p = newProject("Essay");
    let release: () => void = () => {};
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    const writes: number[] = [];
    const q = new SaveQueue(
      async (c) => {
        writes.push(c.header.revision);
        if (c.header.revision === 1) await barrier;
      },
      j,
      () => {},
    );
    q.enqueue(p);
    const flush = q.flush();
    q.enqueue({ ...p, revision: 2, title: "New" });
    expect(recover(p, j)!.revision).toBe(2);
    release();
    await flush;
    expect(writes).toEqual([1, 2]);
    expect(j.map.size).toBe(0);
  });
  it("retains failed data for retry and never reports it saved", async () => {
    vi.useFakeTimers();
    const j = journal();
    const p = newProject("Essay");
    let fail = true;
    const status = vi.fn();
    const q = new SaveQueue(
      async () => {
        if (fail) throw Error("disk full");
      },
      j,
      status,
    );
    q.enqueue(p);
    await expect(q.flush()).rejects.toThrow("disk full");
    expect(j.getItem(journalKey(p.id))).not.toBeNull();
    expect(status).toHaveBeenLastCalledWith({
      state: "error",
      message: "disk full",
    });
    fail = false;
    await q.flush();
    expect(status).toHaveBeenLastCalledWith({ state: "saved" });
  });
  it("saves to disk even when the immediate journal cannot be written", async () => {
    vi.useFakeTimers();
    const p = newProject("Essay");
    const saved: Change[] = [];
    const j = journal();
    j.setItem = () => {
      throw Error("quota");
    };
    const q = new SaveQueue(
      async (c) => {
        saved.push(c);
      },
      j,
      () => {},
    );
    q.enqueue(p);
    expect(saved).toHaveLength(1);
    await q.flush();
    expect(saved).toHaveLength(1);
    expect(saved[0].entries).toEqual(p.entries);
  });
  it("keeps direct-write failure visible and retries it when the journal is unavailable", async () => {
    vi.useFakeTimers();
    const p = newProject("Essay");
    const j = journal();
    j.setItem = () => {
      throw Error("quota");
    };
    let fail = true;
    const status = vi.fn();
    const persist = vi.fn(async (_change: Change) => {
      if (fail) throw Error("disk unavailable");
    });
    const q = new SaveQueue(persist, j, status);

    q.enqueue(p);
    expect(persist).toHaveBeenCalledTimes(1);
    await expect(q.flush()).rejects.toThrow("disk unavailable");
    expect(status).toHaveBeenLastCalledWith({
      state: "error",
      message: "disk unavailable",
    });

    fail = false;
    await q.flush();
    expect(persist).toHaveBeenCalledTimes(2);
    expect(status).toHaveBeenLastCalledWith({ state: "saved" });
  });
});

describe("per-entry journal and saves", () => {
  it("journals only the edited entry plus a small header on each keystroke", () => {
    const j = journal();
    const p = twoSections();
    const q = new SaveQueue(
      async () => {},
      j,
      () => {},
    );
    q.open(p.id, p);
    j.writes.length = 0;
    q.enqueue(edit(p, 1, "typed"));
    expect(j.writes).toEqual([
      entryKey(p.id, p.entries[1].id) + ".a",
      journalKey(p.id),
    ]);
    const header = j.getItem(journalKey(p.id))!;
    expect(header).not.toContain("typed");
    expect(JSON.parse(header).bodies).toEqual({ [p.entries[1].id]: "a" });
  });
  it("sends only changed entries with the revision they build on", async () => {
    const j = journal();
    const p = twoSections();
    const sent: Change[] = [];
    const q = new SaveQueue(
      async (c) => void sent.push(c),
      j,
      () => {},
    );
    q.open(p.id, p);
    const next = edit(p, 0, "first");
    q.enqueue(next);
    await q.flush();
    q.enqueue(edit(next, 1, "second"));
    await q.flush();
    expect(sent.map((c) => c.entries.map((e) => e.text))).toEqual([
      ["first"],
      ["second"],
    ]);
    expect(sent.map((c) => c.baseRevision)).toEqual([1, 2]);
    expect(sent[1].header.entryIds).toEqual(p.entries.map((e) => e.id));
  });
  it("sends a brand-new project whole", async () => {
    const sent: Change[] = [];
    const q = new SaveQueue(
      async (c) => void sent.push(c),
      journal(),
      () => {},
    );
    const p = twoSections();
    q.enqueue(p);
    await q.flush();
    expect(sent[0].entries).toHaveLength(2);
    expect(sent[0].baseRevision).toBeNull();
  });
  it("after a failed save, the retry sends every entry", async () => {
    const p = twoSections();
    const sent: Change[] = [];
    let fail = true;
    const q = new SaveQueue(
      async (c) => {
        sent.push(c);
        if (fail) throw Error("IPC lost");
      },
      journal(),
      () => {},
    );
    q.open(p.id, p);
    q.enqueue(edit(p, 0, "maybe saved"));
    await expect(q.flush()).rejects.toThrow();
    fail = false;
    await q.flush();
    expect(sent[0].entries).toHaveLength(1);
    expect(sent[1].entries).toHaveLength(2);
    expect(sent[1].baseRevision).toBeNull();
  });
  it("recovers by combining the saved project with journaled entries", () => {
    const j = journal();
    const p = twoSections();
    const q = new SaveQueue(
      () => new Promise(() => {}),
      j,
      () => {},
    );
    q.open(p.id, p);
    const a = edit(p, 0, "unsaved one");
    const b = edit(a, 1, "unsaved two");
    q.enqueue(a);
    q.enqueue(b);
    expect(recover(p, j)).toEqual(b);
    // A fresh queue (app restart) picks the journal up and clears it once saved.
    const sent: Change[] = [];
    const restarted = new SaveQueue(
      async (c) => void sent.push(c),
      j,
      () => {},
    );
    expect(restarted.open(p.id, p)).toEqual(b);
    restarted.enqueue(b);
    return restarted.flush().then(() => {
      expect(sent[0].entries.map((e) => e.text)).toEqual([
        "unsaved one",
        "unsaved two",
      ]);
      expect(j.map.size).toBe(0);
    });
  });
  it("opens a journal whose edit left a title empty, which no save took: the words are there, under the saved title, and are saved", async () => {
    const made = twoSections();
    const p: Project = { ...made, entries: made.entries.map((e, i) => (i ? { ...e, title: "Second" } : e)) };
    const emptied: Project = {
      ...p, revision: p.revision + 1, entries: p.entries.map((e, i) => (i ? { ...e, title: " ", text: "unsaved words" } : e)),
    };
    const perEntry = journal();
    const stuck = new SaveQueue(() => Promise.reject(new Error("Project contains an invalid entry.")), perEntry, () => {});
    stuck.open(p.id, p);
    stuck.enqueue(emptied);
    await stuck.flush().catch(() => {});
    const whole = journal();
    whole.setItem(journalKey(p.id), JSON.stringify(emptied));
    for (const j of [perEntry, whole]) {
      const sent: Change[] = [];
      const q = new SaveQueue(async (c) => void sent.push(c), j, () => {});
      const opened = q.open(p.id, p)!;
      expect(opened.entries.map((e) => [e.title, e.text])).toEqual([[p.entries[0].title, p.entries[0].text], ["Second", "unsaved words"]]);
      q.enqueue(opened);
      await q.flush();
      expect(sent[0].entries.find((e) => e.id === p.entries[1].id)).toMatchObject({ title: "Second", text: "unsaved words" });
      expect(j.map.size).toBe(0);
      // Never saved, so there is no title to give back; the Projects page lists it like any other.
      j.setItem(journalKey(p.id), JSON.stringify(emptied));
      expect(recover(null, j, p.id)!.entries[1]).toMatchObject({ title: "Untitled section", text: "unsaved words" });
      expect(scanJournals([[journalKey(p.id), j.getItem(journalKey(p.id))!]])).toMatchObject({ damaged: [], recovered: [{ id: p.id }] });
    }
  });
  it("rebuilds a never-saved project entirely from the journal", () => {
    const j = journal();
    const p = twoSections();
    new SaveQueue(
      () => new Promise(() => {}),
      j,
      () => {},
    ).enqueue(p);
    expect(recover(null, j, p.id)).toEqual(p);
  });
  it("keeps an incomplete journal instead of guessing", () => {
    const j = journal();
    const p = twoSections();
    new SaveQueue(
      () => new Promise(() => {}),
      j,
      () => {},
    ).enqueue(p);
    j.removeItem(entryKey(p.id, p.entries[1].id) + ".a");
    expect(() => recover(null, j, p.id)).toThrow("incomplete");
    expect(j.getItem(journalKey(p.id))).not.toBeNull();
  });
});

it("accepts an already-committed whole-project journal even when JSON object key order differs", () => {
  const p = newProject("Already committed");
  const j = journal();
  const reordered = {
    ...p,
    entries: p.entries.map((e) => ({
      ...e,
      content: { content: e.content.content, type: "doc" },
    })),
  };
  j.setItem(journalKey(p.id), JSON.stringify(reordered));
  expect(recover(p, j)).toEqual(p);
});
it("exposes both copies of a same-revision conflict so the writer can choose", () => {
  const p = newProject("Disk");
  const j = journal();
  j.setItem(journalKey(p.id), JSON.stringify({ ...p, title: "Recovery copy" }));
  let caught: unknown;
  try {
    recover(p, j);
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(RecoveryConflict);
  const conflict = caught as RecoveryConflict;
  expect(conflict.disk).toEqual(p);
  expect(conflict.journal.title).toBe("Recovery copy");
  expect(j.getItem(journalKey(p.id))).toContain("Recovery copy");
});
it("reports a malformed journal with its key and raw text instead of a bare parse error", () => {
  const p = newProject("Disk");
  const j = journal();
  j.setItem(journalKey(p.id), "{broken");
  let caught: unknown;
  try {
    recover(p, j);
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(DamagedJournal);
  expect((caught as DamagedJournal).key).toBe(journalKey(p.id));
  expect((caught as DamagedJournal).raw).toBe("{broken");
  expect(j.getItem(journalKey(p.id))).toBe("{broken");
});
describe("when a damaged journal was last written", () => {
  const p = newProject("Essay");
  const [older, newer] = ["2026-12-01T10:00:00.000Z", "2026-12-02T10:00:00.000Z"];
  /** Object.keys() gives the stored keys, as in a browser. */
  const stored = (pairs: Record<string, string>) =>
    Object.defineProperty({ ...pairs }, "getItem", { value: (k: string) => pairs[k] ?? null }) as unknown as Journal;
  const writtenAt = (pairs: Record<string, string>) => {
    try {
      recover(p, stored(pairs));
    } catch (e) {
      return (e as DamagedJournal).writtenAt;
    }
    throw new Error("The journal was not refused.");
  };

  it("comes from the header, in the library too", () => {
    const raw = JSON.stringify({ updatedAt: older });
    expect(writtenAt({ [journalKey(p.id)]: raw, [entryKey(p.id, "a")]: JSON.stringify({ updatedAt: newer }) })).toBe(older);
    expect(scanJournals([[journalKey(p.id), raw]]).damaged[0].writtenAt).toBe(older);
  });

  it("or from the newest entry when the header has none", () => {
    expect(
      writtenAt({
        [journalKey(p.id)]: "{broken",
        [entryKey(p.id, "a")]: JSON.stringify({ updatedAt: older }),
        [entryKey(p.id, "b")]: JSON.stringify({ updatedAt: newer }),
        [entryKey(p.id, "c")]: "{broken",
        [entryKey(p.id, "d")]: JSON.stringify({ updatedAt: "no date" }),
      }),
    ).toBe(newer);
  });

  it("or stays unset, and never throws", () => {
    for (const raw of ["{broken", "null", '{"updatedAt":5}'])
      expect(writtenAt({ [journalKey(p.id)]: raw, [entryKey(p.id, "a")]: "null" })).toBeUndefined();
    expect(scanJournals([[journalKey(p.id), "{broken"]]).damaged[0].writtenAt).toBeUndefined();
  });
});

describe("library journal scan", () => {
  it("lists healthy journals and keeps corrupt or invalid ones aside", () => {
    const good = newProject("Healthy");
    const invalid = { ...newProject("Invalid"), order: [] };
    const { recovered, damaged } = scanJournals([
      [journalKey(good.id), JSON.stringify(good)],
      ["folio.recovery.corrupt", "{not json"],
      [journalKey(invalid.id), JSON.stringify(invalid)],
    ]);
    expect(recovered.map((p) => p.title)).toEqual(["Healthy"]);
    expect(damaged.map((d) => d.key)).toEqual([
      "folio.recovery.corrupt",
      journalKey(invalid.id),
    ]);
    expect(damaged[0].raw).toBe("{not json");
    expect(damaged[0].message).toContain("damaged");
  });
});
describe("journal format meets lockout handling", () => {
  it("lists a per-entry journal header as recoverable, not damaged", () => {
    const p = newProject("Per entry");
    const j = journal();
    const q = new SaveQueue(
      async () => {},
      j,
      () => {},
    );
    q.open(p.id, null);
    q.enqueue(p);
    const { recovered, damaged } = scanJournals([
      [journalKey(p.id), j.getItem(journalKey(p.id))!],
    ]);
    expect(damaged).toEqual([]);
    expect(recovered.map((r) => r.title)).toEqual(["Per entry"]);
  });
});

// A project carrying every new optional field comes back identical from the recovery journal.
it("keeps every MY02 field identical through the recovery journal", () => {
  const j = journal();
  const full = everyFieldProject(newProject("Every new field"), { id: "s1", kind: "book", title: "A Book", authors: ["Ada Lovelace"], snapshot: { assetId: "a".repeat(64), fetchedAt: "2026-01-02T03:04:05.000Z" } });
  new SaveQueue(() => new Promise(() => {}), j, () => {}).enqueue(full);
  expect(recover(null, j, full.id)).toEqual(full);
});

// A pending or in-flight save belongs to the project it was queued for.
describe("project switch with an edit pending", () => {
  const two = () => {
    const a = twoSections();
    const b = { ...twoSections(), revision: 7 };
    return { a, b };
  };
  const recorder = (fail?: () => boolean) => {
    const sent: Change[] = [];
    const persist = vi.fn(async (c: Change) => {
      sent.push(c);
      if (fail?.()) throw Error("disk full");
    });
    return { sent, persist };
  };
  it("saves an edit queued just before open(B) to A, with A's own base revision", async () => {
    const { a, b } = two();
    const { sent, persist } = recorder();
    const q = new SaveQueue(persist, journal(), () => {});
    q.open(a.id, a);
    const typed = edit(a, 0, "late edit");
    q.enqueue(typed);
    q.open(b.id, b);
    await q.flush();
    expect(sent).toHaveLength(1);
    expect(sent[0].header.id).toBe(a.id);
    expect(sent[0].baseRevision).toBe(a.revision);
    expect(sent[0].entries.map((e) => e.text)).toEqual(["late edit"]);
  });
  it("leaves B's first save alone: B's id and B's base revision", async () => {
    const { a, b } = two();
    const { sent, persist } = recorder();
    const q = new SaveQueue(persist, journal(), () => {});
    q.open(a.id, a);
    q.enqueue(edit(a, 0, "late edit"));
    q.open(b.id, b);
    q.enqueue(edit(b, 1, "in B"));
    await q.flush();
    expect(sent.map((c) => c.header.id)).toEqual([a.id, b.id]);
    expect(sent.map((c) => c.baseRevision)).toEqual([a.revision, b.revision]);
    expect(sent[1].entries.map((e) => e.text)).toEqual(["in B"]);
  });
  it("starts A's save at once when B opens, without waiting for the timer", () => {
    const { a, b } = two();
    const { persist } = recorder();
    const q = new SaveQueue(persist, journal(), () => {});
    q.open(a.id, a);
    q.enqueue(edit(a, 0, "late edit"));
    q.open(b.id, b);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist.mock.calls[0][0].header.id).toBe(a.id);
  });
  it("keeps A's edit, journal and error when A's late save fails", async () => {
    const { a, b } = two();
    let fail = true;
    const { sent, persist } = recorder(() => fail);
    const j = journal();
    const status = vi.fn();
    const q = new SaveQueue(persist, j, status);
    q.open(a.id, a);
    q.enqueue(edit(a, 0, "late edit"));
    q.open(b.id, b);
    await expect(q.flush()).rejects.toThrow("disk full");
    expect(status).toHaveBeenLastCalledWith({
      state: "error",
      message: "disk full",
    });
    expect(j.getItem(journalKey(a.id))).not.toBeNull();
    fail = false;
    await q.flush();
    expect(sent.at(-1)!.header.id).toBe(a.id);
    expect(sent.at(-1)!.entries.map((e) => e.text)).toContain("late edit");
    expect(j.map.size).toBe(0);
  });
  it("still saves B when A's save is failing", async () => {
    const { a, b } = two();
    const { sent, persist } = recorder(
      () => persist.mock.calls.at(-1)![0].header.id === a.id,
    );
    const q = new SaveQueue(persist, journal(), () => {});
    q.open(a.id, a);
    q.enqueue(edit(a, 0, "late edit"));
    q.open(b.id, b);
    q.enqueue(edit(b, 1, "in B"));
    await expect(q.flush()).rejects.toThrow("disk full");
    expect(sent.some((c) => c.header.id === b.id)).toBe(true);
  });
  it("handles rapid A-B-A switching: every edit goes to its own project", async () => {
    const { a, b } = two();
    const { sent, persist } = recorder();
    const j = journal();
    const q = new SaveQueue(persist, j, () => {});
    q.open(a.id, a);
    const a1 = edit(a, 0, "a1");
    q.enqueue(a1);
    q.open(b.id, b);
    const b1 = edit(b, 1, "b1");
    q.enqueue(b1);
    q.open(a.id, a1);
    const a2 = edit(a1, 1, "a2");
    q.enqueue(a2);
    await q.flush();
    const byProject = (id: string) => sent.filter((c) => c.header.id === id);
    expect(byProject(a.id).map((c) => c.header.revision)).toEqual([
      a1.revision,
      a2.revision,
    ]);
    expect(byProject(a.id).map((c) => c.baseRevision)).toEqual([
      a.revision,
      a1.revision,
    ]);
    expect(byProject(b.id).map((c) => c.baseRevision)).toEqual([b.revision]);
    expect(j.map.size).toBe(0);
  });
  it("finishes an in-flight save for A when open(B) is called, then the newer A edit", async () => {
    const { a, b } = two();
    let release: () => void = () => {};
    const barrier = new Promise<void>((r) => (release = r));
    const sent: Change[] = [];
    const q = new SaveQueue(
      async (c) => {
        sent.push(c);
        if (c.header.revision === a.revision + 1) await barrier;
      },
      journal(),
      () => {},
    );
    q.open(a.id, a);
    const a1 = edit(a, 0, "a1");
    q.enqueue(a1);
    const flush = q.flush();
    const a2 = edit(a1, 0, "a2");
    q.enqueue(a2);
    q.open(b.id, b);
    q.enqueue(edit(b, 1, "in B"));
    release();
    await flush;
    await q.flush();
    expect(sent.map((c) => [c.header.id, c.header.revision])).toEqual([
      [a.id, a1.revision],
      [a.id, a2.revision],
      [b.id, b.revision + 1],
    ]);
    expect(sent[1].baseRevision).toBe(a1.revision);
    expect(sent[2].baseRevision).toBe(b.revision);
  });
});

// A saved copy refused only for a table's grid is compared with its journal by today's rules, at its
// own (stored) revision, before anything repairs it; only a table fault is tolerated, and only when asked.
describe("OW-6: a journal beside a saved copy whose table does not fit its grid", () => {
  const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const cell = (text: string) => ({ type: "tableCell", attrs: {}, content: [para(text)] });
  const ragged = { type: "table", content: [{ type: "tableRow", content: [cell("a"), cell("b")] }, { type: "tableRow", content: [cell("c")] }] };
  const yes = () => true;
  function damaged(revision = 5): Project {
    const p = newProject("Tables");
    p.entries[0].content = { type: "doc", content: [para("Saved words."), ragged] };
    return { ...p, revision };
  }
  /** A per-section journal at `revision` whose first section holds `words` (and the saved copy's ragged table). */
  function journalAt(p: Project, revision: number, words: string, table: unknown = ragged) {
    const j = journal();
    const changed = { ...p.entries[0], content: { type: "doc", content: [para(words), table] } };
    const { entries, ...rest } = p;
    j.setItem(journalKey(p.id), JSON.stringify({ ...rest, revision, entryIds: entries.map((e) => e.id), journaled: [changed.id] }));
    j.setItem(entryKey(p.id, changed.id), JSON.stringify(changed));
    return j;
  }
  it("is refused as damaged unless the table fault is tolerated (today's rule for every other caller)", () => {
    const p = damaged();
    expect(() => recover(p, journalAt(p, 6, "Unsaved words."))).toThrow(DamagedJournal);
    expect(JSON.stringify(recover(p, journalAt(p, 6, "Unsaved words."), p.id, yes))).toContain("Unsaved words.");
  });
  it("compares with the stored revision: newer wins, same revision with other writing asks, older or the same writing gives the saved copy", () => {
    const p = damaged(5);
    expect(recover(p, journalAt(p, 6, "Unsaved words."), p.id, yes)!.revision).toBe(6);
    expect(() => recover(p, journalAt(p, 5, "Unsaved words."), p.id, yes)).toThrow(RecoveryConflict);
    expect(recover(p, journalAt(p, 4, "Unsaved words."), p.id, yes)).toBe(p);
    expect(recover(p, journalAt(p, 5, "Saved words."), p.id, yes)).toBe(p);
  });
  it("the conflict hands over the journal as it was, ragged table and all", () => {
    const p = damaged(5);
    let caught: unknown;
    try {
      recover(p, journalAt(p, 5, "Unsaved words."), p.id, yes);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(RecoveryConflict);
    expect((caught as RecoveryConflict).journal.entries[0].content).toEqual({ type: "doc", content: [para("Unsaved words."), ragged] });
  });
  it("any other fault in the journal is still damaged, and the journal is kept", () => {
    const p = damaged(5);
    const j = journalAt(p, 6, "Unsaved words.");
    j.removeItem(entryKey(p.id, p.entries[0].id));
    const header = JSON.parse(j.getItem(journalKey(p.id))!);
    j.setItem(journalKey(p.id), JSON.stringify({ ...header, entryIds: [...header.entryIds, "missing"] }));
    expect(() => recover(p, j, p.id, yes)).toThrow(DamagedJournal);
    expect(j.getItem(journalKey(p.id))).not.toBeNull();
  });
  it("the queue opens the damaged saved copy with its journal without throwing and without writing", () => {
    const p = damaged(5);
    const j = journalAt(p, 6, "Unsaved words.");
    const writes = j.writes.length;
    const q = new SaveQueue(async () => {}, j, () => {});
    expect(JSON.stringify(q.open(p.id, p, yes))).toContain("Unsaved words.");
    expect(j.writes.length).toBe(writes);
    expect(() => new SaveQueue(async () => {}, j, () => {}).open(p.id, p)).toThrow(DamagedJournal);
  });
  it("a table fault the repair cannot fix, or the old whole-project kind with any other fault, is a damaged journal", () => {
    const p = damaged(5);
    expect(() => recover(p, journalAt(p, 6, "Unsaved words."), p.id, () => false)).toThrow(DamagedJournal);
    const j = journal();
    j.setItem(journalKey(p.id), JSON.stringify({ ...p, revision: 6, title: " " }));
    expect(() => recover(p, j)).toThrow(DamagedJournal); // E5: beside a healthy saved copy too
    expect(() => recover(p, j, p.id, yes)).toThrow(DamagedJournal);
    j.setItem(journalKey(p.id), JSON.stringify({ ...p, revision: 6 }));
    expect(recover(p, j, p.id, yes)!.revision).toBe(6);
  });
  it("OW-7: opening cleans unsafe font values in the saved copy it is given, in place (so App gives it a copy)", () => {
    const p = damaged(5);
    (p.entries[0].content.content![0] as { content: { marks?: unknown[] }[] }).content[0].marks = [
      { type: "textFormat", attrs: { fontFamily: "a;b", fontSize: null } },
    ];
    const before = JSON.stringify(p);
    const { entries, ...rest } = p;
    const j = journal();
    j.setItem(journalKey(p.id), JSON.stringify({ ...rest, revision: 6, entryIds: entries.map((e) => e.id), journaled: [] }));
    const copy = structuredClone(p);
    new SaveQueue(async () => {}, j, () => {}).open(p.id, copy, yes);
    expect(JSON.stringify(copy)).not.toBe(before);
  });
  it("a crash after the repaired copy is saved and before the journal is removed: the next opening passes the journal over", () => {
    // The repaired copy is saved at the winner's revision + 1, so whichever copy won, the leftover journal is older.
    const complete = { type: "table", content: [{ type: "tableRow", content: [cell("a"), cell("b")] }, { type: "tableRow", content: [cell("c"), cell("d")] }] };
    for (const [journalRevision, saved] of [[6, 7], [5, 6], [5, 7]] as const) {
      const p = damaged(5);
      const repaired = { ...p, revision: saved, entries: p.entries.map((e, i) => (i ? e : { ...e, content: { type: "doc", content: [para("Saved words."), complete] } })) };
      expect(recover(repaired, journalAt(p, journalRevision, "Unsaved words.", complete), p.id)).toBe(repaired);
      // A leftover journal that still holds the damaged table is not passed over silently: today's damaged-journal choice keeps it.
      expect(() => recover(repaired, journalAt(p, journalRevision, "Unsaved words."), p.id)).toThrow(DamagedJournal);
    }
  });
});

// A journal is never half of one edit and half of another.
describe("the journal is written in a second place and then switched", () => {
  const never = () => new Promise<void>(() => {});
  const shown = (p: Project | null) => p && { revision: p.revision, title: p.title, texts: p.entries.map((e) => e.text) };
  const move = (p: Project, a: string, b: string): Project => edit({ ...edit(p, 0, a), revision: p.revision }, 1, b);
  /** What a new app finds: the saved copy with this journal, opened by a new queue. */
  const reopen = (saved: Project | null, id: string, map: Map<string, string>) => {
    const j = journal();
    for (const [k, v] of map) j.map.set(k, v);
    return shown(new SaveQueue(never, j, () => {}).open(id, saved));
  };
  class Stop extends Error {}
  /** A journal that counts its writes and removals: it dies before number `stopAt`, or refuses number `refuseAt`. */
  function faulty() {
    const j = journal();
    const at = { n: 0, stop: Infinity, refuse: Infinity, log: [] as string[] };
    const { setItem, removeItem } = j;
    const step = (what: string) => {
      at.n += 1;
      if (at.n >= at.stop) throw new Stop();
      if (at.n === at.refuse) throw Error("quota");
      at.log.push(what);
    };
    j.setItem = (k, v) => (step("set " + k), setItem(k, v));
    j.removeItem = (k) => (step("remove " + k), removeItem(k));
    return { j, at };
  }

  /** Five edits: words go from the first section to the second, a new title, a section added, and it goes again. */
  function edits(saved: Project): Project[] {
    const third = entry("section", "Third");
    const r1 = move(saved, "the words", "");
    const r2 = move(r1, "", "the words");
    const r3 = { ...r2, revision: r2.revision + 1, title: "Renamed" };
    const r4 = { ...r3, revision: r3.revision + 1, order: [...r3.order, third.id], entries: [...r3.entries, third] };
    const r5 = { ...move(r4, "the", "words"), order: r3.order };
    return [r1, r2, r3, r4, { ...r5, entries: r5.entries.slice(0, 2) }];
  }

  for (const save of ["lands", "fails", "never answers"] as const)
    for (const fault of ["stop", "refuse"] as const)
      it(`every journal step in turn: ${fault}, while the save of the first edit ${save}`, async () => {
        vi.useFakeTimers();
        let steps = 0;
        for (let step = 1; ; step++) {
          const saved = twoSections();
          const all = edits(saved);
          const { j, at } = faulty();
          at[fault] = step;
          let disk: Project = saved;
          let mode: string = save;
          const q = new SaveQueue(
            async (c) => {
              if (mode === "never answers") return never();
              if (mode === "fails") throw Error("disk full");
              const byId = new Map([...disk.entries, ...c.entries].map((e) => [e.id, e]));
              const { entryIds, ...rest } = c.header;
              disk = { ...rest, entries: entryIds.map((id) => byId.get(id)!) };
            },
            j,
            () => {},
          );
          q.open(saved.id, saved);
          // The newest edit that a new app has found so far: nothing may ever take it back, or mix it with the next.
          let safe: Project = saved;
          const look = (next: Project) => {
            const found = reopen(disk, saved.id, j.map);
            expect([shown(safe), shown(next)]).toContainEqual(found);
            if (found!.revision === next.revision) safe = next;
            // Only the edit whose own step went wrong may be missing.
            else expect(at.n).toBeGreaterThanOrEqual(step);
          };
          for (const next of all) {
            const fine = at.n < step - 1 || at.n >= step;
            const before = at.n;
            q.enqueue(next);
            look(next);
            if (fault === "stop" && at.n >= step) break;
            if (fine && (at.n < step || before >= step)) expect(safe).toBe(next);
            if (next === all[0] && save !== "never answers") {
              await q.flush().catch(() => {});
              look(next);
              if (save === "lands") expect(safe).toBe(next);
              if (fault === "stop" && at.n >= step) break;
              mode = "never answers"; // the later edits have the journal alone
            }
          }
          if (at.n < step) {
            steps = at.n;
            break; // every step had its turn
          }
        }
        expect(steps).toBeGreaterThan(15);
      });

  it("a refused section text or a refused header leaves exactly the keys there were, and the next edit writes both", () => {
    for (const refuse of [1, 2, 3]) {
      const saved = twoSections();
      const { j, at } = faulty();
      const q = new SaveQueue(never, j, () => {});
      q.open(saved.id, saved);
      const r1 = move(saved, "the words", "");
      q.enqueue(r1);
      const kept = new Map(j.map);
      at.refuse = at.n + refuse;
      const r2 = move(r1, "", "the words");
      q.enqueue(r2);
      expect(j.map).toEqual(kept);
      expect(reopen(saved, saved.id, j.map)).toEqual(shown(r1));
      const r3 = { ...r2, revision: r2.revision + 1, title: "Renamed" };
      q.enqueue(r3); // the same section objects as r2: what the refused write lost must be written again
      expect(reopen(saved, saved.id, j.map)).toEqual(shown(r3));
    }
  });

  it("a removal that is refused after the switch takes nothing back", () => {
    const saved = twoSections();
    const { j, at } = faulty();
    const status = vi.fn();
    const q = new SaveQueue(never, j, status);
    q.open(saved.id, saved);
    q.enqueue(edit(saved, 0, "one"));
    at.refuse = at.n + 3; // the text, the header, then the replaced key
    const r2 = edit(edit(saved, 0, "one"), 0, "two");
    q.enqueue(r2);
    expect(at.log.filter((l) => l.startsWith("remove"))).toEqual([]);
    expect(status).toHaveBeenLastCalledWith({ state: "pending" });
    expect(reopen(saved, saved.id, j.map)).toEqual(shown(r2));
  });

  it("reads 0.7.0's form, and the next edit leaves the untouched section under its plain key", () => {
    const saved = twoSections();
    const { entries, ...rest } = saved;
    const j = journal();
    const old = entries.map((e, i) => ({ ...e, text: "unsaved " + i }));
    for (const e of old) j.setItem(entryKey(saved.id, e.id), JSON.stringify(e));
    j.setItem(journalKey(saved.id), JSON.stringify({ ...rest, revision: 5, entryIds: entries.map((e) => e.id), journaled: old.map((e) => e.id) }));
    expect(scanJournals([[journalKey(saved.id), j.getItem(journalKey(saved.id))!]]).damaged).toEqual([]);
    const q = new SaveQueue(never, j, () => {});
    const opened = q.open(saved.id, saved)!;
    expect(shown(opened)!.texts).toEqual(["unsaved 0", "unsaved 1"]);
    q.enqueue(opened); // as App does with a recovered journal
    const next = edit(opened, 1, "typed");
    q.enqueue(next);
    expect(JSON.parse(j.getItem(journalKey(saved.id))!)).toMatchObject({ bodies: { [entries[0].id]: "", [entries[1].id]: "a" } });
    expect(JSON.parse(j.getItem(journalKey(saved.id))!).journaled).toBeUndefined();
    expect([...j.map.keys()].sort()).toEqual([journalKey(saved.id), entryKey(saved.id, entries[0].id), entryKey(saved.id, entries[1].id) + ".a"].sort());
    expect(reopen(saved, saved.id, j.map)).toEqual(shown(next));
  });

  it("0.7.0's form with a listed section that is not there still opens with the saved text, also after the next edit", () => {
    const saved = twoSections();
    const { entries, ...rest } = saved;
    const j = journal();
    j.setItem(journalKey(saved.id), JSON.stringify({ ...rest, revision: 5, entryIds: entries.map((e) => e.id), journaled: [entries[0].id] }));
    const q = new SaveQueue(never, j, () => {});
    const next = edit(q.open(saved.id, saved)!, 1, "typed");
    q.enqueue(next);
    expect(reopen(saved, saved.id, j.map)).toEqual(shown(next));
  });

  it("a whole-project journal is not replaced by a header that names nothing", () => {
    const saved = twoSections();
    const j = journal();
    const held = { ...edit(saved, 0, "only in the journal"), revision: 9 };
    j.setItem(journalKey(saved.id), JSON.stringify(held));
    const q = new SaveQueue(never, j, () => {});
    const opened = q.open(saved.id, saved)!;
    q.enqueue(opened);
    expect(reopen(saved, saved.id, j.map)).toEqual(shown(held));
    const next = edit(opened, 1, "typed");
    q.enqueue(next);
    expect(reopen(saved, saved.id, j.map)).toEqual(shown(next));
  });

  it("a whole-project journal of another project, or one that is no project, is damaged and kept", () => {
    const saved = twoSections();
    for (const [raw, why] of [
      [JSON.stringify({ ...newProject("Another"), revision: 9 }), "another project"],
      [JSON.stringify({ ...saved, revision: 9, entries: "no list" }), "damaged"],
      [JSON.stringify({ ...saved, revision: 9, order: ["nobody"] }), "damaged"],
    ]) {
      const j = journal();
      j.setItem(journalKey(saved.id), raw);
      const open = () => new SaveQueue(never, j, () => {}).open(saved.id, saved);
      expect(open).toThrow(DamagedJournal);
      expect(open).toThrow(why);
      expect(j.getItem(journalKey(saved.id))).toBe(raw);
    }
  });

  it("a journal older than the saved copy lends nothing to the next edit's header, and goes with the next save", async () => {
    const stored = twoSections();
    const j = journal();
    const old = new SaveQueue(never, j, () => {});
    old.open(stored.id, stored);
    old.enqueue(edit(stored, 0, "older words"));
    const saved = { ...edit(stored, 0, "newer words"), revision: 9 };
    const q = new SaveQueue(async () => {}, j, () => {});
    expect(q.open(saved.id, saved)).toBe(saved);
    const next = edit(saved, 1, "typed");
    q.enqueue(next);
    expect(JSON.parse(j.getItem(journalKey(saved.id))!).bodies).toEqual({ [saved.entries[1].id]: "a" });
    expect(reopen(saved, saved.id, j.map)).toEqual(shown(next));
    await q.flush();
    expect(j.map.size).toBe(0);
  });

  it("a section the header names and the store lacks is damaged and kept, never the saved text", () => {
    const saved = twoSections();
    const j = journal();
    const q = new SaveQueue(never, j, () => {});
    q.open(saved.id, saved);
    q.enqueue(edit(saved, 0, "typed"));
    j.removeItem(entryKey(saved.id, saved.entries[0].id) + ".a");
    const raw = j.getItem(journalKey(saved.id));
    expect(() => recover(saved, j)).toThrow("incomplete");
    expect(j.getItem(journalKey(saved.id))).toBe(raw);
    for (const bodies of [{ x: "c" }, null]) {
      const header = JSON.stringify({ ...JSON.parse(raw!), bodies });
      j.setItem(journalKey(saved.id), header);
      expect(() => recover(saved, j)).toThrow("malformed");
      expect(scanJournals([[journalKey(saved.id), header]]).damaged).toHaveLength(1);
    }
  });

  it("the save lands, an edit in another section, a crash before its save: the new words are there", async () => {
    const saved = twoSections();
    const j = journal();
    let stuck = false;
    const q = new SaveQueue(async () => (stuck ? never() : undefined), j, () => {});
    q.open(saved.id, saved);
    const r1 = edit(saved, 0, "first");
    q.enqueue(r1);
    await q.flush();
    stuck = true;
    const r2 = edit(r1, 1, "second");
    q.enqueue(r2);
    expect(reopen(r1, saved.id, j.map)).toEqual(shown(r2));
  });

  it("a save held open, the next edit refused, then a change to the title alone: the refused words are in the journal", () => {
    const saved = twoSections();
    const { j, at } = faulty();
    const q = new SaveQueue(never, j, () => {});
    q.open(saved.id, saved);
    const r = edit(saved, 0, "first");
    q.enqueue(r);
    void q.flush();
    const r1 = edit(r, 1, "refused once");
    at.refuse = at.n + 1;
    q.enqueue(r1);
    const r2 = { ...r1, revision: r1.revision + 1, title: "Renamed" };
    q.enqueue(r2);
    expect(reopen(saved, saved.id, j.map)).toEqual(shown(r2));
  });

  describe("an edit the journal refused, taken back by an Undo (or brought back by a Redo) with the very objects of before", () => {
    const words = (p: Project, ...texts: string[]): Project => ({ ...p, entries: p.entries.map((e, i) => ({ ...e, text: texts[i] ?? e.text })) });
    const start = words(twoSections(), "before THE PASSAGE after", "two");
    const kept = { ...entry("fragment", "Kept"), text: "THE PASSAGE" };
    const without = { ...start, order: start.order.slice(0, 1), entries: start.entries.slice(0, 1) };
    const changes: Record<string, Project> = {
      "a changed section": { ...start, entries: [{ ...start.entries[0], text: "other" }, start.entries[1]] },
      "a removed section": without,
      "two sections merged": words(without, "before THE PASSAGE after two"),
      "words moved to the other section": words(start, "before after", "two THE PASSAGE"),
      "a passage kept as a fragment": { ...start, entries: [{ ...start.entries[0], text: "before after" }, start.entries[1], kept] },
      "the sections in another order, one changed, a new title": { ...edit(start, 0, "other"), title: "Renamed", order: [...start.order].reverse() },
    };
    const next = (to: Project, from: Project): Project => ({ ...to, revision: from.revision + 1 });
    /** A disk that takes a save when `land` is called, and none after `stuck`. */
    function disk(...projects: Project[]) {
      const at = { on: new Map(projects.map((p) => [p.id, p])), stuck: false, land: () => {} };
      const persist = async (c: Change) => {
        if (at.stuck) return never();
        await new Promise<void>((r) => (at.land = r));
        const byId = new Map([...at.on.get(c.header.id)!.entries, ...c.entries].map((e) => [e.id, e]));
        const { entryIds, ...rest } = c.header;
        at.on.set(rest.id, { ...rest, entries: entryIds.map((id) => byId.get(id)!) });
      };
      return { at, persist };
    }

    for (const [what, changed] of Object.entries(changes))
      for (const way of ["undone", "redone"] as const)
        for (const lands of ["before", "after"] as const)
          it(`${what}, ${way}; the refused edit's save lands ${lands} that`, async () => {
            const [from, to] = way === "undone" ? [start, changed] : [changed, start];
            for (let step = 1, refused = true; refused; step++) {
              const { j, at } = faulty();
              const { at: store, persist } = disk(from);
              const q = new SaveQueue(persist, j, (s) => { if (s.state === "error") refused = true; });
              q.open(from.id, from);
              at.refuse = step;
              refused = false;
              const edited = next(to, from);
              q.enqueue(edited);
              at.refuse = Infinity;
              const saving = q.flush();
              const back = next(from, edited);
              store.stuck = true; // after the save that is running, none is taken any more
              if (lands === "after") q.enqueue(back);
              store.land();
              await vi.waitFor(() => expect(store.on.get(from.id)!.revision).toBe(edited.revision));
              if (lands === "before") {
                await saving;
                q.enqueue(back);
              }
              expect(reopen(store.on.get(from.id)!, from.id, j.map)).toEqual(shown(back));
              if (step === 1) expect(refused).toBe(true);
            }
          });

    it("two refusals in a row, whichever of the two is on the disk", () => {
      const { j, at } = faulty();
      const q = new SaveQueue(never, j, () => {});
      q.open(start.id, start);
      const r1 = edit(start, 0, "refused");
      const r2 = edit(r1, 1, "refused too");
      for (const p of [r1, r2]) {
        at.refuse = at.n + 1;
        q.enqueue(p);
      }
      expect(j.map.size).toBe(0);
      const back = next(start, r2);
      q.enqueue(back);
      for (const onDisk of [start, r1, r2]) expect(reopen(onDisk, start.id, j.map)).toEqual(shown(back));
    });

    it("over an edit the journal still holds: written under the other key, and nothing is left over", () => {
      const { j, at } = faulty();
      const q = new SaveQueue(never, j, () => {});
      q.open(start.id, start);
      const r1 = edit(start, 0, "journaled");
      q.enqueue(r1);
      at.refuse = at.n + 1;
      const r2 = edit(r1, 0, "refused");
      q.enqueue(r2);
      const back = next(r1, r2);
      q.enqueue(back);
      for (const onDisk of [start, r1, r2]) expect(reopen(onDisk, start.id, j.map)).toEqual(shown(back));
      expect([...j.map.keys()].sort()).toEqual([entryKey(start.id, start.entries[0].id) + ".b", journalKey(start.id)].sort());
    });

    it("in one project while another is open", async () => {
      const other = twoSections();
      const { j, at } = faulty();
      const { at: store, persist } = disk(start, other);
      const q = new SaveQueue(persist, j, () => {});
      q.open(start.id, start);
      at.refuse = 1;
      const refused = edit(start, 0, "refused");
      q.enqueue(refused);
      q.open(other.id, other);
      const theirs = edit(other, 1, "written in the other");
      q.enqueue(theirs);
      const back = next(start, refused);
      q.enqueue(back);
      store.stuck = true;
      store.land();
      await vi.waitFor(() => expect(store.on.get(start.id)!.revision).toBe(refused.revision));
      expect(reopen(store.on.get(start.id)!, start.id, j.map)).toEqual(shown(back));
      expect(reopen(other, other.id, j.map)).toEqual(shown(theirs));
    });

    it("the first edit after a whole-project journal", () => {
      const { j, at } = faulty();
      const whole = edit(start, 0, "held whole");
      j.map.set(journalKey(start.id), JSON.stringify(whole));
      const q = new SaveQueue(never, j, () => {});
      const opened = q.open(start.id, start)!;
      at.refuse = 1;
      const refused = edit(opened, 1, "refused");
      q.enqueue(refused);
      expect(reopen(start, start.id, j.map)).toEqual(shown(whole));
      const back = next(opened, refused);
      q.enqueue(back);
      for (const onDisk of [start, refused]) expect(reopen(onDisk, start.id, j.map)).toEqual(shown(back));
    });
  });

  it("a project opened again while its save runs: the journal the save clears is not named by the next edit", async () => {
    const saved = twoSections();
    const j = journal();
    let land = () => {};
    let first = true;
    const q = new SaveQueue(() => (first ? new Promise<void>((r) => ((first = false), (land = r))) : never()), j, () => {});
    q.open(saved.id, saved);
    const r1 = edit(saved, 0, "first");
    q.enqueue(r1);
    const flush = q.flush();
    const again = q.open(saved.id, saved)!;
    expect(shown(again)).toEqual(shown(r1));
    land();
    await flush;
    expect(j.map.size).toBe(0);
    const r2 = edit(again, 1, "second");
    q.enqueue(r2);
    expect(reopen(r1, saved.id, j.map)).toEqual(shown(r2));
  });

  it("the save itself clears the older header a refused edit left, and leaves a newer one", async () => {
    vi.useFakeTimers();
    const saved = twoSections();
    const { j, at } = faulty();
    const q = new SaveQueue(async () => {}, j, () => {});
    q.open(saved.id, saved);
    const r1 = edit(saved, 0, "journaled");
    q.enqueue(r1);
    at.refuse = at.n + 1;
    q.enqueue(edit(r1, 1, "refused"));
    expect(j.map.size).toBe(2);
    await q.flush();
    expect(j.map.size).toBe(0);
    q.enqueue(edit(edit(r1, 1, "refused"), 0, "next"));
    const newer = JSON.stringify({ revision: 99, bodies: {} });
    j.map.set(journalKey(saved.id), newer);
    await q.flush();
    expect(j.getItem(journalKey(saved.id))).toBe(newer);
  });

  describe("a project opened again with a copy that was read before a late edit was saved", () => {
    const start = { ...twoSections() };
    start.entries = [{ ...start.entries[0], text: "first PASSAGE" }, { ...start.entries[1], text: "second" }];
    const next = (p: Project): Project => ({ ...p, revision: p.revision + 1 });
    const late: Record<string, (p: Project) => Project> = {
      "new words": (p) => edit(p, 0, "first PASSAGE NEW WORDS"),
      "a passage moved": (p) => move(p, "first", "second PASSAGE"),
      "a section removed": (p) => next({ ...p, order: p.order.slice(0, 1), entries: p.entries.slice(0, 1) }),
      "only a new title": (p) => next({ ...p, title: "Renamed" }),
    };
    /** A store with the rules of the real ones: nothing older over newer, and the same revision only with the same writing. */
    function store(first: Project) {
      const at = { on: first, stuck: false, fail: false, land: () => {} };
      const persist = async (c: Change) => {
        if (at.stuck) return never();
        await new Promise<void>((r) => (at.land = r));
        if (at.fail) throw Error("disk full");
        if ((c.baseRevision ?? 0) > at.on.revision || c.header.revision < at.on.revision) throw Error("conflict");
        const byId = new Map([...at.on.entries, ...c.entries].map((e) => [e.id, e]));
        const { entryIds, ...rest } = c.header;
        const made = structuredClone({ ...rest, entries: entryIds.map((id) => byId.get(id)!) });
        if (made.revision === at.on.revision) expect(made).toEqual(at.on);
        at.on = made;
      };
      return { at, persist };
    }
    const landed = (at: { on: Project; land: () => void }, revision: number) =>
      vi.waitFor(() => {
        at.land();
        expect(at.on.revision).toBe(revision);
      }, { interval: 1 });

    for (const [what, change] of Object.entries(late))
      for (const refused of [false, true])
        for (const when of ["before", "after"] as const)
          it(`${what}${refused ? ", which the journal refused" : ""}; its save lands ${when} the opening`, async () => {
            const { j, at: journalAt } = faulty();
            const { at, persist } = store(structuredClone(start));
            const q = new SaveQueue(persist, j, () => {});
            const first = q.open(start.id, structuredClone(at.on))!;
            await q.flush();
            const read = structuredClone(at.on);
            const edited = change(first);
            if (refused) journalAt.refuse = journalAt.n + 1;
            q.enqueue(edited);
            const saving = q.flush();
            if (when === "before") {
              await landed(at, edited.revision);
              await saving;
            }
            const opened = q.open(start.id, read)!;
            expect(opened).toBe(edited);
            q.enqueue(opened); // what App does with an answer that is not the copy it read
            expect(reopen(at.on, start.id, j.map)).toEqual(shown(edited));
            if (when === "after") await landed(at, edited.revision);
            await new Promise((r) => setTimeout(r));
            expect(reopen(at.on, start.id, j.map)).toEqual(shown(edited));
            // Two more edits elsewhere, and a stop before their save.
            at.stuck = true;
            const typed = edit(edit(opened, opened.entries.length - 1, "X"), opened.entries.length - 1, "XY");
            q.enqueue(typed);
            expect(reopen(at.on, start.id, j.map)).toEqual(shown(typed));
          });

    it("the same with a save that fails: the late words stay, are named as unsaved, and are saved in the end", async () => {
      const j = journal();
      const { at, persist } = store(structuredClone(start));
      const q = new SaveQueue(persist, j, () => {});
      const read = structuredClone(start);
      const edited = late["a passage moved"](q.open(start.id, structuredClone(start))!);
      q.enqueue(edited);
      at.fail = true;
      const saving = q.flush().catch(() => {});
      at.land();
      await saving;
      expect(q.open(start.id, read)).toBe(edited);
      at.fail = false;
      const asked = q.settled();
      await landed(at, edited.revision);
      expect(await asked).toEqual({ ok: true, revisions: { [start.id]: edited.revision } });
      expect(shown(at.on)).toEqual(shown(edited));
    });

    it("a copy of the same or a higher revision wins: a repaired, a chosen or a restored one", async () => {
      for (const ahead of [0, 1]) {
        const j = journal();
        const { at, persist } = store(structuredClone(start));
        const q = new SaveQueue(persist, j, () => {});
        const edited = edit(q.open(start.id, structuredClone(start))!, 0, "ours");
        q.enqueue(edited);
        const saving = q.flush();
        await landed(at, edited.revision);
        await saving;
        const chosen = { ...edited, revision: edited.revision + ahead, entries: edited.entries.map((e) => ({ ...e, text: "chosen " + ahead })) };
        at.on = structuredClone(chosen);
        expect(q.open(start.id, chosen)).toBe(chosen);
        const typed = edit(chosen, 1, "typed");
        q.enqueue(typed);
        expect(reopen(at.on, start.id, j.map)).toEqual(shown(typed));
        const asked = q.settled();
        await landed(at, typed.revision);
        expect((await asked).ok).toBe(true);
        expect(shown(at.on)).toEqual(shown(typed));
      }
    });

    it("no copy that can be read: unsaved work is still answered, and stands on its own", () => {
      const j = journal();
      const q = new SaveQueue(never, j, () => {});
      const edited = edit(q.open(start.id, start)!, 0, "unsaved");
      q.enqueue(edited);
      expect(q.open(start.id, null)).toBe(edited);
      const typed = { ...edited, revision: edited.revision + 1, title: "Renamed" };
      q.enqueue(typed);
      expect(reopen(null, start.id, j.map)).toEqual(shown(typed));
    });

    it("no copy that can be read and nothing unsaved: none is answered, for the project may have been removed on purpose", async () => {
      const q = new SaveQueue(async () => {}, journal(), () => {});
      q.enqueue(edit(q.open(start.id, start)!, 0, "saved"));
      await q.flush();
      expect(q.open(start.id, null)).toBeNull();
    });

    it("a journal removed from outside meanwhile: the next header names nothing that is gone", () => {
      const j = journal();
      const q = new SaveQueue(never, j, () => {});
      const edited = edit(q.open(start.id, start)!, 1, "unsaved");
      q.enqueue(edited);
      j.map.clear();
      const opened = q.open(start.id, structuredClone(start))!;
      expect(opened).toBe(edited);
      const without = next({ ...opened, order: opened.order.slice(0, 1), entries: opened.entries.slice(0, 1) });
      q.enqueue(without);
      expect(reopen(start, start.id, j.map)).toEqual(shown(without));
    });
  });

  // The rule of open(), whole: what the queue holds, against what was read from the store, against the journal. The
  // queue's copy is revision 4, an older read 2, an older journal 3. "stop" asks for a fresh opening, and no journal is touched before that has read it.
  describe("open: the queue's copy, the copy that was read, and the journal", () => {
    type Queue = "pending" | "in flight" | "confirmed" | "nothing";
    type Read = "older" | "same" | "newer" | "unreadable";
    type Found = "none" | "older" | "newer" | "damaged" | "same, other words";
    type Answer = "queue" | "read" | "journal" | "stop" | "damaged" | "conflict" | "null";
    const row = (none: Answer, older: Answer, newer: Answer, damaged: Answer, other: Answer) =>
      ({ none, older, newer, damaged, "same, other words": other }) as Record<Found, Answer>;
    const held = row("queue", "queue", "stop", "stop", "stop");
    // Nothing newer in the queue: the read and the journal are compared as at any start.
    const usual = row("read", "read", "journal", "damaged", "conflict");
    // The read is newer than the journal that has the queue's revision.
    const ahead = row("read", "read", "journal", "damaged", "read");
    const alone = row("null", "journal", "journal", "damaged", "journal");
    // What the queue knows as saved is newer than the older journal, which would open otherwise.
    const known = row("null", "queue", "journal", "damaged", "journal");
    const table: Record<Queue, Record<Read, Record<Found, Answer>>> = {
      pending: { older: held, same: usual, newer: ahead, unreadable: held },
      "in flight": { older: held, same: usual, newer: ahead, unreadable: held },
      confirmed: { older: held, same: usual, newer: ahead, unreadable: known },
      // An older read is then all there is, and every journal here is newer than that.
      nothing: { older: row("read", "journal", "journal", "damaged", "journal"), same: usual, newer: ahead, unreadable: alone },
    };
    const base = { ...twoSections(), revision: 2 };
    const at = (revision: number, text: string): Project => ({ ...edit(base, 0, text), revision });
    const texts: Record<Found, string | null> = {
      none: null,
      older: JSON.stringify(at(3, "journal")),
      newer: JSON.stringify(at(6, "journal")),
      damaged: "{broken",
      "same, other words": JSON.stringify(at(4, "journal")),
    };
    for (const [queue, reads] of Object.entries(table) as [Queue, Record<Read, Record<Found, Answer>>][])
      for (const [read, founds] of Object.entries(reads) as [Read, Record<Found, Answer>][])
        for (const [found, answer] of Object.entries(founds) as [Found, Answer][])
          it(`queue ${queue}, read ${read}, journal ${found}: ${answer}`, async () => {
            const j = journal();
            let land = () => {};
            const q = new SaveQueue(() => new Promise<void>((done) => (land = done)), j, () => {});
            q.open(base.id, base);
            const own = at(4, "queue");
            if (queue !== "nothing") q.enqueue(own);
            const saving = queue === "in flight" || queue === "confirmed" ? q.flush() : null;
            if (queue === "confirmed") (land(), await saving);
            // What another writer left there meanwhile.
            j.map.clear();
            const text = texts[found];
            if (text !== null) j.map.set(journalKey(base.id), text);
            const before = new Map(j.map);
            const copy = { older: base, same: queue === "nothing" ? at(4, "queue") : structuredClone(own), newer: at(5, "read"), unreadable: null }[read];
            const open = () => q.open(base.id, copy);
            if (answer === "stop") expect(open).toThrow(/Close the project and open it again/);
            else if (answer === "damaged") expect(open).toThrow(DamagedJournal);
            else if (answer === "conflict") expect(open).toThrow(RecoveryConflict);
            else if (answer === "queue") expect(open()).toBe(own);
            else if (answer === "journal") expect(open()?.entries[0].text).toBe("journal");
            else expect(open()).toBe(answer === "null" ? null : copy);
            expect(j.map).toEqual(before);
          });

    for (const queue of ["pending", "in flight", "confirmed"] as const)
      for (const found of ["newer", "damaged", "same, other words"] as const)
        it(`after a stop (queue ${queue}, journal ${found}), typing on and saving leave the journal alone, and a fresh opening reads it`, async () => {
          const j = journal();
          let disk: Project = base;
          let land = () => {};
          let stuck = true;
          const q = new SaveQueue(async (c) => {
            if (stuck) await new Promise<void>((done) => (land = done));
            const byId = new Map([...disk.entries, ...c.entries].map((e) => [e.id, e]));
            const { entryIds, ...rest } = c.header;
            disk = structuredClone({ ...rest, entries: entryIds.map((id) => byId.get(id)!) });
          }, j, () => {});
          q.open(base.id, base);
          const own = at(4, "queue");
          q.enqueue(own);
          const saving = queue === "pending" ? null : q.flush();
          if (queue === "confirmed") (land(), await saving);
          stuck = false;
          j.map.clear();
          j.map.set(journalKey(base.id), texts[found]!);
          const before = new Map(j.map);
          expect(() => q.open(base.id, base)).toThrow(/Close the project and open it again/);
          const typed = edit(own, 1, "typed on");
          q.enqueue(typed);
          expect(j.map).toEqual(before);
          land();
          expect(await q.settled()).toMatchObject({ ok: false, problems: [{ reason: "journal-left" }] });
          expect(shown(disk)).toEqual(shown(typed));
          expect(j.map).toEqual(before);
          // The next click: a flush, a read, and now the journal is compared with what is on the disk.
          const fresh = () => q.open(base.id, structuredClone(disk));
          if (found === "newer") expect(fresh()?.entries[0].text).toBe("journal");
          else if (found === "damaged") expect(fresh).toThrow(DamagedJournal);
          else expect(shown(fresh())).toEqual(shown(typed));
          // From there on the journal is the app's own again.
          if (found === "damaged") {
            j.map.clear();
            fresh();
          }
          const next = { ...edit(typed, 1, "and on"), revision: 9 };
          q.enqueue(next);
          expect(reopen(disk, base.id, j.map)).toEqual(shown(next));
          expect((await q.settled()).ok).toBe(true);
          expect(j.map.size).toBe(0);
        });

    it("the journal of the queue's own late edit is no reason to stop, by section or whole", () => {
      for (const extra of [{}, { journaled: 42 }]) {
        const j = journal();
        const q = new SaveQueue(never, j, () => {});
        const first = { ...base, ...extra } as Project;
        const late = move(q.open(base.id, first)!, "a", "b");
        q.enqueue(late);
        expect(q.open(base.id, structuredClone(first))).toBe(late);
      }
    });

    it("an older journal of another writer in place of the queue's own: the next header names nothing of it", () => {
      const j = journal();
      const q = new SaveQueue(never, j, () => {});
      const late = { ...edit(q.open(base.id, base)!, 0, "late"), revision: 4 };
      q.enqueue(late);
      j.map.clear();
      j.map.set(journalKey(base.id), texts.older!);
      expect(q.open(base.id, base)).toBe(late);
      const typed = edit(late, 1, "typed");
      q.enqueue(typed);
      expect(reopen(base, base.id, j.map)).toEqual(shown(typed));
    });
  });

  describe("a project with a field of its own under a name the journal's header uses", () => {
    const own: [string, unknown][] = [
      ["journaled", []], ["journaled", 42], ["bodies", { description: "preserve" }], ["bodies", {}],
      ["bodies", null], ["entryIds", ["mine"]],
    ];
    const recovered = (saved: Project, map: Map<string, string>) => {
      const j = journal();
      for (const [k, v] of map) j.map.set(k, v);
      return recover(saved, j) as (Project & Record<string, unknown>) | null;
    };
    for (const [field, value] of own)
      it(`${field}: ${JSON.stringify(value)} keeps the new words and the field, and a refused write changes nothing`, async () => {
        const saved: Project & Record<string, unknown> = { ...twoSections(), [field]: value };
        const { j, at } = faulty();
        const q = new SaveQueue(never, j, () => {});
        q.open(saved.id, saved);
        const r1 = { ...edit(saved, 0, "NEW"), title: "New title" };
        q.enqueue(r1);
        expect(recovered(saved, j.map)).toEqual(r1);
        expect(scanJournals([[journalKey(saved.id), j.getItem(journalKey(saved.id))!]])).toMatchObject({ damaged: [], recovered: [{ title: "New title" }] });
        const kept = new Map(j.map);
        at.refuse = at.n + 1;
        const r2 = edit(r1, 1, "refused");
        q.enqueue(r2);
        expect(j.map).toEqual(kept);
        // The field goes away again (a restored version without it): the per-section header after it names every section.
        const { [field]: _gone, ...plain } = edit(r2, 1, "typed") as Project & Record<string, unknown>;
        q.enqueue(plain as Project);
        expect(recovered(saved, j.map)).toEqual(plain);
        // And comes back: nothing is left of the per-section journal.
        const again = { ...edit(plain as Project, 0, "again"), [field]: value } as Project;
        q.enqueue(again);
        expect(recovered(saved, j.map)).toEqual(again);
        expect([...j.map.keys()]).toEqual([journalKey(saved.id)]);
      });

    it("costs the others nothing: a project without such a field is journaled by section", () => {
      const saved = { ...twoSections(), benign: 42 };
      const j = journal();
      const q = new SaveQueue(never, j, () => {});
      q.open(saved.id, saved);
      q.enqueue(edit(saved, 0, "NEW"));
      expect(j.writes).toEqual([entryKey(saved.id, saved.entries[0].id) + ".a", journalKey(saved.id)]);
      expect(recovered(saved, j.map)).toMatchObject({ benign: 42 });
    });

    it("an old header that could be either form is damaged and kept; one that can be told apart is read, the other field with it", () => {
      const saved = twoSections();
      const [first] = saved.entries;
      const { entries, ...rest } = saved;
      const written = (extra: object, letter: string) => {
        const j = journal();
        j.map.set(entryKey(saved.id, first.id) + letter, JSON.stringify({ ...first, text: "NEW" }));
        j.map.set(journalKey(saved.id), JSON.stringify({ ...rest, revision: 5, entryIds: entries.map((e) => e.id), ...extra }));
        return j;
      };
      for (const both of [{ journaled: [], bodies: { [first.id]: "a" } }, { journaled: [first.id], bodies: {} }]) {
        const j = written(both, ".a");
        const before = new Map(j.map);
        expect(() => recover(saved, j)).toThrow(DamagedJournal);
        expect(() => new SaveQueue(never, j, () => {}).open(saved.id, saved)).toThrow(DamagedJournal);
        expect(scanJournals([[journalKey(saved.id), j.getItem(journalKey(saved.id))!]]).damaged).toHaveLength(1);
        expect(j.map).toEqual(before);
      }
      expect(recover(saved, written({ journaled: [first.id], bodies: { description: "preserve" } }, ""))).toMatchObject({
        revision: 5, bodies: { description: "preserve" }, entries: [{ text: "NEW" }, {}],
      });
      expect(recover(saved, written({ journaled: 42, bodies: { [first.id]: "a" } }, ".a"))).toMatchObject({
        revision: 5, journaled: 42, entries: [{ text: "NEW" }, {}],
      });
    });

    it("a 0.7.0 journal of a project whose own bodies field has letters for values opens, with that field", () => {
      const saved = twoSections();
      const { entries, ...rest } = saved;
      for (const bodies of [{ description: "a" }]) {
        const j = journal();
        j.map.set(entryKey(saved.id, entries[0].id), JSON.stringify({ ...entries[0], text: "NEW" }));
        j.map.set(journalKey(saved.id), JSON.stringify({ ...rest, revision: 5, entryIds: entries.map((e) => e.id), bodies, journaled: [entries[0].id] }));
        expect(new SaveQueue(never, j, () => {}).open(saved.id, saved)).toEqual({ ...saved, revision: 5, bodies, entries: [{ ...entries[0], text: "NEW" }, entries[1]] });
        expect(scanJournals([[journalKey(saved.id), j.getItem(journalKey(saved.id))!]]).damaged).toEqual([]);
      }
    });

    it("a section named by letter that is missing is never replaced, whatever else the header holds", () => {
      const saved = twoSections();
      const { entries, ...rest } = saved;
      for (const extra of [{ journaled: 42 }]) {
        const j = journal();
        j.map.set(journalKey(saved.id), JSON.stringify({ ...rest, revision: 5, entryIds: entries.map((e) => e.id), ...extra, bodies: { [entries[0].id]: "a" } }));
        expect(() => recover(saved, j)).toThrow(/incomplete/);
      }
    });
  });

  it("clears the header first, and with it what an earlier stop left behind", async () => {
    const saved = twoSections();
    const { j, at } = faulty();
    const left = entryKey(saved.id, "left") + ".b";
    j.map.set(left, "{}");
    const q = new SaveQueue(async () => {}, j, () => {});
    q.open(saved.id, saved);
    q.enqueue(edit(saved, 0, "typed"));
    at.log.length = 0;
    await q.flush();
    expect(at.log[0]).toBe("remove " + journalKey(saved.id));
    expect(at.log).toContain("remove " + left);
    expect(j.map.size).toBe(0);
  });
});

describe("safeToLeave", () => {
  /** A project whose saves take 100 ms, typed in every 30 ms for as long as `typing` says. */
  function slow(typing: (letters: number) => boolean, fails: () => boolean = () => false) {
    vi.useFakeTimers();
    let p = edit(twoSections(), 0, "0");
    let letters = 0;
    let saved: Project | undefined;
    const q = new SaveQueue(
      async (c) => {
        await new Promise((done) => setTimeout(done, 100));
        if (fails()) throw Error("disk full");
        saved = { ...p, revision: c.header.revision };
      },
      journal(),
      () => {},
    );
    q.open(p.id, p);
    const letter = () => q.enqueue((p = edit(p, 0, String(++letters))));
    letter();
    const keys = setInterval(() => typing(letters) && letter(), 30);
    return { q, id: p.id, unsaved: () => p.revision !== saved?.revision, stop: () => clearInterval(keys) };
  }
  it("answers at once when nothing of the project is unsaved, also while another project's save fails", async () => {
    const q = new SaveQueue(async () => Promise.reject(Error("disk full")), journal(), () => {});
    const [a, b] = [twoSections(), twoSections()];
    q.open(a.id, a);
    q.enqueue(edit(b, 0, "b"));
    await q.safeToLeave(undefined);
    await q.safeToLeave(a.id);
  });
  it("answers only when the words typed during the save are saved too", async () => {
    const { q, id, unsaved, stop } = slow((letters) => letters < 6);
    const asked = q.safeToLeave(id).then(unsaved);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await asked).toBe(false);
    stop();
  });
  it("throws the reason when the save fails, and keeps the words", async () => {
    let full = true;
    const { q, id, unsaved, stop } = slow(() => false, () => full);
    const asked = expect(q.safeToLeave(id)).rejects.toThrow("disk full");
    await vi.advanceTimersByTimeAsync(1_000);
    await asked;
    full = false;
    const again = q.safeToLeave(id).then(unsaved);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await again).toBe(false);
    stop();
  });
  it("gives up, and says so, while the writer never stops typing", async () => {
    const { q, id, stop } = slow(() => true);
    const asked = expect(q.safeToLeave(id)).rejects.toThrow("Your writing in “Essay” is still being saved. Try again in a moment.");
    await vi.advanceTimersByTimeAsync(3_000);
    await asked;
    stop();
  });
});

describe("settled", () => {
  const disk = () => {
    const at = { fail: new Set<string>(), sent: [] as Change[], hold: null as Promise<void> | null };
    return {
      at,
      persist: async (c: Change) => {
        at.sent.push(c);
        if (at.hold) await at.hold;
        if (at.fail.has(c.header.id)) throw Error("disk full");
      },
    };
  };
  const reasons = (a: Awaited<ReturnType<SaveQueue["settled"]>>) => (a.ok ? [] : a.problems.map((x) => [x.id, x.reason]));

  it("a save lands: ok, with the revision", async () => {
    const p = twoSections();
    const { persist, at } = disk();
    const j = journal();
    const q = new SaveQueue(persist, j, () => {});
    q.open(p.id, p);
    expect(await q.settled()).toEqual({ ok: true, revisions: { [p.id]: p.revision } });
    q.enqueue(edit(p, 0, "typed"));
    expect(await q.settled([p.id])).toEqual({ ok: true, revisions: { [p.id]: p.revision + 1 } });
    expect(at.sent).toHaveLength(1);
    expect(j.map.size).toBe(0);
  });

  it("a refused save: not ok, with the error; ok after the next good one", async () => {
    vi.useFakeTimers();
    const p = twoSections();
    const { persist, at } = disk();
    const q = new SaveQueue(persist, journal(), () => {});
    q.open(p.id, p);
    at.fail.add(p.id);
    q.enqueue(edit(p, 0, "typed"));
    const answer = await q.settled();
    expect(answer).toMatchObject({ ok: false, problems: [{ id: p.id, reason: "failed", error: "disk full", title: "Essay" }, { reason: "journal-left" }] });
    expect(reasons(await q.settled())).toContainEqual([p.id, "failed"]);
    at.fail.clear();
    expect(await q.settled()).toEqual({ ok: true, revisions: { [p.id]: p.revision + 1 } });
  });

  it("a full journal and a disk that fails: not ok, although no journal key exists", async () => {
    vi.useFakeTimers();
    const p = twoSections();
    const { persist, at } = disk();
    const j = journal();
    j.setItem = () => {
      throw Error("quota");
    };
    const q = new SaveQueue(persist, j, () => {});
    q.open(p.id, p);
    at.fail.add(p.id);
    q.enqueue(edit(p, 0, "typed"));
    const answer = await q.settled([p.id]);
    expect(j.map.size).toBe(0);
    expect(reasons(answer)).toEqual([[p.id, "failed"], [p.id, "journal-failed"]]);
    at.fail.clear();
    expect((await q.settled([p.id])).ok).toBe(true);
  });

  it("a full journal and a disk that works: ok, and the older header an earlier write left is gone", async () => {
    vi.useFakeTimers();
    const p = twoSections();
    const { persist } = disk();
    const j = journal();
    const q = new SaveQueue(persist, j, () => {});
    q.open(p.id, p);
    const r1 = edit(p, 0, "journaled");
    q.enqueue(r1);
    j.setItem = () => {
      throw Error("quota");
    };
    q.enqueue(edit(r1, 1, "refused"));
    expect(j.map.size).toBe(2);
    expect(await q.settled()).toEqual({ ok: true, revisions: { [p.id]: p.revision + 2 } });
    expect(j.map.size).toBe(0);
  });

  it("an edit made during the save is pending, and is saved after all", async () => {
    const p = twoSections();
    const { persist, at } = disk();
    let land = () => {};
    at.hold = new Promise((r) => (land = r));
    const q = new SaveQueue(persist, journal(), () => {});
    q.open(p.id, p);
    const r1 = edit(p, 0, "asked for");
    q.enqueue(r1);
    const asked = q.settled();
    q.enqueue(edit(r1, 0, "typed since"));
    land();
    expect(reasons(await asked)).toContainEqual([p.id, "pending"]);
    expect(await q.settled()).toEqual({ ok: true, revisions: { [p.id]: p.revision + 2 } });
  });

  it("typing that never stops does not hold the answer up, and every word is saved in the end", async () => {
    const p = twoSections();
    let typed = p;
    let typing = true;
    let last: Change | undefined;
    const q: SaveQueue = new SaveQueue(
      async (c) => {
        last = c;
        await Promise.resolve();
        if (typing) q.enqueue((typed = edit(typed, 0, typed.entries[0].text + "x")));
        await new Promise((r) => setTimeout(r));
      },
      journal(),
      () => {},
    );
    q.open(p.id, p);
    q.enqueue((typed = edit(p, 0, "x")));
    expect(reasons(await q.settled())).toContainEqual([p.id, "pending"]);
    typing = false;
    expect((await q.settled()).ok).toBe(true);
    expect(last!.entries[0].text).toBe(typed.entries[0].text);
  });

  it("nor does it with another project whose save has just failed", async () => {
    const [a, b] = [twoSections(), twoSections()];
    let typed = b;
    let typing = true;
    const q: SaveQueue = new SaveQueue(
      async (c) => {
        if (c.header.id === a.id) throw Error("disk full");
        if (typing) q.enqueue((typed = edit(typed, 0, "x")));
        await new Promise((r) => setTimeout(r));
      },
      journal(),
      () => {},
    );
    q.open(a.id, a);
    q.enqueue(edit(a, 0, "in A"));
    q.open(b.id, b);
    q.enqueue((typed = edit(b, 0, "in B")));
    await new Promise((r) => setTimeout(r)); // A has failed, and the same round goes on with B for ever
    const answer = await q.settled();
    expect(reasons(answer)).toContainEqual([a.id, "failed"]);
    typing = false;
    await q.settled();
  });

  it("a store that never answers gives no answer, and typing goes on into the journal", async () => {
    vi.useFakeTimers();
    const p = twoSections();
    const { persist, at } = disk();
    let land = () => {};
    at.hold = new Promise((r) => (land = r));
    const j = journal();
    const q = new SaveQueue(persist, j, () => {});
    q.open(p.id, p);
    const r1 = edit(p, 0, "asked for");
    q.enqueue(r1);
    const answered = vi.fn();
    void q.settled().then(answered);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(answered).not.toHaveBeenCalled();
    const r2 = edit(r1, 1, "typed since");
    q.enqueue(r2);
    expect(recover(p, j)!.entries.map((e) => e.text)).toEqual(["asked for", "typed since"]);
    land();
    await vi.advanceTimersByTimeAsync(0);
    expect(answered).toHaveBeenCalledTimes(1);
  });

  it("two projects: the one that fails is named, the one that lands is not", async () => {
    vi.useFakeTimers();
    const [a, b] = [twoSections(), twoSections()];
    const { persist, at } = disk();
    const q = new SaveQueue(persist, journal(), () => {});
    q.open(a.id, a);
    at.fail.add(a.id);
    q.enqueue(edit(a, 0, "in A"));
    q.open(b.id, b);
    q.enqueue(edit(b, 0, "in B"));
    const answer = await q.settled([a.id, b.id]);
    expect(new Set(reasons(answer).map(([id]) => id))).toEqual(new Set([a.id]));
    at.fail.clear();
    expect(await q.settled([a.id, b.id])).toEqual({ ok: true, revisions: { [a.id]: a.revision + 1, [b.id]: b.revision + 1 } });
  });

  it("a parked project's leftover journal, a newer header and one that cannot be read are journal-left, and stay", async () => {
    const [p, parked, broken] = [twoSections(), twoSections(), twoSections()];
    const j = journal();
    const old = new SaveQueue(() => new Promise(() => {}), j, () => {});
    old.open(parked.id, parked);
    old.enqueue(edit(parked, 0, "left"));
    j.setItem(journalKey(broken.id), "{broken");
    const q = new SaveQueue(disk().persist, j, () => {});
    q.open(p.id, p);
    j.setItem(journalKey(p.id), JSON.stringify({ revision: p.revision + 1, bodies: {} }));
    const before = new Map(j.map);
    expect(reasons(await q.settled([p.id, parked.id, broken.id]))).toEqual([p, parked, broken].map((x) => [x.id, "journal-left"]));
    expect(j.map).toEqual(before);
  });

  it("an entry left without a header is journal-left, for an open and for a closed project, and stays", async () => {
    const [p, parked] = [twoSections(), twoSections()];
    const j = journal();
    const q = new SaveQueue(disk().persist, j, () => {});
    q.open(p.id, p);
    // As a stop between the section's write and its header's leaves them: the new form, and 0.7.0's plain key.
    j.setItem(entryKey(p.id, p.entries[0].id) + ".a", JSON.stringify({ ...p.entries[0], title: "Latest title" }));
    j.setItem(entryKey(parked.id, parked.entries[0].id), JSON.stringify(parked.entries[0]));
    const before = new Map(j.map);
    expect(reasons(await q.settled([p.id, parked.id]))).toEqual([p, parked].map((x) => [x.id, "journal-left"]));
    expect(j.map).toEqual(before);
  });

  it("keys that cannot be listed are not taken for an empty journal", async () => {
    const p = twoSections();
    const j = journal();
    const q = new SaveQueue(disk().persist, j, () => {});
    q.open(p.id, p);
    j.keys = () => {
      throw Error("no listing");
    };
    expect(reasons(await q.settled())).toEqual([[p.id, "journal-left"]]);
  });

  it("a header that could be either form is journal-left and stays, though its revision is no higher", async () => {
    const p = twoSections();
    const j = journal();
    const q = new SaveQueue(disk().persist, j, () => {});
    q.open(p.id, p);
    const { entries, ...rest } = p;
    j.setItem(journalKey(p.id), JSON.stringify({ ...rest, entryIds: entries.map((e) => e.id), journaled: [], bodies: {} }));
    const before = new Map(j.map);
    expect(reasons(await q.settled())).toEqual([[p.id, "journal-left"]]);
    expect(j.map).toEqual(before);
  });

  it("a storage that cannot be read or cleared is a problem, not an error, and a landed save stays landed", async () => {
    const p = twoSections();
    const { persist, at } = disk();
    const j = journal();
    const q = new SaveQueue(persist, j, () => {});
    q.open(p.id, p);
    q.enqueue(edit(p, 0, "typed"));
    j.removeItem = () => {
      throw Error("no storage");
    };
    expect(reasons(await q.settled())).toEqual([[p.id, "journal-left"]]);
    j.getItem = j.removeItem as never;
    expect(reasons(await q.settled())).toEqual([[p.id, "journal-left"]]);
    expect(at.sent).toHaveLength(1);
  });

  it("a header of no text is a damaged journal, not none", async () => {
    const [p, parked] = [twoSections(), twoSections()];
    const j = journal();
    const q = new SaveQueue(disk().persist, j, () => {});
    q.open(p.id, p);
    j.map.set(journalKey(parked.id), "");
    expect(scanJournals([[journalKey(parked.id), ""]]).damaged).toHaveLength(1);
    expect(reasons(await q.settled([p.id, parked.id]))).toEqual([[parked.id, "journal-left"]]);
    expect(() => new SaveQueue(disk().persist, j, () => {}).open(parked.id, parked)).toThrow(DamagedJournal);
    expect(j.map.get(journalKey(parked.id))).toBe("");
  });

  it("a storage that cannot list its keys: nothing is removed, the save stays landed, and a later call clears it", async () => {
    const p = twoSections();
    const { persist, at } = disk();
    const j = journal();
    const q = new SaveQueue(persist, j, () => {});
    q.open(p.id, p);
    const keys = j.keys;
    j.keys = () => {
      throw Error("no listing");
    };
    q.enqueue(edit(p, 0, "typed"));
    const before = new Map(j.map);
    expect(before.size).toBe(2);
    for (let i = 0; i < 2; i++) expect(reasons(await q.settled())).toEqual([[p.id, "journal-left"]]);
    expect(j.map).toEqual(before);
    expect(at.sent).toHaveLength(1);
    j.keys = keys;
    expect(await q.settled()).toEqual({ ok: true, revisions: { [p.id]: p.revision + 1 } });
    expect(j.map.size).toBe(0);
  });
});
