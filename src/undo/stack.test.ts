import { describe, expect, it, vi } from "vitest";
import { newProject, type Project } from "../model";
import type { AppContext } from "../actions/context";
import { canRedo, canUndo, clearUndo, lastUndoAt, onUndone, pushUndo, redoLast, undoLast } from "./stack";
import { withCommentRevisions } from "../editor/commentAnchors";

describe("project undo stack", () => {
  it("restores the saved project with a new revision", () => {
    clearUndo();
    const before = newProject("Before");
    const changed = { ...before, title: "After", revision: before.revision + 1 };
    const ctx = {
      project: changed,
      mutate: vi.fn((change: (p: typeof changed) => typeof changed) => {
        const next = change(ctx.project);
        ctx.project = { ...next, revision: ctx.project.revision + 1 };
      }),
    } as unknown as AppContext & { project: typeof changed };

    pushUndo({ label: "Rename project", before, after: changed.revision, at: 1000 });
    expect(undoLast(ctx)).toBe(true);
    expect(ctx.project.title).toBe("Before");
    expect(ctx.project.revision).toBe(changed.revision + 1);
    expect(lastUndoAt()).toBe(0);
  });

  it("syncs the active editor on content restore without adding editor history", () => {
    clearUndo();
    const before = newProject("Before");
    const active = before.entries[0];
    const currentContent = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "after" }] }],
    } as typeof active.content;
    const changed = {
      ...before,
      revision: before.revision + 1,
      entries: before.entries.map((entry) =>
        entry.id === active.id ? { ...entry, content: currentContent, text: "after" } : entry,
      ),
    };
    const transaction = { setMeta: vi.fn() };
    const run = vi.fn();
    const chain: {
      setContent: ReturnType<typeof vi.fn>;
      command: ReturnType<typeof vi.fn>;
      run: typeof run;
    } = { setContent: vi.fn(), command: vi.fn(), run };
    chain.setContent.mockReturnValue(chain);
    chain.command.mockImplementation((callback: (args: { tr: typeof transaction }) => boolean) => {
      callback({ tr: transaction });
      return chain;
    });
    const editor = { chain: () => chain };
    const ctx = {
      project: changed,
      activeEntryId: active.id,
      editor,
      mutate: vi.fn(),
    } as unknown as AppContext;

    pushUndo({ label: "Delete footnote", before, after: changed.revision, at: 1000 });
    expect(undoLast(ctx)).toBe(true);
    expect(chain.setContent).toHaveBeenCalledWith(active.content, { emitUpdate: false });
    expect(transaction.setMeta).toHaveBeenCalledWith("addToHistory", false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("folds repeated changes with the same label inside one second", () => {
    clearUndo();
    const before = newProject("Before");
    pushUndo({ label: "Ruler: top", before, after: before.revision + 1, at: 1000 });
    pushUndo({ label: "Ruler: top", before: { ...before, title: "intermediate", revision: before.revision + 1 }, after: before.revision + 2, at: 1900 });
    expect(lastUndoAt()).toBe(1900);
    const mutate = vi.fn();
    const ctx = { project: { ...before, title: "final", revision: before.revision + 2 }, mutate } as unknown as AppContext;
    undoLast(ctx);
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0](ctx.project!).title).toBe("Before");
  });

  it("keeps only the latest twenty changes", () => {
    clearUndo();
    const before = newProject("Before");
    for (let i = 0; i < 21; i++) pushUndo({ label: `Change ${i}`, before, after: before.revision, at: i + 1 });
    const ctx = { project: before, mutate: vi.fn() } as unknown as AppContext;
    expect(undoLast(ctx)).toBe(true);
    expect(lastUndoAt()).toBe(20);
  });
  it("refuses once the project has changed since the undoable change, and clears the stack", () => {
    clearUndo();
    const before = newProject("Before");
    pushUndo({ label: "Delete section", before, after: before.revision + 1, at: 1000 });
    const mutate = vi.fn();
    const later = { ...before, revision: before.revision + 2 };
    expect(canUndo(before.id, later.revision)).toBe(false);
    expect(canUndo(before.id, before.revision + 1)).toBe(true);
    const ctx = { project: later, mutate } as unknown as AppContext;
    expect(undoLast(ctx)).toBe(false);
    expect(mutate).not.toHaveBeenCalled();
    expect(lastUndoAt()).toBe(0);
  });

  it("a folded entry is current only at the revision of its last change", () => {
    clearUndo();
    const before = newProject("Before");
    pushUndo({ label: "Ruler: top", before, after: before.revision + 1, at: 1000 });
    pushUndo({ label: "Ruler: top", before: { ...before, revision: before.revision + 1 }, after: before.revision + 2, at: 1500 });
    expect(canUndo(before.id, before.revision + 1)).toBe(false);
    expect(canUndo(before.id, before.revision + 2)).toBe(true);
  });
});

