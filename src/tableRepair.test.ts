import { describe, it, expect, vi, beforeEach } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { getSchema, type JSONContent } from "@tiptap/core";
import { documentExtensions } from "./editor/extensions";
import { resolveCommentAnchor, withCommentRevisions } from "./editor/commentAnchors";
import { applyRestorePatch, createRestorePatch, type AlignedBlock } from "./organization/revisionDiff";
import { tableIsValid } from "./editor/tables";
import { entry, newProject, validateProject, TableShapeError, type Annotation, type Project } from "./model";
import { repairForRestore, repairProjectTables, tableRepairNotice, TABLE_REPAIR_SNAPSHOT } from "./tableRepair";
import { storage, setDesktopForTesting } from "./storage";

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

/** A recovery-journal store whose keys are its own properties (discardJournal walks Object.keys), logging removals. */
function journalStore(entries: Record<string, string>, log: string[]): Storage {
  const store: Record<string, string> = { ...entries };
  Object.defineProperties(store, {
    getItem: { value: (k: string) => store[k] ?? null },
    setItem: { value: (k: string, v: string) => void (store[k] = v) },
    removeItem: { value: (k: string) => void (log.push("remove " + k), delete store[k]) },
  });
  return store as unknown as Storage;
}

// OW-6 (T1050): storage.open only reads; storage.settle keeps the stored original, reads it back, saves the repaired
// winner, and only then removes the journal. These cases were OW-2's storage.open cases, split over the two steps.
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
    setDesktopForTesting(true);
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    const calls: string[] = [];
    let change: { header: { revision: number }; entries: { id: string }[]; baseRevision: number | null } | undefined;
    mocked.mockImplementation(async (cmd: string, args?: unknown) => {
      calls.push(cmd);
      if (cmd === "load_project") return structuredClone(stored);
      if (cmd === "list_versions") return [{ id: "other", name: "Mine", createdAt: "2026-12-01" }];
      if (cmd === "create_snapshot") return "snap-1";
      if (cmd === "load_version") return structuredClone(stored);
      if (cmd === "save_changes") change = (args as { change: typeof change }).change;
      return undefined;
    });
    const opened = await storage.open(stored.id);
    expect(calls).toEqual(["load_project"]);
    const journal = journalStore({ ["folio.recovery." + stored.id]: "{}" }, calls);
    const settled = await storage.settle(opened.project, opened.project, opened.refusal, journal);
    expect(calls).toEqual(["load_project", "list_versions", "create_snapshot", "load_version", "save_changes", "remove folio.recovery." + stored.id]);
    expect(mocked.mock.calls[2][1]).toEqual({ id: stored.id, name: TABLE_REPAIR_SNAPSHOT });
    expect(change!.baseRevision).toBe(stored.revision);
    expect(change!.header.revision).toBe(stored.revision + 1);
    expect(change!.entries.map((e) => e.id)).toEqual([stored.entries[0].id]);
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
    setDesktopForTesting(true);
    const stored = withTable(table(row(cell("a"), cell("b")), row(cell("c"))));
    const calls: string[] = [];
    let change: { header: { revision: number }; entries: Project["entries"]; baseRevision: number | null } | undefined;
    mocked.mockImplementation(async (cmd: string, args?: unknown) => {
      calls.push(cmd);
      if (cmd === "load_project" || cmd === "load_version") return structuredClone(stored);
      if (cmd === "list_versions") return [];
      if (cmd === "create_snapshot") return "snap-1";
      if (cmd === "save_changes") change = (args as { change: typeof change }).change;
      return undefined;
    });
    const opened = await storage.open(stored.id);
    const journalCopy = structuredClone(stored);
    journalCopy.revision = stored.revision + 3;
    journalCopy.entries[0].content.content!.unshift(para("Unsaved words."));
    const journal = journalStore({ ["folio.recovery." + stored.id]: "{}", [`folio.recovery-entry.${stored.id}.${stored.entries[0].id}`]: "{}" }, calls);
    const settled = await storage.settle(opened.project, journalCopy, opened.refusal, journal);
    expect(mocked.mock.calls.find((c) => c[0] === "create_snapshot")![1]).toEqual({ id: stored.id, name: TABLE_REPAIR_SNAPSHOT });
    expect(change!.baseRevision).toBe(stored.revision);
    expect(change!.header.revision).toBe(stored.revision + 4);
    expect(JSON.stringify(change!.entries)).toContain("Unsaved words.");
    expect(settled!.project.revision).toBe(stored.revision + 4);
    expect(calls.slice(calls.indexOf("save_changes") + 1).sort()).toEqual(
      ["remove folio.recovery." + stored.id, `remove folio.recovery-entry.${stored.id}.${stored.entries[0].id}`].sort(),
    );
    expect(Object.keys(journal)).toEqual([]);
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
