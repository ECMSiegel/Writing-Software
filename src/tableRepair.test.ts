import { describe, it, expect, vi, beforeEach } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { getSchema, type JSONContent } from "@tiptap/core";
import { documentExtensions } from "./editor/extensions";
import { createCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "./editor/commentAnchors";
import { applyRestorePatch, createRestorePatch, type AlignedBlock } from "./organization/revisionDiff";
import { tableIsValid } from "./editor/tables";
import { entry, newProject, validateProject, TableShapeError, type Annotation, type Project } from "./model";
import { repairForRestore, repairProjectTables, tableRepairNotice, TABLE_REPAIR_SNAPSHOT } from "./tableRepair";
import { storage, setDesktopForTesting } from "./storage";
import { clearJournalIfUnchanged, collectJournal, JournalChanged, ReadBackMismatch } from "./recoveryCopy";
import { type Change, DamagedJournal, recover, RecoveryConflict, SaveQueue } from "./save-queue";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => false), invoke: vi.fn() }));

const schema = getSchema(documentExtensions());
const TODAY = "Table is not valid: spans, widths or rows are out of range.";

const para = (text?: string): JSONContent => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
const cell = (text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: "tableCell", attrs, content: [para(text)] });
const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });
const table = (...rows: JSONContent[]): JSONContent => ({ type: "table", content: rows });

/** A project whose one section holds a paragraph, the table and a paragraph. */
function withTable(t: JSONContent, title = "Chapter Two"): Project {
  const p = newProject("Tables");
  p.entries[0].title = title;
  p.entries[0].content = { type: "doc", content: [para("Before the table."), t, para("After the table.")] };
  return p;
}
const words = (p: Project, i = 0) => schema.nodeFromJSON(p.entries[i].content).textBetween(0, schema.nodeFromJSON(p.entries[i].content).content.size, "|", "|");
const tablesOf = (p: Project, i = 0) => {
  const found: ReturnType<typeof schema.nodeFromJSON>[] = [];
  schema.nodeFromJSON(p.entries[i].content).descendants((n) => {
    if (n.type.name === "table") found.push(n);
    return n.type.name !== "table";
  });
  return found;
};
const cellTexts = (p: Project) => {
  const out: string[] = [];
  schema.nodeFromJSON(p.entries[0].content).descendants((n) => {
    if (n.type.spec.tableRole === "cell" || n.type.spec.tableRole === "header_cell") {
      if (n.textContent) out.push(n.textContent);
      return false;
    }
    return true;
  });
  return out;
};

/** Checks the shared promises: refused today with today's message, repaired copy valid, every word in order, original untouched. */
function expectRepaired(stored: Project, texts: string[]) {
  expect(() => validateProject(structuredClone(stored))).toThrow(TODAY);
  const before = JSON.stringify(stored);
  const repair = repairProjectTables(stored);
  expect(JSON.stringify(stored)).toBe(before);
  expect(repair).not.toBeNull();
  const fixed = repair!.project;
  expect(() => validateProject(structuredClone(fixed))).not.toThrow();
  expect(tablesOf(fixed).every((t) => tableIsValid(t))).toBe(true);
  expect(cellTexts(fixed)).toEqual(texts);
  expect(words(fixed).replace(/\|+/g, "|")).toBe(words(stored).replace(/\|+/g, "|"));
  expect(fixed.revision).toBe(stored.revision + 1);
  expect(fixed.entries[0].contentRevision).toBe((stored.entries[0].contentRevision ?? 0) + 1);
  expect(repair!.sections).toEqual(["Chapter Two"]);
  // Only the table changes: the paragraphs around it keep their stored JSON exactly.
  const blocks = (p: Project) => (p.entries[0].content.content ?? []).filter((b) => b.type !== "table");
  expect(blocks(fixed)).toEqual(blocks(stored));
  return fixed;
}