// A small stand-in for App.tsx: `mutate` bumps the revision by one, as App's does, and an
// undoable change pushes its entry with the project it started from, as App's mutate does.
function harness() {
  clearUndo();
  let time = 10_000;
  const h = {
    project: { ...newProject("Doc"), title: "" } as Project,
    ctx: undefined as unknown as AppContext,
    tick(ms: number) { time += ms; },
    change(label: string, title: string, extra?: { discrete?: boolean; group?: string }) {
      const before = h.project;
      pushUndo({ label, before, after: before.revision + 1, at: time, ...extra });
      h.project = { ...before, title, revision: before.revision + 1 };
    },
    /** Any change that is not on the stack: typing, a rename, a ruler key, autosave's own bump. */
    foreign(title: string) {
      h.project = { ...h.project, title, revision: h.project.revision + 1 };
    },
    undo() { return undoLast(h.ctx); },
    redo() { return redoLast(h.ctx); },
  };
  h.ctx = {
    get project() { return h.project; },
    mutate: (change: (p: Project) => Project) => {
      const next = change(h.project);
      h.project = { ...next, revision: h.project.revision + 1 };
    },
  } as unknown as AppContext;
  return h;
}

// FX-6: each Keep as fragment is its own step, however quickly the next one follows.
describe("discrete entries (FX-6)", () => {
  const steps = (flags: (boolean | undefined)[]) => {
    const h = harness();
    flags.forEach((discrete, i) => {
      if (i > 0) h.tick(100);
      h.change("Keep as fragment", `F${i + 1}`, discrete === undefined ? undefined : { discrete });
    });
    let undone = 0;
    while (h.undo()) undone++;
    return undone;
  };

  it("two discrete pushes with the same label, 100 ms apart, leave two entries", () => {
    expect(steps([true, true])).toBe(2);
  });

  it("the same pushes without discrete still fold into one (today's rule)", () => {
    expect(steps([undefined, undefined])).toBe(1);
  });

  it("a non-discrete push after a discrete one with the same label leaves two", () => {
    expect(steps([true, undefined])).toBe(2);
  });
});

// FX-7: a note's typing folds only within one editing session of that one note.
describe("grouped entries (FX-7)", () => {
  const steps = (groups: (string | undefined)[]) => {
    const h = harness();
    groups.forEach((group, i) => {
      if (i > 0) h.tick(100);
      h.change("Edit note", `N${i + 1}`, group === undefined ? undefined : { group });
    });
    let undone = 0;
    while (h.undo()) undone++;
    return undone;
  };

  it("two Edit note pushes for different notes, 100 ms apart, leave two entries", () => {
    expect(steps(["note:a:1", "note:b:1"])).toBe(2);
  });

  it("two pushes in the same note's same session fold into one", () => {
    expect(steps(["note:a:1", "note:a:1"])).toBe(1);
  });

  it("a new focus of the same box (a new session) starts a new entry", () => {
    expect(steps(["note:a:1", "note:a:2"])).toBe(2);
  });

  it("two pushes with no group still fold (today's rule)", () => {
    expect(steps([undefined, undefined])).toBe(1);
  });
});

