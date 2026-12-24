import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdEdits, setGateDomForTesting } from "../app/saveGate";
import { useProjectMutation } from "../app/useProjectMutation";
import { current as onScreen } from "../components/noticeQueue";
import { createCommentAnchor } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { entry, newProject, textOf, validateProject, type Annotation, type Entry, type Project } from "../model";
import { onUndone, type ChangeOptions } from "./stack";
import { adoptTimeline, onStepApplied, redoAvailable, setMarkPort, setUndoProject, timelineOf, undoAvailable, type MarkPort } from "./timeline";

const schema = getSchema(documentExtensions());
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }] }) as Entry["content"];
const section = (title: string, text: string): Entry => ({ ...entry("section", title), content: doc(text), text });
function book(...sections: Entry[]): Project {
  return { ...newProject("Book"), entries: sections, order: sections.map((e) => e.id), annotations: [] };
}
const at = (p: Project, id: string) => p.entries.find((e) => e.id === id)!;
const edited = (p: Project, id: string, fields: Partial<Entry>): Project =>
  ({ ...p, entries: p.entries.map((e) => (e.id === id ? { ...e, ...fields } : e)) });
const without = (p: Project, id: string): Project => ({ ...p, entries: p.entries.filter((e) => e.id !== id), order: p.order.filter((x) => x !== id) });
const removeWords = (id: string) => (p: Project) => edited(p, id, { content: doc("new words"), text: "new words" });

/** The app's own `mutate` and undo, on a project that is open as App opens one. */
function open(start: Project) {
  const current = { current: null as Project | null };
  const app = {
    notices: [] as string[],
    remounts: 0,
    go(p: Project) {
      adoptTimeline(p);
      setUndoProject(p.id);
      current.current = p;
    },
    get project() { return current.current!; },
    api: undefined as unknown as ReturnType<typeof useProjectMutation>,
    /** A step of undo. */
    step: (label: string, change: (p: Project) => Project, more: ChangeOptions = {}) => app.api.mutate(change, undefined, { label, undo: true, ...more }),
    /** A change that is no step, such as Page view. */
    other: (change: (p: Project) => Project) => app.api.mutate(change),
    rename: (title: string, more?: ChangeOptions) => app.step("Rename project", (p) => ({ ...p, title }), more),
    /** Typing at the end of a section, as its editor sends it. */
    type(id: string, text: string) {
      const state = EditorState.create({ doc: schema.nodeFromJSON(at(app.project, id).content) });
      const tr = state.tr.insertText(text, state.doc.content.size - 1);
      const content = tr.doc.toJSON() as Entry["content"];
      app.api.mutate((p) => edited(p, id, { content, text: textOf(content) }), { entryId: id, transaction: tr }, { undo: false });
    },
    undo: () => app.api.performUndo("button"),
    redo: () => app.api.performRedo("button"),
  };
  const ref = <T,>(value: T) => ({ current: value });
  function Probe() {
    app.api = useProjectMutation({
      current, queue: { enqueue: () => {} } as never, setProject: () => {}, setActive: () => {}, setSplit: () => {}, setReattachment: () => {},
      setNotice: (text) => { app.notices.push(text); }, remountEditors: () => { app.remounts += 1; },
      sectionScrollRef: ref(null), keptHistory: ref(null), splitRef: ref(null), activeRef: ref(start.order[0]), structuralSelect: ref(false),
      paneEditors: ref({}), pendingJump: ref(null), pendingContentChange: ref(null),
    });
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  app.go(start);
  return app;
}

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: 1_900_000_000_000 }));
afterEach(() => {
  vi.useRealTimers();
  setMarkPort(null);
  setUndoProject(null);
});
const later = (ms = 2000) => vi.setSystemTime(Date.now() + ms);