describe("OW-2: a malformed table is repaired on opening, nothing else", () => {
  it("a missing cell: the row is completed and merges elsewhere are kept", () => {
    const stored = withTable(table(row(cell("A1", { colspan: 2 }), cell("C1")), row(cell("A2"), cell("B2")), row(cell("A3"), cell("B3"), cell("C3"))));
    const fixed = expectRepaired(stored, ["A1", "C1", "A2", "B2", "A3", "B3", "C3"]);
    const t = tablesOf(fixed)[0];
    expect(t.child(0).child(0).attrs.colspan).toBe(2);
    expect(t.child(1).childCount).toBe(3);
  });

  it("a span too wide for the table", () => {
    const stored = withTable(table(row(cell("Wide", { colspan: 3 })), row(cell("L"), cell("R"))));
    expectRepaired(stored, ["Wide", "L", "R"]);
  });

  it("a span out of range (0 and 60) goes back to 1", () => {
    const stored = withTable(table(row(cell("Zero", { colspan: 0 }), cell("Tall", { rowspan: 60 })), row(cell("x"), cell("y"))));
    const fixed = expectRepaired(stored, ["Zero", "Tall", "x", "y"]);
    tablesOf(fixed)[0].descendants((n) => {
      if (n.type.spec.tableRole === "cell") expect([n.attrs.colspan, n.attrs.rowspan]).toEqual([1, 1]);
      return n.type.spec.tableRole !== "cell";
    });
  });

  it("a rowspan running past the last row", () => {
    const stored = withTable(table(row(cell("Long", { rowspan: 3 }), cell("b")), row(cell("c"))));
    expectRepaired(stored, ["Long", "b", "c"]);
  });

  it("widths that do not fit are dropped", () => {
    const stored = withTable(table(row(cell("a", { colwidth: [200000] }), cell("b", { colwidth: [-4] })), row(cell("c"), cell("d"))));
    const fixed = expectRepaired(stored, ["a", "b", "c", "d"]);
    tablesOf(fixed)[0].descendants((n) => {
      if (n.type.spec.tableRole === "cell") expect(n.attrs.colwidth == null || n.attrs.colwidth.every((w: number) => w >= 0 && w <= 100000)).toBe(true);
      return n.type.spec.tableRole !== "cell";
    });
  });

  it("ragged rows (3, 1 and 2 cells) are completed to a rectangle", () => {
    const stored = withTable(table(row(cell("a"), cell("b"), cell("c")), row(cell("d")), row(cell("e"), cell("f"))));
    const fixed = expectRepaired(stored, ["a", "b", "c", "d", "e", "f"]);
    tablesOf(fixed)[0].forEach((r) => expect(r.childCount).toBe(3));
  });

  it("an empty table (no rows, or a row with no cells) is not repaired: it refuses as today", () => {
    for (const empty of [table(), table(row(), row(cell("x")))]) {
      const stored = withTable(empty);
      let refusal: unknown;
      try {
        validateProject(structuredClone(stored));
      } catch (e) {
        refusal = e;
      }
      expect(refusal).toBeInstanceOf(Error);
      expect(refusal).not.toBeInstanceOf(TableShapeError);
      expect(repairProjectTables(stored)).toBeNull();
    }
  });

  it("a nested table refuses as today", () => {
    const nested = table(row({ type: "tableCell", content: [{ type: "blockquote", content: [table(row(cell("in")))] }]}), row(cell("a"), cell("b")));
    const stored = withTable(nested);
    expect(() => validateProject(structuredClone(stored))).toThrow("Tables cannot be nested.");
    expect(repairProjectTables(stored)).toBeNull();
  });

  it("a second, different fault anywhere refuses with today's message and no repair", () => {
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    const other = entry("section", "Pictures");
    other.content = { type: "doc", content: [{ type: "image", attrs: { assetId: "a".repeat(64), alt: 5 } }] };
    stored.entries.push(other);
    stored.order.push(other.id);
    expect(() => validateProject(structuredClone(stored))).toThrow(TODAY);
    expect(repairProjectTables(stored)).toBeNull();
  });

  it("a valid project is left alone", () => {
    expect(repairProjectTables(withTable(table(row(cell("a"), cell("b")))))).toBeNull();
  });

  it("comments stay on their words: inside a repaired table and after it, by either repair", () => {
    for (const t of [
      table(row(cell("Alpha cell"), cell("Beta cell")), row(cell("Gamma cell"))),
      table(row(cell("Alpha cell", { colspan: 0 }), cell("Beta cell")), row(cell("Gamma cell"))),
    ]) {
      const stored = withTable(t);
      const doc = schema.nodeFromJSON(stored.entries[0].content);
      const find = (quote: string) => {
        let at = -1;
        doc.descendants((n, pos) => {
          if (at < 0 && n.isText && n.text!.includes(quote)) at = pos + n.text!.indexOf(quote);
        });
        return { from: at, to: at + quote.length };
      };
      const ctx = (from: number, to: number) => ({
        prefix: doc.textBetween(Math.max(0, from - 48), from, "\n").slice(-48),
        suffix: doc.textBetween(to, Math.min(doc.content.size, to + 48), "\n").slice(0, 48),
      });
      const note = (id: string, quote: string): Annotation => {
        const { from, to } = find(quote);
        return { id, entryId: stored.entries[0].id, quote, text: "note", anchor: { version: 1, from, to, entryRevision: 0, ...ctx(from, to), status: "attached" } } as Annotation;
      };
      stored.annotations = [note("in", "Gamma"), note("after", "After the")];
      expect(resolveCommentAnchor(stored.annotations[0], doc)).not.toBeNull();
      const fixed = repairProjectTables(stored)!.project;
      const fixedDoc = schema.nodeFromJSON(fixed.entries[0].content);
      for (const a of fixed.annotations!) {
        expect(a.anchor?.status).toBe("attached");
        const range = resolveCommentAnchor(a, fixedDoc);
        expect(range).not.toBeNull();
        expect(fixedDoc.textBetween(range!.from, range!.to)).toBe(a.quote);
      }
    }
  });

  it("the notice is one plain sentence naming the section and where the earlier version is", () => {
    const one = tableRepairNotice(["Chapter Two"]);
    expect(one).toBe(`Repaired a table in “Chapter Two” -- the earlier version is kept in Snapshots & history as “${TABLE_REPAIR_SNAPSHOT}”.`);
    expect(tableRepairNotice(["A", "B", "C"])).toContain("tables in “A”, “B” and “C” --");
    expect(one.split(". ").length).toBe(1);
  });
});

