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
} from "./save-queue";
import { entry, newProject, type Project } from "./model";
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
    expect(revisions).toEqual([1, 2]);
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
    // Keep typing so every idle debounce is reset while the first-edit deadline
    // continues to run. A single enqueue should save at the normal 250ms idle
    // debounce, not wait for MAX_WAIT_MS.
    for (let edit = 1; edit <= 9; edit += 1) {
      await vi.advanceTimersByTimeAsync(200);
      q.enqueue({ ...p, revision: p.revision + edit });
    }
    await vi.advanceTimersByTimeAsync(199);
    expect(persist).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenLastCalledWith({ state: "saving" });

    await vi.advanceTimersByTimeAsync(5_000);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenLastCalledWith({ state: "saving" });

    release();
    await vi.waitFor(() => expect(status).toHaveBeenLastCalledWith({ state: "saved" }));
  });

  it("flushes the latest pending project immediately when explicitly requested", async () => {
    vi.useFakeTimers();
    const p = newProject("Essay");
    const persist = vi.fn(async (_change: Change) => {});
    const q = new SaveQueue(persist, journal(), () => {});
    q.enqueue({ ...p, revision: 2, title: "Explicit flush" });

    await q.flush();

    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist.mock.calls[0][0].header.title).toBe("Explicit flush");
    expect(vi.getTimerCount()).toBe(0);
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
      message: "Error: disk full",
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
      message: "Error: disk unavailable",
    });

    fail = false;
    await q.flush();
    expect(persist).toHaveBeenCalledTimes(2);
    expect(status).toHaveBeenLastCalledWith({ state: "saved" });
  });
  it("does not discard malformed journals", () => {
    const p = newProject("Essay");
    const j = journal();
    j.setItem(journalKey(p.id), "{broken");
    expect(() => recover(p, j)).toThrow();
    expect(j.getItem(journalKey(p.id))).toBe("{broken");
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
      entryKey(p.id, p.entries[1].id),
      journalKey(p.id),
    ]);
    const header = j.getItem(journalKey(p.id))!;
    expect(header).not.toContain("typed");
    expect(JSON.parse(header).journaled).toEqual([p.entries[1].id]);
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
    j.removeItem(entryKey(p.id, p.entries[1].id));
    expect(() => recover(null, j, p.id)).toThrow("incomplete");
    expect(j.getItem(journalKey(p.id))).not.toBeNull();
  });
  it("keeps journaled entries until the newest revision is on disk", async () => {
    vi.useFakeTimers();
    const j = journal();
    const p = twoSections();
    let release: () => void = () => {};
    const barrier = new Promise<void>((resolve) => (release = resolve));
    const q = new SaveQueue(
      async (c) => {
        if (c.header.revision === 2) await barrier;
      },
      j,
      () => {},
    );
    q.open(p.id, p);
    const a = edit(p, 0, "in flight");
    q.enqueue(a);
    const flush = q.flush();
    const b = edit(a, 1, "typed meanwhile");
    q.enqueue(b);
    expect(JSON.parse(j.getItem(journalKey(p.id))!).journaled).toEqual(
      p.entries.map((e) => e.id),
    );
    release();
    await flush;
    expect(j.map.size).toBe(0);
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
it("retains a conflicting journal at the same revision", () => {
  const p = newProject("Disk");
  const j = journal();
  j.setItem(journalKey(p.id), JSON.stringify({ ...p, title: "Recovery copy" }));
  expect(() => recover(p, j)).toThrow("Conflicting recovery copy");
  expect(j.getItem(journalKey(p.id))).toContain("Recovery copy");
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
  it("reports a per-entry journal with a missing entry as damaged", () => {
    const p = newProject("Missing entry");
    const j = journal();
    const q = new SaveQueue(
      async () => {},
      j,
      () => {},
    );
    q.open(p.id, null);
    q.enqueue(p);
    j.removeItem(entryKey(p.id, p.entries[0].id));
    expect(() => recover(null, j, p.id)).toThrow(DamagedJournal);
  });
});

// MY02: a project carrying every new optional field comes back identical from the recovery journal.
it("keeps every MY02 field identical through the recovery journal", () => {
  const j = journal();
  const base = newProject("Every new field");
  const full: Project = {
    ...base,
    settings: { theme: "quiet", count: 3, nested: { on: true } },
    bottomOrder: ["research", "history"],
    pageLayout: { mode: "pages", paper: "legal", margin: 96, zoom: 100, margins: { top: 96, right: 96, bottom: 96, left: 96 }, lineLength: 640 },
    documentSettings: {
      font: "Georgia",
      margins: { top: 1, right: 1, bottom: 1, left: 1 },
      pageFooterText: "Short title",
      pageNumberStyle: "n-of-total",
      frontMatterEnd: base.order[0],
      notes: "end",
      noteNumbering: "per-section",
      toc: true,
      hyphenate: false,
      paragraphLook: "space",
    },
    research: {
      ...base.research!,
      sources: [{ id: "s1", kind: "book", title: "A Book", authors: ["Ada Lovelace"], snapshot: { assetId: "a".repeat(64), fetchedAt: "2026-01-02T03:04:05.000Z" } }],
    },
  };
  new SaveQueue(() => new Promise(() => {}), j, () => {}).enqueue(full);
  expect(recover(null, j, full.id)).toEqual(full);
});

// MY21f: a pending or in-flight save belongs to the project it was queued for.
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
      message: "Error: disk full",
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

// OW-6 (T1050): a saved copy refused only for a table's grid is compared with its journal by today's rules, at its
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
    expect(recover(p, j)!.revision).toBe(6); // today, unvalidated, when the saved copy is healthy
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
    expect(JSON.stringify(p)).toBe(before);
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