describe("undo chain (second review)", () => {
  it("does not fold two same-label changes when anything happened in between", () => {
    const h = harness();
    h.change("Ruler drag: margin", "A");
    h.foreign("A typed QQ");
    h.tick(100);
    h.change("Ruler drag: margin", "A typed QQ, B");
    expect(h.undo()).toBe(true);
    expect(h.project.title).toBe("A typed QQ");
  });

  it("still folds same-label changes that follow each other directly", () => {
    const h = harness();
    h.change("Ruler drag: margin", "A");
    h.tick(100);
    h.change("Ruler drag: margin", "B");
    expect(h.undo()).toBe(true);
    expect(h.project.title).toBe("");
    expect(h.undo()).toBe(false);
  });

  it("undoes a chain of stacked changes in exact reverse order", () => {
    const h = harness();
    for (let i = 1; i <= 6; i++) { h.tick(2000); h.change(`Change ${i}`, `T${i}`); }
    for (let i = 5; i >= 0; i--) {
      expect(h.undo()).toBe(true);
      expect(h.project.title).toBe(i ? `T${i}` : "");
    }
    expect(h.undo()).toBe(false);
  });

  it("an intervening change before the newest entry stops the chain there and clears the rest", () => {
    const h = harness();
    h.tick(2000); h.change("Delete section", "A");
    h.tick(2000); h.change("Delete section", "A B");
    h.foreign("A B typed");
    h.tick(2000); h.change("Delete header", "A B typed C");
    expect(h.undo()).toBe(true);
    expect(h.project.title).toBe("A B typed");
    expect(canUndo(h.project.id, h.project.revision)).toBe(false);
    expect(h.undo()).toBe(false);
    expect(h.project.title).toBe("A B typed");
  });

  it("a change made after an undo stops the chain", () => {
    const h = harness();
    h.tick(2000); h.change("Delete section", "A");
    h.tick(2000); h.change("Delete section", "A B");
    expect(h.undo()).toBe(true);
    h.foreign("A renamed");
    expect(h.undo()).toBe(false);
    expect(h.project.title).toBe("A renamed");
  });

  it("tells listeners whether open editors must be remounted", () => {
    const h = harness();
    const seen: boolean[] = [];
    const off = onUndone(({ contentChanged }) => seen.push(contentChanged));
    h.tick(2000); h.change("Ruler drag: margin", "A");
    h.undo();
    const before = h.project;
    const entryId = before.entries[0].id;
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "changed" }] }] } as Project["entries"][number]["content"];
    pushUndo({ label: "Delete footnote", before, after: before.revision + 1, at: 99_999 });
    h.project = { ...before, revision: before.revision + 1, entries: before.entries.map((e) => e.id === entryId ? { ...e, content } : e) };
    h.undo();
    off();
    expect(seen).toEqual([false, true]);
  });

  it("property: no sequence of pushes, folds, foreign edits, undos and redos ever loses foreign writing", () => {
    let seed = 1234567;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let run = 0; run < 300; run++) {
      const h = harness();
      // The model: the before-titles of the changes Undo may still reverse, newest last.
      let model: { label: string; at: number; before: string }[] = [];
      // The titles Redo may still bring back, newest last.
      let redoModel: string[] = [];
      let now = 10_000;
      const foreignWritten: string[] = [];
      let n = 0;
      for (let step = 0; step < 60; step++) {
        const r = random();
        const dt = Math.floor(random() * 1600);
        h.tick(dt); now += dt;
        if (r < 0.3) {
          const label = random() < 0.5 ? "Ruler drag: margin" : `Change ${n}`;
          const top = model.at(-1);
          const before = h.project.title;
          h.change(label, `${before}|U${n++}`);
          if (top && top.label === label && now - top.at <= 1000) model[model.length - 1] = { ...top, at: now };
          else model.push({ label, at: now, before });
          if (model.length > 20) model = model.slice(-20);
          redoModel = [];
        } else if (r < 0.45) {
          const token = `F${n++}`;
          foreignWritten.push(token);
          h.foreign(`${h.project.title}|${token}`);
          model = [];
          redoModel = [];
        } else if (r < 0.75) {
          const expected = model.pop();
          const startRevision = h.project.revision;
          const titleBefore = h.project.title;
          expect(h.undo()).toBe(!!expected);
          if (expected) {
            expect(h.project.title).toBe(expected.before);
            expect(h.project.revision).toBe(startRevision + 1);
            redoModel.push(titleBefore);
            if (redoModel.length > 20) redoModel = redoModel.slice(-20);
          } else {
            expect(h.project.revision).toBe(startRevision);
            model = [];
          }
        } else {
          const expected = redoModel.pop();
          const startRevision = h.project.revision;
          const titleBefore = h.project.title;
          expect(canRedo(h.project.id, startRevision)).toBe(!!expected);
          expect(h.redo()).toBe(!!expected);
          if (expected !== undefined) {
            expect(h.project.title).toBe(expected);
            expect(h.project.revision).toBe(startRevision + 1);
            // A redone step is its own undo step and never folds with a later change.
            model.push({ label: "(redo)", at: -1e12, before: titleBefore });
            if (model.length > 20) model = model.slice(-20);
          } else {
            expect(h.project.revision).toBe(startRevision);
            redoModel = [];
          }
        }
        const present = new Set(h.project.title.split("|"));
        const lost = foreignWritten.filter((token) => !present.has(token));
        if (lost.length) expect(lost).toEqual([]);
      }
    }
  });
});