describe("undo and redo of project changes", () => {
  it("puts back what the step changed, with a new revision, and redo does it again", () => {
    const app = open(book(section("One", "")));
    const { revision } = app.project;
    app.rename("After");
    expect(app.undo()).toBe(true);
    expect(app.project).toMatchObject({ title: "Book", revision: revision + 2 });
    expect(undoAvailable(app.project.id)).toBe(false);
    expect(redoAvailable(app.project.id)).toBe(true);
    expect(app.redo()).toBe(true);
    expect(app.project).toMatchObject({ title: "After", revision: revision + 3 });
    expect(app.redo()).toBe(false);
  });

  it("goes back through a chain and forward again, each step to its own state", () => {
    const app = open(book(section("One", "")));
    for (const title of ["A", "B", "C"]) {
      later();
      app.rename(title);
    }
    const titles = (press: () => boolean) => {
      const seen: string[] = [];
      while (press()) seen.push(app.project.title);
      return seen;
    };
    expect(titles(app.undo)).toEqual(["B", "A", "Book"]);
    expect(titles(app.redo)).toEqual(["A", "B", "C"]);
    expect(titles(app.undo)).toEqual(["B", "A", "Book"]);
  });

  it("keeps the latest hundred steps, for undo and for redo", () => {
    const app = open(book(section("One", "")));
    for (let i = 1; i <= 101; i++) app.rename(`T${i}`, { discrete: true });
    let undone = 0;
    while (app.undo()) undone++;
    expect(undone).toBe(100);
    expect(app.project.title).toBe("T1");
    let redone = 0;
    while (app.redo()) redone++;
    expect(redone).toBe(100);
    expect(app.project.title).toBe("T101");
  });

  it("is still there after typing, and takes only its own change", () => {
    const [one, two] = [section("One", "alpha"), section("Two", "beta")];
    const app = open(book(one, two));
    app.step("Delete section: Two", (p) => without(p, two.id));
    app.type(one.id, " typed");
    expect(app.undo()).toBe(true);
    expect(app.project.entries.map((e) => e.text)).toEqual(["alpha typed", "beta"]);
    expect(app.project.order).toEqual([one.id, two.id]);
  });

  it("two steps with typing between them are both undone, the typing stays", () => {
    const one = section("One", "alpha");
    const app = open(book(one));
    app.rename("A");
    app.type(one.id, " typed");
    app.step("Rename section", (p) => edited(p, one.id, { title: "First" }));
    expect(app.undo()).toBe(true);
    expect(app.undo()).toBe(true);
    expect(app.project).toMatchObject({ title: "Book", entries: [{ title: "One", text: "alpha typed" }] });
  });

  it("a refused step changes nothing and says why; the next press takes the older step", () => {
    const one = section("One", "alpha");
    const app = open(book(one));
    app.rename("A");
    app.step("Replace", removeWords(one.id));
    app.type(one.id, "!");
    const before = app.project;
    expect(app.undo()).toBe(true);
    expect(app.project).toBe(before);
    expect(app.remounts).toBe(1); // the one of the change itself
    expect(app.notices).toEqual(["Could not undo “Replace”. Later typing in this section is in the way. Press ⌘Z again to undo the change before it."]);
    expect(app.undo()).toBe(true);
    expect(app.project).toMatchObject({ title: "Book", entries: [{ text: "new words!" }] });
    expect(app.undo()).toBe(true);
    expect(app.notices[1]).toBe("Could not undo “Replace”. Later typing in this section is in the way.");
  });

  it("a refused redo names its own key", () => {
    const one = section("One", "alpha");
    const app = open(book(one));
    app.step("Rename section", (p) => edited(p, one.id, { title: "First" }));
    later();
    app.rename("A");
    app.undo();
    app.undo();
    app.other((p) => edited(p, one.id, { title: "Elsewhere" }));
    app.redo();
    expect(app.notices).toEqual(["Could not redo “Rename section”. That item changed after this step. Press ⇧⌘Z again to redo the next one."]);
    app.redo();
    expect(app.project.title).toBe("A");
  });

  it("typing ends redo", () => {
    const one = section("One", "alpha");
    const app = open(book(one));
    app.rename("A");
    app.undo();
    app.type(one.id, "!");
    expect(app.redo()).toBe(false);
    expect(app.project.title).toBe("Book");
  });

  it("undoStep takes exactly its step, below newer ones, and none of another project", () => {
    const [one, two] = [section("One", "alpha"), section("Two", "beta")];
    const app = open(book(one, two));
    const id = app.step("Delete section: Two", (p) => without(p, two.id))!;
    app.rename("A");
    const other = book(section("Other", ""));
    const first = app.project;
    app.go(other);
    expect(app.api.undoStep(first.id, id)).toBe(false);
    expect(app.undo()).toBe(false);
    expect(app.project).toBe(other);
    app.go(first);
    expect(app.api.undoStep(first.id, id)).toBe(true);
    expect(app.project).toMatchObject({ title: "A", order: [one.id, two.id] });
    expect(app.api.undoStep(first.id, id)).toBe(false);
  });

  it("the Undo of an old notice takes back its own replacement or nothing: not a change of the project opened since, nor a newer one", () => {
    const one = section("One", "alpha");
    const app = open(book(one));
    app.api.notifyUndo("Replaced 1", app.step("Replace “alpha”", removeWords(one.id)));
    const offer = onScreen()!;
    const { action } = offer;
    expect([offer.text, action!.label]).toEqual(["Replaced 1.", "Undo"]);
    const first = app.project;
    app.go(book(section("Other", "")));
    app.rename("Later");
    action!.run();
    expect(app.project.title).toBe("Later");
    app.go(first);
    app.rename("A");
    action!.run();
    expect([app.project.title, at(app.project, one.id).text]).toEqual(["A", "alpha"]);
    action!.run();
    expect(app.project.title).toBe("A");
  });

  it("a change without a label is a step of its own, called Change", () => {
    const app = open(book(section("One", "")));
    for (const title of ["A", "B"]) app.api.mutate((p) => ({ ...p, title }), undefined, { undo: true });
    expect(timelineOf(app.project.id).done).toMatchObject([{ label: "Change" }, { label: "Change" }]);
  });
});