describe("OW-5: a version restored with only a table fault is repaired, nothing else", () => {
  it("repairs the table, keeps the version's revision and names the version in the notice", () => {
    const version = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    const fix = repairForRestore(version, "Automatic recovery");
    expect(fix).not.toBeNull();
    expect(fix!.project.revision).toBe(version.revision);
    expect(cellTexts(fix!.project)).toEqual(["a", "b", "c"]);
    expect(() => validateProject(structuredClone(fix!.project))).not.toThrow();
    expect(fix!.notice).toBe("Repaired a table in “Chapter Two” -- the earlier version is kept in Snapshots & history as “Automatic recovery”.");
  });
  it("a healthy version or one with another fault is left to restore as before", () => {
    expect(repairForRestore(withTable(table(row(cell("a")))), "Mine")).toBeNull();
    const other = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    other.entries[0].title = " ";
    expect(repairForRestore(other, "Mine")).toBeNull();
  });
  it("a section restore never takes a comment to another sentence that holds its words", () => {
    const old = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    old.entries[0].content.content![0] = para("An old heron stood there.");
    old.entries[0].contentRevision = 2;
    const live = structuredClone(old);
    live.entries[0].content = { type: "doc", content: [para("Rain fell."), para("A new passage says heron again.")] };
    live.entries[0].contentRevision = 7;
    const doc = schema.nodeFromJSON(live.entries[0].content);
    const from = 13 + "A new passage says ".length;
    expect(doc.textBetween(from, from + 5)).toBe("heron");
    live.annotations = [{ id: "c", entryId: live.entries[0].id, quote: "heron", text: "note", resolved: false, createdAt: "2026-12-23T00:00:00.000Z", kind: "comment", anchor: createCommentAnchor(doc, from, from + 5, 7)! }];
    const fix = repairForRestore({ ...live, entries: [structuredClone(old.entries[0])] }, "Kept");
    const saved = withCommentRevisions(live, fix!.project); // what App's mutate does
    expect(saved.annotations![0].anchor!.status).toBe("detached");
  });
  it("a section or paragraph restore leaves every comment on its own words or detached, never on other words", () => {
    // The live section: more words before the table, a complete table, comments on live text (as App's restoreEntry sees it).
    const live = withTable(table(row(cell("Alpha"), cell("Beta")), row(cell("Gamma"), cell("Delta"))));
    const id = live.entries[0].id;
    live.entries[0].content.content![0] = para("Before the table. Added words here.");
    live.entries[0].contentRevision = 3;
    const doc = schema.nodeFromJSON(live.entries[0].content);
    const note = (key: string, quote: string): Annotation => {
      let from = -1;
      doc.descendants((n, pos) => {
        if (from < 0 && n.isText && n.text!.includes(quote)) from = pos + n.text!.indexOf(quote);
      });
      const to = from + quote.length;
      const prefix = doc.textBetween(Math.max(0, from - 48), from, "\n").slice(-48);
      const suffix = doc.textBetween(to, Math.min(doc.content.size, to + 48), "\n").slice(0, 48);
      return { id: key, entryId: id, quote, text: "note", anchor: { version: 1, from, to, entryRevision: 3, prefix, suffix, status: "attached" } } as Annotation;
    };
    live.annotations = [note("added", "Added words"), note("cell", "Gamma"), note("after", "After the")];
    // The kept section: the ragged table, one revision older.
    const old = { ...structuredClone(live.entries[0]), contentRevision: 2, content: withTable(table(row(cell("Alpha"), cell("Beta")), row(cell("Gamma")))).entries[0].content };
    const section = { ...live, entries: live.entries.map((e) => (e.id === id ? structuredClone(old) : e)) };
    const block = { id: "b", beforeIndex: 1, currentIndex: 1, status: "changed", beforeSpans: [], currentSpans: [], structuralChanges: [] } as AlignedBlock;
    const passage = applyRestorePatch(live, createRestorePatch(old, live.entries[0], live.revision, block)!);
    for (const composed of [section, passage]) {
      const fix = repairForRestore(composed, "Kept");
      expect(fix).not.toBeNull();
      const saved = withCommentRevisions(live, { ...fix!.project, revision: live.revision + 1 }); // what App's mutate does
      expect(() => validateProject(structuredClone(saved))).not.toThrow();
      const savedDoc = schema.nodeFromJSON(saved.entries[0].content);
      for (const a of saved.annotations!) {
        if (a.anchor?.status !== "attached") continue;
        const range = resolveCommentAnchor(a, savedDoc);
        expect(range, a.id).not.toBeNull();
        expect(savedDoc.textBetween(range!.from, range!.to), a.id).toBe(a.quote);
      }
    }
  });
});

/** A recovery-journal store whose keys are its own properties (the recovery code walks Object.keys), logging removals. */
function journalStore(entries: Record<string, string>, log: string[]): Storage {
  const store: Record<string, string> = { ...entries };
  Object.defineProperties(store, {
    getItem: { value: (k: string) => store[k] ?? null, configurable: true },
    setItem: { value: (k: string, v: string) => void (store[k] = v), configurable: true },
    removeItem: { value: (k: string) => void (log.push("remove " + k), delete store[k]), configurable: true },
  });
  return store as unknown as Storage;
}