describe("project redo (ED-8)", () => {
  it("redoes an undone change: same content, revision two higher, undo available again", () => {
    const h = harness();
    h.tick(2000); h.change("Rename", "A");
    const beforeUndo = h.project;
    expect(h.undo()).toBe(true);
    expect(h.project.title).toBe("");
    expect(canRedo(h.project.id, h.project.revision)).toBe(true);
    expect(canUndo(h.project.id, h.project.revision)).toBe(false);
    expect(h.redo()).toBe(true);
    expect(h.project.title).toBe("A");
    expect(h.project.revision).toBe(beforeUndo.revision + 2);
    expect(canUndo(h.project.id, h.project.revision)).toBe(true);
    expect(canRedo(h.project.id, h.project.revision)).toBe(false);
    expect(h.redo()).toBe(false);
  });

  it("is refused after any other change, and then stays refused", () => {
    const h = harness();
    h.tick(2000); h.change("Rename", "A");
    h.undo();
    h.foreign("typed");
    expect(canRedo(h.project.id, h.project.revision)).toBe(false);
    const revision = h.project.revision;
    expect(h.redo()).toBe(false);
    expect(h.project.title).toBe("typed");
    expect(h.project.revision).toBe(revision);
    expect(canRedo(h.project.id)).toBe(false);
  });

  it("a new undoable change after an undo empties the redo list", () => {
    const h = harness();
    h.tick(2000); h.change("Rename", "A");
    h.undo();
    h.tick(2000); h.change("Delete section", "B");
    expect(canRedo(h.project.id, h.project.revision)).toBe(false);
    expect(h.redo()).toBe(false);
    expect(h.project.title).toBe("B");
  });

  it("redoes a chain in order, and undo after redo walks back through the same states", () => {
    const h = harness();
    h.tick(2000); h.change("Change A", "A");
    h.tick(2000); h.change("Change B", "B");
    expect(h.undo()).toBe(true);
    expect(h.undo()).toBe(true);
    expect(h.project.title).toBe("");
    expect(h.redo()).toBe(true);
    expect(h.project.title).toBe("A");
    expect(h.redo()).toBe(true);
    expect(h.project.title).toBe("B");
    expect(h.redo()).toBe(false);
    expect(h.undo()).toBe(true);
    expect(h.project.title).toBe("A");
    expect(h.undo()).toBe(true);
    expect(h.project.title).toBe("");
    expect(h.undo()).toBe(false);
  });

  it("a folded entry redoes as one step", () => {
    const h = harness();
    h.change("Ruler drag: margin", "A");
    h.tick(100);
    h.change("Ruler drag: margin", "B");
    expect(h.undo()).toBe(true);
    expect(h.project.title).toBe("");
    expect(h.redo()).toBe(true);
    expect(h.project.title).toBe("B");
    expect(h.undo()).toBe(true);
    expect(h.project.title).toBe("");
    expect(h.undo()).toBe(false);
  });

  it("tells the onUndone listeners on redo, with the same contentChanged meaning", () => {
    const h = harness();
    const seen: boolean[] = [];
    const off = onUndone(({ contentChanged }) => seen.push(contentChanged));
    h.tick(2000); h.change("Rename", "A");
    h.undo();
    h.redo();
    const before = h.project;
    const entryId = before.entries[0].id;
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "changed" }] }] } as Project["entries"][number]["content"];
    pushUndo({ label: "Delete footnote", before, after: before.revision + 1, at: 99_999 });
    h.project = { ...before, revision: before.revision + 1, entries: before.entries.map((e) => e.id === entryId ? { ...e, content } : e) };
    h.undo();
    h.redo();
    off();
    expect(seen).toEqual([false, false, true, true]);
  });

  it("sets the active editor to the redone section text without adding editor history", () => {
    clearUndo();
    const before = newProject("Before");
    const active = before.entries[0];
    const currentContent = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "after" }] }],
    } as typeof active.content;
    const changed = {
      ...before,
      revision: before.revision + 1,
      entries: before.entries.map((entry) =>
        entry.id === active.id ? { ...entry, content: currentContent, text: "after" } : entry,
      ),
    };
    const transaction = { setMeta: vi.fn() };
    const chain: {
      setContent: ReturnType<typeof vi.fn>;
      command: ReturnType<typeof vi.fn>;
      run: ReturnType<typeof vi.fn>;
    } = { setContent: vi.fn(), command: vi.fn(), run: vi.fn() };
    chain.setContent.mockReturnValue(chain);
    chain.command.mockImplementation((callback: (args: { tr: typeof transaction }) => boolean) => {
      callback({ tr: transaction });
      return chain;
    });
    const ctx = {
      project: changed,
      activeEntryId: active.id,
      editor: { chain: () => chain },
      mutate: (change: (p: Project) => Project) => {
        ctx.project = { ...change(ctx.project), revision: ctx.project.revision + 1 };
      },
    } as unknown as AppContext & { project: Project };

    pushUndo({ label: "Delete footnote", before, after: changed.revision, at: 1000 });
    expect(undoLast(ctx)).toBe(true);
    expect(chain.setContent).toHaveBeenLastCalledWith(active.content, { emitUpdate: false });
    expect(redoLast(ctx)).toBe(true);
    expect(chain.setContent).toHaveBeenCalledTimes(2);
    expect(chain.setContent).toHaveBeenLastCalledWith(currentContent, { emitUpdate: false });
    expect(transaction.setMeta).toHaveBeenLastCalledWith("addToHistory", false);
    expect(chain.run).toHaveBeenCalledTimes(2);
  });

  it("keeps only twenty redo steps", () => {
    const h = harness();
    for (let i = 1; i <= 21; i++) { h.tick(2000); h.change(`Change ${i}`, `T${i}`); }
    let undone = 0;
    while (h.undo()) undone++;
    expect(undone).toBe(20);
    let redone = 0;
    while (h.redo()) redone++;
    expect(redone).toBe(20);
    expect(h.project.title).toBe("T21");
  });

  it("puts comments back exactly after an undo then a redo", () => {
    clearUndo();
    const paragraph = (text: string) =>
      ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }) as Project["entries"][number]["content"];
    const base = newProject("Doc");
    const entryId = base.entries[0].id;
    const comment = {
      id: "c1",
      entryId,
      quote: "alpha",
      text: "check this",
      resolved: false,
      createdAt: "2026-12-01T00:00:00.000Z",
      kind: "comment" as const,
      anchor: { version: 1 as const, from: 1, to: 6, prefix: "", suffix: " beta", entryRevision: 0, status: "attached" as const },
    };
    const before: Project = {
      ...base,
      entries: base.entries.map((e) => (e.id === entryId ? { ...e, content: paragraph("alpha beta") } : e)),
      annotations: [comment],
    };
    const changed: Project = {
      ...before,
      revision: before.revision + 1,
      entries: before.entries.map((e) => (e.id === entryId ? { ...e, content: paragraph("gone") } : e)),
      annotations: [{ ...comment, anchor: { ...comment.anchor, status: "detached" as const } }],
    };
    pushUndo({ label: "Delete footnote", before, after: changed.revision, at: 1000 });
    const ctx = {
      project: changed,
      mutate: (change: (p: Project) => Project, opts?: { restore?: boolean }) => {
        const p = ctx.project;
        const next = change(p);
        ctx.project = { ...(opts?.restore ? next : withCommentRevisions(p, next)), revision: p.revision + 1 };
      },
    } as unknown as AppContext & { project: Project };

    expect(undoLast(ctx)).toBe(true);
    expect(ctx.project.annotations).toEqual(before.annotations);
    expect(redoLast(ctx)).toBe(true);
    expect(ctx.project.entries).toEqual(changed.entries);
    expect(ctx.project.annotations).toEqual(changed.annotations);
  });
});