describe("the open editors", () => {
  it("are drawn again once for an undo that changed their words, and not for any other", () => {
    const one = section("One", "alpha");
    const app = open(book(one));
    const seen: unknown[] = [];
    const off = onUndone((info) => seen.push(info));
    app.step("Replace", removeWords(one.id));
    app.undo();
    app.redo();
    expect(app.remounts).toBe(3);
    later();
    app.rename("A");
    app.undo();
    off();
    expect(app.remounts).toBe(3);
    expect(seen).toEqual([{ contentChanged: true, entryIds: [one.id] }, { contentChanged: true, entryIds: [one.id] }, { contentChanged: false, entryIds: [] }]);
  });

  it("take the words in place where the port can, and the port is asked before a step with an editor's change is done", () => {
    const one = section("One", "alpha");
    const app = open(book(one));
    let can = false;
    const calls: string[] = [];
    const port: MarkPort = {
      onScreen: () => true, canStep: () => can, undo: (id) => (calls.push(`undo ${id}`), true), redo: (id) => (calls.push(`redo ${id}`), true),
      syncContent: (ids) => (calls.push(`sync ${ids.length}`), []),
    };
    setMarkPort(port);
    app.step("Replace", removeWords(one.id));
    const [step] = timelineOf(app.project.id).done;
    if (step.kind === "step") step.events = [{ sectionId: one.id, editorId: "e" }];
    expect(app.remounts).toBe(1);
    app.undo();
    expect(app.notices[0]).toContain("Later typing in this section is in the way.");
    expect(calls).toEqual([]);
    can = true;
    app.undo();
    app.redo();
    expect(calls).toEqual(["undo e", "sync 1", "redo e", "sync 1"]);
    expect(app.remounts).toBe(1);
    expect(at(app.project, one.id).text).toBe("new words");
  });
});

// MY11d: an undo puts comments back exactly as they were.
it("comments on a changed section come back attached to the same words after an undo, and go again with redo", () => {
  const one = section("One", "alpha beta");
  const comment: Annotation = {
    id: "c1", entryId: one.id, quote: "alpha", text: "check this", resolved: false, createdAt: "2026-12-01T00:00:00.000Z", kind: "comment",
    anchor: createCommentAnchor(schema.nodeFromJSON(one.content), 1, 6, 0)!,
  };
  const app = open({ ...book(one), annotations: [comment] });
  app.step("Replace", removeWords(one.id));
  const lost = app.project.annotations![0];
  expect(lost.anchor!.status).toBe("detached");
  app.undo();
  const revision = at(app.project, one.id).contentRevision!;
  expect(app.project.annotations).toEqual([{ ...comment, anchor: { ...comment.anchor, entryRevision: revision } }]);
  app.redo();
  expect(app.project.annotations![0].anchor).toMatchObject({ status: "detached" });
});