// OW-6 (T1050): storage.open only reads; storage.settle keeps the stored original, reads it back, saves the repaired
// winner, and only then removes the journal. These cases were OW-2's storage.open cases, split over the two steps.
// E3: in between, the journal is kept as a recovery copy, made to hold the winner, and the saved winner is read back.
describe("OW-2/OW-6: storage.open reads only; storage.settle keeps the original before changing anything", () => {
  const mocked = vi.mocked(invoke);
  beforeEach(() => {
    mocked.mockReset();
    const map = new Map<string, string>();
    (globalThis as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, String(v)),
      removeItem: (k: string) => void map.delete(k),
      clear: () => map.clear(),
      key: (i: number) => [...map.keys()][i] ?? null,
      get length() {
        return map.size;
      },
    };
    setDesktopForTesting(false);
  });
  const none = () => journalStore({}, []);
  /** What the Mac store holds after `change`: with `origin: null` on every entry that had none. */
  const savedOver = (stored: Project, change: Change): Project => {
    const { entryIds, ...rest } = change.header;
    const byId = new Map([...stored.entries, ...change.entries].map((e) => [e.id, e]));
    return structuredClone({ ...rest, entries: entryIds.map((id) => ({ ...byId.get(id)!, origin: byId.get(id)!.origin ?? null })) }) as Project;
  };
  /** A working Mac store that holds `stored`; `fault` may answer (or refuse) a command in its place. */
  function mac(stored: Project, calls: string[] = [], fault: (cmd: string, now: Project) => unknown = () => undefined) {
    setDesktopForTesting(true);
    let now = stored;
    const sent: Change[] = [];
    mocked.mockImplementation(async (cmd: string, args?: unknown) => {
      calls.push(cmd);
      const answer = await fault(cmd, now);
      if (answer !== undefined) return answer;
      if (cmd === "load_project" || cmd === "read_project") return structuredClone(now);
      if (cmd === "load_version") return structuredClone(stored);
      if (cmd === "list_versions") return [];
      if (cmd === "create_snapshot") return "snap-1";
      if (cmd === "keep_recovery_copy") return "/kept.json";
      if (cmd === "save_changes") {
        sent.push((args as { change: Change }).change);
        now = savedOver(stored, sent.at(-1)!);
      }
      return undefined;
    });
    return sent;
  }

  it("browser preview: opening writes nothing; settling keeps the untouched original, saves once, and nothing on the next opening", async () => {
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    localStorage.setItem("folio.preview.project." + stored.id, JSON.stringify(stored));
    const first = await storage.open(stored.id);
    expect(first.refusal).toBeInstanceOf(TableShapeError);
    expect(first.project).toEqual(stored);
    expect(localStorage.length).toBe(1);
    const settled = await storage.settle(first.project, first.project, first.refusal, none());
    expect(settled!.notice).toContain("“Chapter Two”");
    expect(settled!.project.revision).toBe(stored.revision + 1);
    const snaps = await storage.versions(stored.id, false);
    expect(snaps.map((s) => s.name)).toEqual([TABLE_REPAIR_SNAPSHOT]);
    expect(await storage.version(stored.id, snaps[0].id, false)).toEqual(stored);
    const second = await storage.open(stored.id);
    const third = await storage.open(stored.id);
    expect(second.refusal).toBeUndefined();
    expect(third.refusal).toBeUndefined();
    expect(third.project.revision).toBe(stored.revision + 1);
    expect(await storage.versions(stored.id, false)).toHaveLength(1);
    // the strict paths are unchanged: load of the original shape still refuses, save of it still refuses
    const twin = { ...stored, id: crypto.randomUUID() };
    localStorage.setItem("folio.preview.project." + twin.id, JSON.stringify(twin));
    await expect(storage.load(twin.id)).rejects.toThrow(TODAY);
    await expect(storage.snapshot(twin.id, "Mine")).rejects.toThrow(TODAY);
    const { entries, ...header } = twin;
    await expect(
      storage.save({ header: { ...header, revision: 9, entryIds: entries.map((e) => e.id) }, entries, baseRevision: 1 }),
    ).rejects.toThrow(TODAY);
  });

  it("desktop: open only loads; settle snapshots, reads back, compares, saves the next revision with only the repaired section, then removes the journal", async () => {
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    const calls: string[] = [];
    const sent = mac(stored, calls, (cmd) => (cmd === "list_versions" ? [{ id: "other", name: "Mine", createdAt: "2026-12-01" }] : undefined));
    const opened = await storage.open(stored.id);
    expect(calls).toEqual(["load_project"]);
    const journal = journalStore({ ["folio.recovery." + stored.id]: "{}" }, calls);
    const settled = await storage.settle(opened.project, opened.project, opened.refusal, journal);
    expect(calls).toEqual([
      "load_project", "list_versions", "create_snapshot", "load_version", "keep_recovery_copy", "save_changes", "read_project",
      "remove folio.recovery." + stored.id,
    ]);
    expect(mocked.mock.calls[2][1]).toEqual({ id: stored.id, name: TABLE_REPAIR_SNAPSHOT });
    const kept = mocked.mock.calls[4][1] as { id: string; copy: string };
    expect(kept.id).toBe(stored.id);
    expect(JSON.parse(kept.copy)).toMatchObject({ of: "journal", projectId: stored.id, header: "{}", entries: {} });
    expect(sent).toHaveLength(1);
    expect(sent[0].baseRevision).toBe(stored.revision);
    expect(sent[0].header.revision).toBe(stored.revision + 1);
    expect(sent[0].entries.map((e) => e.id)).toEqual([stored.entries[0].id]);
    expect(settled!.notice).toContain("Chapter Two");
  });

  it("desktop: if the original cannot be kept, nothing is saved, the journal stays and today's message stands", async () => {
    setDesktopForTesting(true);
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    for (const fault of ["snapshot fails", "snapshot differs"]) {
      const calls: string[] = [];
      mocked.mockReset();
      mocked.mockImplementation(async (cmd: string) => {
        calls.push(cmd);
        if (cmd === "load_project") return structuredClone(stored);
        if (cmd === "list_versions") return [];
        if (cmd === "create_snapshot") {
          if (fault === "snapshot fails") throw new Error("disk full");
          return "snap-1";
        }
        if (cmd === "load_version") return { ...structuredClone(stored), title: "Something else" };
        return undefined;
      });
      const opened = await storage.open(stored.id);
      const journal = journalStore({ ["folio.recovery." + stored.id]: "{}" }, calls);
      await expect(storage.settle(opened.project, opened.project, opened.refusal, journal)).rejects.toThrow(TODAY);
      expect(calls).not.toContain("save_changes");
      expect(journal.getItem("folio.recovery." + stored.id)).toBe("{}");
    }
  });

  it("desktop: a save that keeps failing reuses the first snapshot instead of keeping one per opening, and keeps the journal", async () => {
    setDesktopForTesting(true);
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    const kept: { id: string; name: string; createdAt: string; project: Project }[] = [];
    mocked.mockImplementation(async (cmd: string, args?: unknown) => {
      const a = args as { key?: string; name?: string };
      if (cmd === "load_project") return structuredClone(stored);
      if (cmd === "list_versions") return kept.map(({ id, name, createdAt }) => ({ id, name, createdAt }));
      if (cmd === "create_snapshot") {
        kept.push({ id: "snap-" + kept.length, name: a.name!, createdAt: "now", project: structuredClone(stored) });
        return kept.at(-1)!.id;
      }
      if (cmd === "load_version") return structuredClone(kept.find((v) => v.id === a.key)!.project);
      if (cmd === "save_changes") throw new Error("An image in this edit is missing from the project's storage");
      return undefined;
    });
    const log: string[] = [];
    const journal = journalStore({ ["folio.recovery." + stored.id]: "{}" }, log);
    for (let i = 0; i < 2; i++) {
      const opened = await storage.open(stored.id);
      await expect(storage.settle(opened.project, opened.project, opened.refusal, journal)).rejects.toThrow(TODAY);
    }
    expect(kept).toHaveLength(1);
    expect(log).toEqual([]);
    expect(journal.getItem("folio.recovery." + stored.id)).toBe("{}");
  });

  it("OW-5 desktop: a kept snapshot that never reads back the same is not kept again on every opening", async () => {
    setDesktopForTesting(true);
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    const kept: { id: string; name: string; createdAt: string }[] = [];
    mocked.mockImplementation(async (cmd: string, args?: unknown) => {
      if (cmd === "load_project") return structuredClone(stored);
      if (cmd === "list_versions") return [...kept];
      if (cmd === "create_snapshot") {
        kept.push({ id: "snap-" + kept.length, name: (args as { name: string }).name, createdAt: "now" });
        return kept.at(-1)!.id;
      }
      // The read-back differs every time (the same revision, other data).
      if (cmd === "load_version") return { ...structuredClone(stored), title: "Something else" };
      return undefined;
    });
    for (let i = 0; i < 3; i++) {
      const opened = await storage.open(stored.id);
      await expect(storage.settle(opened.project, opened.project, opened.refusal, none())).rejects.toThrow(TODAY);
    }
    expect(kept).toHaveLength(1);
    expect(mocked.mock.calls.map((c) => c[0])).not.toContain("save_changes");
  });

  it("any other refusal is unchanged and keeps nothing", async () => {
    setDesktopForTesting(true);
    const stored = withTable(table(row(cell("a"))));
    stored.entries[0].title = " ";
    mocked.mockImplementation(async () => structuredClone(stored));
    await expect(storage.open(stored.id)).rejects.toThrow("Project contains an invalid entry.");
    expect(mocked.mock.calls.map((c) => c[0])).toEqual(["load_project"]);
  });

  it("OW-6 desktop: a healthy winner (a journal that rewrote the table) settles to null and writes nothing", async () => {
    setDesktopForTesting(true);
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    mocked.mockImplementation(async () => structuredClone(stored));
    const opened = await storage.open(stored.id);
    const healthy = { ...withTable(table(row(cell("a"), cell("b")), row(cell("c"), cell("d")))), id: stored.id, revision: stored.revision + 1 };
    const log: string[] = [];
    expect(await storage.settle(opened.project, healthy, opened.refusal, journalStore({ ["folio.recovery." + stored.id]: "{}" }, log))).toBeNull();
    expect(mocked.mock.calls.map((c) => c[0])).toEqual(["load_project"]);
    expect(log).toEqual([]);
  });

  it("OW-6 desktop: a damaged journal copy that won keeps the STORED original as the snapshot and saves at its own revision + 1", async () => {
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    const calls: string[] = [];
    const sent = mac(stored, calls);
    const opened = await storage.open(stored.id);
    const journalCopy = structuredClone(stored);
    journalCopy.revision = stored.revision + 3;
    journalCopy.entries[0].content.content!.unshift(para("Unsaved words."));
    const journal = journalStore({ ["folio.recovery." + stored.id]: "{}", [`folio.recovery-entry.${stored.id}.${stored.entries[0].id}`]: "{}" }, calls);
    const settled = await storage.settle(opened.project, journalCopy, opened.refusal, journal);
    expect(mocked.mock.calls.find((c) => c[0] === "create_snapshot")![1]).toEqual({ id: stored.id, name: TABLE_REPAIR_SNAPSHOT });
    expect(sent[0].baseRevision).toBe(stored.revision);
    expect(sent[0].header.revision).toBe(stored.revision + 4);
    expect(JSON.stringify(sent[0].entries)).toContain("Unsaved words.");
    expect(settled!.project.revision).toBe(stored.revision + 4);
    expect(calls.slice(calls.indexOf("read_project") + 1).sort()).toEqual(
      ["remove folio.recovery." + stored.id, `remove folio.recovery-entry.${stored.id}.${stored.entries[0].id}`].sort(),
    );
    expect(Object.keys(journal)).toEqual([]);
  });

  describe("E3: a stop on the way", () => {
    const damaged = () => withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    const header = (p: Project) => "folio.recovery." + p.id;
    /** A journal at the stored revision + 1 with words of its own, as the save queue writes it. */
    function journalOf(p: Project, log: string[] = []) {
      const copy = structuredClone(p);
      copy.revision += 1;
      copy.entries[0].content.content!.unshift(para("Unsaved words."));
      const { entries, ...rest } = copy;
      const texts = {
        [header(p)]: JSON.stringify({ ...rest, entryIds: entries.map((e) => e.id), journaled: [entries[0].id] }),
        [`folio.recovery-entry.${p.id}.${entries[0].id}`]: JSON.stringify(entries[0]),
      };
      return { copy, texts, journal: journalStore(texts, log) };
    }
    const now = (journal: Storage) => ({ ...(journal as unknown as Record<string, string>) });

    it("a store that gives back a different valid project: nothing opens, and the next opening asks between it and the winner", async () => {
      const stored = damaged();
      const { copy, journal } = journalOf(stored);
      let other: Project | undefined;
      mac(stored, [], (cmd, saved) => (cmd === "read_project" ? (other = { ...structuredClone(saved), title: "Something else" }) : undefined));
      const opened = await storage.open(stored.id);
      await expect(storage.settle(opened.project, copy, opened.refusal, journal)).rejects.toBeInstanceOf(ReadBackMismatch);
      const winner = recover(null, journal, stored.id)!;
      expect(winner.revision).toBe(copy.revision + 1);
      expect(JSON.stringify(winner)).toContain("Unsaved words.");
      expect(() => validateProject(structuredClone(winner))).not.toThrow();
      expect(() => recover(other!, journal)).toThrow(RecoveryConflict);
    });

    it("a journal that cannot be kept: nothing is saved, the journal is as it was, and the reason is told", async () => {
      const stored = damaged();
      const { copy, texts, journal } = journalOf(stored);
      const calls: string[] = [];
      mac(stored, calls, (cmd) => (cmd === "keep_recovery_copy" ? Promise.reject("This recovery copy is too large to keep.") : undefined));
      const opened = await storage.open(stored.id);
      await expect(storage.settle(opened.project, copy, opened.refusal, journal)).rejects.toBe("This recovery copy is too large to keep.");
      expect(calls).not.toContain("save_changes");
      expect(now(journal)).toEqual(texts);
    });

    it("a save that fails puts the journal's old text back and throws today's message", async () => {
      const stored = damaged();
      const { copy, texts, journal } = journalOf(stored);
      let during: Project | null = null;
      mac(stored, [], (cmd) => {
        if (cmd !== "save_changes") return undefined;
        during = recover(null, journal, stored.id);
        throw new Error("disk full");
      });
      const opened = await storage.open(stored.id);
      await expect(storage.settle(opened.project, copy, opened.refusal, journal)).rejects.toThrow(TODAY);
      expect(during!.revision).toBe(copy.revision + 1);
      expect(now(journal)).toEqual(texts);
    });

    it("a journal that changes on the way is not removed", async () => {
      for (const at of ["create_snapshot", "save_changes"]) {
        const stored = damaged();
        const log: string[] = [];
        const { copy, journal } = journalOf(stored, log);
        const added = `folio.recovery-entry.${stored.id}.new`;
        const calls: string[] = [];
        mac(stored, calls, (cmd) => void (cmd === at && journal.setItem(added, "typed since")));
        const opened = await storage.open(stored.id);
        await expect(storage.settle(opened.project, copy, opened.refusal, journal)).rejects.toBeInstanceOf(JournalChanged);
        expect(calls.includes("save_changes")).toBe(at === "save_changes");
        expect(journal.getItem(added)).toBe("typed since");
        expect(log).toEqual([]);
      }
    });

    it("a journal the caller has shown and kept is not kept twice, and one nobody was shown is not touched", async () => {
      const stored = damaged();
      const { copy, texts, journal } = journalOf(stored);
      const calls: string[] = [];
      mac(stored, calls);
      const opened = await storage.open(stored.id);
      await expect(storage.settle(opened.project, copy, opened.refusal, journal, null)).rejects.toBeInstanceOf(JournalChanged);
      expect(calls).not.toContain("save_changes");
      expect(now(journal)).toEqual(texts);
      expect(await storage.settle(opened.project, copy, opened.refusal, journal, collectJournal(journal, stored.id))).not.toBeNull();
      expect(calls).not.toContain("keep_recovery_copy");
      expect(now(journal)).toEqual({});
    });

    it("entries without a header are kept before they go", async () => {
      const stored = damaged();
      const stray = `folio.recovery-entry.${stored.id}.old`;
      const journal = journalStore({ [stray]: "left by a crash" }, []);
      let refuse = true;
      const calls: string[] = [];
      mac(stored, calls, (cmd) => (cmd === "keep_recovery_copy" && refuse ? Promise.reject("disk full") : undefined));
      const opened = await storage.open(stored.id);
      await expect(storage.settle(opened.project, opened.project, opened.refusal, journal)).rejects.toBe("disk full");
      expect(calls).not.toContain("save_changes");
      expect(now(journal)).toEqual({ [stray]: "left by a crash" });
      refuse = false;
      await storage.settle(opened.project, opened.project, opened.refusal, journal);
      const kept = mocked.mock.calls.filter((c) => c[0] === "keep_recovery_copy").at(-1)![1] as { copy: string };
      expect(JSON.parse(kept.copy)).toMatchObject({ header: "", entries: { [stray]: "left by a crash" } });
      expect(now(journal)).toEqual({});
    });

    it("entries without a header are kept before the journal holds the winner, also when the caller saw no journal", async () => {
      for (const seen of [undefined, null]) {
        const stored = damaged();
        const stray = `folio.recovery-entry.${stored.id}.old`;
        const journal = journalStore({ [stray]: "left by a crash" }, []);
        let atKeep: Record<string, string> | undefined;
        mac(stored, [], (cmd) => void (cmd === "keep_recovery_copy" && (atKeep = now(journal))));
        const opened = await storage.open(stored.id);
        await storage.settle(opened.project, opened.project, opened.refusal, journal, seen);
        expect(atKeep).toEqual({ [stray]: "left by a crash" });
        expect(now(journal)).toEqual({});
      }
    });

    it("entries without a header that change while they are being kept are not removed", async () => {
      const stored = damaged();
      const stray = `folio.recovery-entry.${stored.id}.old`;
      for (const [key, text] of [[stray, "typed since"], [stray + "er", "one more"]]) {
        const calls: string[] = [];
        const journal = journalStore({ [stray]: "left by a crash" }, calls);
        mac(stored, calls, (cmd) => void (cmd === "keep_recovery_copy" && journal.setItem(key, text)));
        const opened = await storage.open(stored.id);
        await expect(storage.settle(opened.project, opened.project, opened.refusal, journal)).rejects.toBeInstanceOf(JournalChanged);
        expect(calls.at(-1)).toBe("keep_recovery_copy");
        expect(now(journal)).toEqual({ [stray]: "left by a crash", [key]: text });
      }
    });

    /** Storage without room for a whole project: what is in it stays, and smaller texts still fit. */
    function crowded(journal: Storage) {
      const set = journal.setItem.bind(journal);
      Object.defineProperty(journal, "setItem", {
        value: (k: string, v: string) => {
          if (v.includes('"entries":')) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
          set(k, v);
        },
      });
      return journal;
    }

    it.each(["no journal", "a newer journal", "a damaged journal"])("no room to hold the winner, %s: opens the first time, and the journal goes last", async (state) => {
      const stored = damaged();
      const { copy, texts } = journalOf(stored);
      const calls: string[] = [];
      if (state === "a damaged journal") texts[header(stored)] = "{broken";
      const start = state === "no journal" ? {} : texts;
      const journal = crowded(journalStore(start, calls));
      let atRead: Record<string, string> | undefined;
      mac(stored, calls, (cmd) => void (cmd === "read_project" && (atRead = now(journal))));
      const opened = await storage.open(stored.id);
      const winner = state === "a newer journal" ? copy : opened.project;
      const settled = await storage.settle(opened.project, winner, opened.refusal, journal);
      expect(settled!.project.revision).toBe(winner.revision + 1);
      expect(atRead).toEqual(start);
      expect(now(journal)).toEqual({});
      expect(calls.filter((c) => c === "keep_recovery_copy")).toHaveLength(state === "no journal" ? 0 : 1);
      expect(calls.slice(calls.indexOf("read_project") + 1).every((c) => c.startsWith("remove "))).toBe(true);
      expect(calls.some((c, i) => c.startsWith("remove ") && i < calls.indexOf("read_project"))).toBe(false);
    });

    it("no room to hold the winner and something else goes wrong: the journal stays byte for byte", async () => {
      const wrong: [string, (cmd: string, saved: Project) => unknown, (e: unknown) => boolean][] = [
        ["the save fails", (cmd) => (cmd === "save_changes" ? Promise.reject("disk full") : undefined), (e) => String(e).includes(TODAY)],
        ["another project comes back", (cmd, saved) => (cmd === "read_project" ? { ...structuredClone(saved), title: "Other" } : undefined), (e) => e instanceof ReadBackMismatch],
      ];
      for (const [what, fault, told] of wrong) {
        const stored = damaged();
        const { copy, texts, journal } = journalOf(stored);
        mac(stored, [], fault);
        const opened = await storage.open(stored.id);
        const error = await storage.settle(opened.project, copy, opened.refusal, crowded(journal)).catch((e) => e);
        expect(told(error), what).toBe(true);
        expect(now(journal), what).toEqual(texts);
      }
    });

    it("no room to hold the winner: a journal that is new or changed since is never removed", async () => {
      for (const start of ["no journal", "a newer journal"]) {
        const stored = damaged();
        const { copy, texts } = journalOf(stored);
        const log: string[] = [];
        const before = start === "no journal" ? {} : texts;
        const journal = crowded(journalStore(before, log));
        const added = `folio.recovery-entry.${stored.id}.new`;
        mac(stored, [], (cmd) => void (cmd === "save_changes" && journal.setItem(added, "typed since")));
        const opened = await storage.open(stored.id);
        await expect(storage.settle(opened.project, copy, opened.refusal, journal)).rejects.toBeInstanceOf(JournalChanged);
        expect(now(journal)).toEqual({ ...before, [added]: "typed since" });
        expect(log).toEqual([]);
      }
    });

    // The reviewer's broken-off openings, small: the app stops, or a step fails, at every step in turn; then a cold start.
    const states = ["no journal", "a newer journal", "an older journal", "a damaged journal", "entries without a header"] as const;
    describe.each(states.flatMap((state) => [true, false].map((room) => ({ state, room }))))("$state, room to hold the winner: $room", ({ state, room }) => {
      const TYPED = "Unsaved words.", SAVED = "Before the table.";
      function machine() {
        const stored = { ...damaged(), revision: 5 };
        const { texts } = journalOf({ ...stored, revision: state === "an older journal" ? 3 : 5 });
        const entryText = Object.keys(texts)[1];
        texts[entryText] = texts[entryText].replace(SAVED, "Same place.");
        if (state === "a damaged journal") texts[header(stored)] = "{broken";
        if (state === "entries without a header") delete texts[header(stored)];
        const journal = journalStore(state === "no journal" ? {} : texts, []);
        if (!room) crowded(journal);
        let store: Project = stored;
        const files: string[] = [];
        const m = { steps: 0, at: 0, how: "", dead: false, swap: false, asked: false };
        const step = <T,>(run: () => T): T => {
          if (m.dead) throw new Error("the app has stopped");
          const mine = ++m.steps === m.at;
          if (mine && m.how === "fails") throw new Error("refused");
          if (mine && m.how === "stops before") m.dead = true;
          if (m.dead) throw new Error("the app has stopped");
          const answer = run();
          if (mine && m.how === "stops after") m.dead = true;
          if (mine) throw new Error("after the step");
          return answer;
        };
        for (const name of ["setItem", "removeItem"] as const) {
          const real = (journal[name] as (...a: string[]) => void).bind(journal);
          Object.defineProperty(journal, name, { value: (...a: string[]) => step(() => real(...a)) });
        }
        setDesktopForTesting(true);
        mocked.mockImplementation(async (cmd: string, args?: unknown) =>
          step(() => {
            const a = args as { copy: string; change: Change };
            if (cmd === "load_project" || cmd === "read_project") return structuredClone(store);
            if (cmd === "list_versions") return [];
            if (cmd === "create_snapshot") return void files.push(JSON.stringify(store));
            if (cmd === "load_version") return JSON.parse(files.at(-1)!);
            if (cmd === "keep_recovery_copy") return void files.push(a.copy);
            if (cmd === "save_changes") {
              if (a.change.header.revision > store.revision) files.push(JSON.stringify(store)); // Recovery history
              store = savedOver(store, a.change);
              if (m.swap) store.entries[0].content = { type: "doc", content: [para("Other words.")] };
            }
            return undefined;
          }),
        );
        /** App's open, up to the first save; a damaged journal is set aside, as its dialog offers. */
        const open = async () => {
          const queue = new SaveQueue((c) => storage.save(c), journal, () => {});
          const { project, refusal } = await storage.open(stored.id);
          let winner = project;
          try {
            winner = queue.open(stored.id, structuredClone(project), refusal ? storage.repairable : undefined)!;
          } catch (e) {
            if (!(e instanceof DamagedJournal)) throw e;
            m.asked = true;
            if (!refusal) clearJournalIfUnchanged(journal, collectJournal(journal, stored.id)!);
          }
          const settled = refusal ? await storage.settle(project, winner, refusal, journal) : null;
          if (settled) return settled.project;
          if (journal.getItem(header(stored))) {
            queue.enqueue(winner);
            await queue.flush();
          }
          return winner;
        };
        const everything = () => [...Object.values(now(journal)), ...files, JSON.stringify(store)].join("\n");
        return { m, open, everything, store: () => store, headerNow: () => journal.getItem(header(stored)) };
      }

      it.each(["stops before", "stops after", "fails", "reports a failure after"])("%s, at every step: no words are lost and the next opening is right", async (how) => {
        const clean = machine();
        await clean.open();
        expect(clean.m.steps).toBeGreaterThan(5);
        for (let at = 1; at <= clean.m.steps; at++) {
          const box = machine();
          Object.assign(box.m, { at, how });
          await box.open().catch(() => {});
          const words = state === "no journal" ? [SAVED] : [SAVED, TYPED];
          for (const w of words) expect(box.everything(), `step ${at}: ${w}`).toContain(w);
          Object.assign(box.m, { at: 0, dead: false });
          const opened = JSON.stringify(await box.open());
          const [right, other] = state === "a newer journal" ? [TYPED, SAVED] : [SAVED, TYPED];
          expect(opened, `step ${at}`).toContain(right);
          expect(opened, `step ${at}`).not.toContain(other);
          expect(() => validateProject(structuredClone(box.store()))).not.toThrow();
          expect(box.headerNow()).toBeNull();
          for (const w of words) expect(box.everything(), `step ${at}, opened again: ${w}`).toContain(w);
        }
      });

      it("the store holds another valid project: this opening stops; the next one asks between the two only if the winner was held", async () => {
        const box = machine();
        box.m.swap = true;
        await expect(box.open()).rejects.toBeInstanceOf(ReadBackMismatch);
        Object.assign(box.m, { swap: false, asked: false });
        if (room) await expect(box.open()).rejects.toBeInstanceOf(RecoveryConflict);
        else {
          expect(JSON.stringify(await box.open())).toContain("Other words.");
          expect(box.m.asked).toBe(state !== "no journal" && state !== "entries without a header");
        }
        for (const w of state === "no journal" ? [SAVED] : [SAVED, TYPED]) expect(box.everything()).toContain(w);
      });
    });
  });

  it("OW-6 browser preview: the snapshot is the stored copy, and the stored copy goes to Recovery history when the journal copy is saved", async () => {
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    localStorage.setItem("folio.preview.project." + stored.id, JSON.stringify(stored));
    const opened = await storage.open(stored.id);
    const journalCopy = structuredClone(stored);
    journalCopy.revision = stored.revision + 1;
    journalCopy.entries[0].content.content!.unshift(para("Unsaved words."));
    await storage.settle(opened.project, journalCopy, opened.refusal, none());
    const [snap] = await storage.versions(stored.id, false);
    expect(await storage.version(stored.id, snap.id, false)).toEqual(stored);
    expect(await storage.version(stored.id, String(stored.revision), true)).toEqual(stored);
    expect(JSON.stringify(await storage.load(stored.id))).toContain("Unsaved words.");
  });

  it("OW-6: a winner that cannot be repaired is refused with today's message and nothing is written", async () => {
    setDesktopForTesting(true);
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    mocked.mockImplementation(async () => structuredClone(stored));
    const opened = await storage.open(stored.id);
    const twoFaults = structuredClone(stored);
    twoFaults.entries[0].title = " ";
    await expect(storage.settle(opened.project, twoFaults, opened.refusal, none())).rejects.toThrow(TODAY);
    expect(mocked.mock.calls.map((c) => c[0])).toEqual(["load_project"]);
  });
});

describe("OW-7: the repair never changes the copy it is given", () => {
  it("an unsafe font value beside a ragged table is cleaned in the repaired copy only", () => {
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    (stored.entries[0].content.content![0].content![0] as JSONContent).marks = [{ type: "textFormat", attrs: { fontFamily: "a;b", fontSize: null } }];
    const before = JSON.stringify(stored);
    const repair = repairProjectTables(stored);
    expect(repair).not.toBeNull();
    expect(JSON.stringify(stored)).toBe(before);
    expect(JSON.stringify(repair!.project)).not.toContain("a;b");
    const restored = repairForRestore(stored, "Mine");
    expect(restored).not.toBeNull();
    expect(JSON.stringify(stored)).toBe(before);
  });
});