// MY11d: an app-level undo must put comments back exactly as they were. This mirrors App's mutate:
// a restore (opts.restore) is taken as it is, any other change goes through withCommentRevisions.
describe("undo restores comments exactly (MY11d)", () => {
  it("comments on a changed section come back attached to the same words after an undo", () => {
    clearUndo();
    const paragraph = (text: string) =>
      ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }) as Project["entries"][number]["content"];
    const base = newProject("Doc");
    const entryId = base.entries[0].id;
    const comment = {
      id: "c1",
      entryId,
      quote: "alpha",
      text: "check this",
      resolved: false,
      createdAt: "2026-12-01T00:00:00.000Z",
      kind: "comment" as const,
      anchor: { version: 1 as const, from: 1, to: 6, prefix: "", suffix: " beta", entryRevision: 0, status: "attached" as const },
    };
    const before: Project = {
      ...base,
      entries: base.entries.map((e) => (e.id === entryId ? { ...e, content: paragraph("alpha beta") } : e)),
      annotations: [comment],
    };
    const changed: Project = {
      ...before,
      revision: before.revision + 1,
      entries: before.entries.map((e) => (e.id === entryId ? { ...e, content: paragraph("gone") } : e)),
    };
    pushUndo({ label: "Delete footnote", before, after: changed.revision, at: 1000 });
    const ctx = {
      project: changed,
      mutate: (change: (p: Project) => Project, opts?: { restore?: boolean }) => {
        const p = ctx.project;
        const next = change(p);
        ctx.project = { ...(opts?.restore ? next : withCommentRevisions(p, next)), revision: p.revision + 1 };
      },
    } as unknown as AppContext & { project: Project };

    expect(undoLast(ctx)).toBe(true);
    expect(ctx.project.entries).toEqual(before.entries);
    expect(ctx.project.annotations).toEqual(before.annotations);
  });
});