// cards/E5.md, Review 1, weak spot 1: a press while edits are held must not eat the history.
it("while edits are held every undo and redo is refused, nothing is told, and both steps are there afterwards", async () => {
  setGateDomForTesting({ root: () => null, active: () => null, selection: () => () => {}, listen: () => () => {} });
  try {
    const app = open(book(section("One", "")));
    app.rename("A");
    later();
    const id = app.rename("B")!;
    const before = app.project;
    const release = (await holdEdits())!;
    expect(app.undo()).toBe(true);
    expect(app.redo()).toBe(true);
    expect(app.api.undoStep(before.id, id)).toBe(false);
    expect([app.project, app.remounts, app.notices]).toEqual([before, 0, []]);
    expect(app.project).toBe(before);
    release();
    app.undo();
    app.undo();
    expect(app.project.title).toBe("Book");
  } finally {
    setGateDomForTesting(null);
  }
});

it("property: no sequence loses writing nobody undid", () => {
  let seed = 1;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = <T,>(list: T[]): T => list[Math.floor(random() * list.length)];
  const words = (p: Project) => p.entries.flatMap((e) => e.text.match(/<\d+>/g) ?? []).sort();
  const runs = Number(process.env.UNDO_RUNS ?? 200);
  for (let run = 1; run <= runs; run++) {
    seed = run * 7919;
    const app = open(book(section("One", ""), section("Two", "")));
    const away = [book(section("Three", ""))];
    // Every word ever typed in a project, and which steps, while they stand, take which words away.
    const typed = new Map<string, Set<string>>();
    const hides = new Map<number, Set<string>>();
    const steps: number[] = [];
    const undone = new Set<number>();
    const off = onStepApplied((e) => void (e.kind === "undo" ? undone.add(e.stepId) : undone.delete(e.stepId)));
    let n = 0;
    const record = (id: number | null, gone: string[] = []) => {
      if (id === null) return;
      steps.push(id);
      hides.set(id, new Set([...(hides.get(id) ?? []), ...gone]));
    };
    for (let i = 0; i < 60; i++) {
      later(Math.floor(random() * 800));
      const p = app.project;
      const some = p.entries.length ? pick(p.entries) : null;
      const discrete = random() < 0.3 || undefined;
      const r = random();
      if (r < 0.25 && some) {
        const word = `<${n++}>`;
        typed.set(p.id, (typed.get(p.id) ?? new Set()).add(word));
        app.type(some.id, word);
      } else if (r < 0.32 && some) record(app.step("Delete section", (q) => without(q, some.id), { discrete }), some.text.match(/<\d+>/g) ?? []);
      else if (r < 0.38) {
        const made = section(`S${n++}`, "");
        record(app.step("Add section", (q) => ({ ...q, entries: [made, ...q.entries], order: [...q.order, made.id] }), { discrete }));
      } else if (r < 0.43 && some) {
        const word = pick(some.text.match(/<\d+>/g) ?? [""]);
        if (word) record(app.step("Replace", (q) => edited(q, some.id, { content: doc(some.text.replace(word, "")), text: some.text.replace(word, "") }), { discrete }), [word]);
      } else if (r < 0.48) record(app.step("Reorder", (q) => ({ ...q, order: [...q.order].sort(() => random() - 0.5) }), { discrete }));
      else if (r < 0.52) record(app.rename(`T${n++}`, { discrete }));
      else if (r < 0.56 && some) record(app.step("Rename section", (q) => edited(q, some.id, { title: `S${n++}` }), { discrete }));
      else if (r < 0.59) app.other((q) => ({ ...q, pageLayout: { mode: "pages", paper: "letter", margin: 96, zoom: 90 + (n++ % 20) } }));
      else if (r < 0.63) {
        away.push(p);
        app.go(away.shift()!);
      } else if (r < 0.7 && steps.length) app.api.undoStep(p.id, pick(steps));
      else if (r < 0.88) app.undo();
      else app.redo();

      const now = app.project;
      validateProject(structuredClone(now));
      expect(new Set(now.order), `run ${run}, ${i}`).toEqual(new Set(now.entries.map((e) => e.id)));
      for (const e of now.entries) expect(e.text).toBe(textOf(e.content));
      const gone = new Set([...hides].filter(([id]) => !undone.has(id)).flatMap(([, set]) => [...set]));
      const expected = [...(typed.get(now.id) ?? [])].filter((word) => !gone.has(word)).sort();
      expect(words(now), `run ${run}, ${i}`).toEqual(expected);
    }
    off();
  }
});
