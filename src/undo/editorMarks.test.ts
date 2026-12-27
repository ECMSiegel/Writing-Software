import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema, type Editor, type JSONContent } from "@tiptap/core";
import { redoDepth, undoDepth } from "@tiptap/pm/history";
import { Slice } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { AppContext } from "../actions/context";
import { runAction } from "../actions/registry";
import { holdEdits, setGateDomForTesting, STILL_TYPING } from "../app/saveGate";
import { useProjectMutation } from "../app/useProjectMutation";
import { makeWriterHandlers } from "../app/writerBridge";
import { createCommentAnchor } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { applyContentInPlace } from "../editor/live/undoMarks";
import { holdOnMount } from "../editor/mountRepair";
import { rideWith } from "../editor/projectRider";
import { evictionsFor, SectionHistoryKeeper, showsContent, type SectionKey } from "../editor/sectionHistory";
import { attachKept, createSectionEditor, type KeptView } from "../editor/useSectionEditor";
import { entry, newProject, textOf, type Entry, type Project } from "../model";
import { splitEntry } from "../organization/splitMerge";
import { fakeSectionPorts } from "../test/fakeSectionPorts";
import type { ChangeOptions } from "./stack";
import { adoptTimeline, dropTimeline, setUndoProject, timelineOf, undoAvailable, type Item } from "./timeline";

const words = (text: string, marks?: JSONContent["marks"]): JSONContent => ({ type: "text", text, ...(marks ? { marks } : {}) });
const doc = (...paragraphs: JSONContent[][]) => ({ type: "doc", content: paragraphs.map((content) => ({ type: "paragraph", content })) }) as Entry["content"];
const section = (title: string, content = doc([words(title.toLowerCase())])): Entry => ({ ...entry("section", title), content, text: textOf(content) });
const book = (...sections: Entry[]): Project => ({ ...newProject("Book"), entries: sections, order: sections.map((e) => e.id), annotations: [], research: { sources: [], notes: [], footnotes: [] } });

/** The plugins a page would give the editor, and Tiptap's own way off it. */
const headless: KeptView = {
  mount: (e) => e.view.updateState(e.state.reconfigure({ plugins: e.extensionManager.plugins })),
  unmount: (e) => e.unmount(),
};
const none = () => {};
const schema = getSchema(documentExtensions());
const ref = <T,>(value: T) => ({ current: value });

/**
 * A project open in the app: its real `mutate` and undo, and the real editors of the sections on screen, without a page.
 * `scroll`: Scroll through sections, where an editor that leaves is parked; otherwise it is destroyed.
 */
function open(start: Project, { scroll = false } = {}) {
  const current = ref<Project | null>(start);
  const shown = new Map<string, { editor: Editor; leave: () => void }>();
  const epoch = ref(0);
  const key = (entryId: string): SectionKey => ({ projectId: start.id, entryId, epoch: epoch.current });
  const saved = (id: string) => current.current!.entries.find((e) => e.id === id);
  const keeper = new SectionHistoryKeeper(() => epoch.current, (k) => saved(k.entryId)?.content ?? null);
  const history = {
    resume: (id: string, content: JSONContent) => keeper.resume(key(id), content),
    lend: (id: string, editor: Editor) => keeper.lend(key(id), editor),
    park: (id: string, editor: Editor) => keeper.handBack(key(id), editor) === null,
  };
  let api!: ReturnType<typeof useProjectMutation>;
  const ctx = {
    get project() { return current.current; },
    performUndo: () => api.performUndo(),
    performRedo: () => api.performRedo(),
  } as unknown as AppContext;
  const drawn = ref({ ...ctx });
  const app = {
    notices: [] as string[],
    remounts: 0,
    ctx, keeper, shown,
    get project() { return current.current!; },
    get api() { return api; },
    editor: (id: string) => shown.get(id)!.editor,
    text: (id: string) => saved(id)?.text,
    /** What the editors are given when the app is drawn, as after every change. */
    draw() { drawn.current = { ...ctx }; },
    show(id: string) {
      if (shown.has(id)) return;
      app.draw();
      const item = saved(id)!;
      const write = makeWriterHandlers(bridge, { mountEpoch: epoch.current, projectId: start.id, entryId: id });
      const ports = fakeSectionPorts(item, {
        onEdit: write.onEdit, actionCtxRef: drawn, // a copy of when it was drawn, as in WriterShell
      });
      if (scroll) {
        const on = attachKept(history, item, "Writing editor", () => ports, headless);
        return void shown.set(id, { editor: on.editor, leave: on.detach });
      }
      const editor = createSectionEditor(item.content, "Writing editor", () => ports);
      headless.mount(editor);
      shown.set(id, { editor, leave: () => editor.destroy() });
    },
    hide(id: string) {
      shown.get(id)?.leave();
      shown.delete(id);
    },
    /** A change of the project that is one step of undo. */
    step: (label: string, change: (p: Project) => Project, more: ChangeOptions = {}) => (api.mutate(change, undefined, { label, undo: true, discrete: true, ...more }), app.settle()),
    rename: (title: string) => app.step("Rename", (p) => ({ ...p, title })),
    undo: () => { const did = api.performUndo(); app.settle(); return did; },
    redo: () => { const did = api.performRedo(); app.settle(); return did; },
    /** What the app draws after a change: a section that is gone has no editor. */
    settle() { for (const id of [...shown.keys()]) if (!saved(id)) app.hide(id); },
    close() {
      for (const id of [...shown.keys()]) app.hide(id);
      keeper.dispose();
      dropTimeline(start.id);
    },
  };
  const bridge = {
    current, editorEpochRef: epoch, pendingContentChange: ref(null), pointerInput: ref(false),
    mutate: (...args: Parameters<typeof api.mutate>) => api.mutate(...args),
    notifyUndo: none,
  };
  function Probe() {
    api = useProjectMutation({
      current, queue: { enqueue: none } as never, setProject: none, setActive: none, setSplit: none,
      setNotice: (text) => { app.notices.push(text); },
      remountEditors() {
        app.remounts += 1;
        epoch.current += 1;
        keeper.rekey(start.id, epoch.current, (id, editor) => !!saved(id) && showsContent(editor, saved(id)!.content));
        for (const id of [...shown.keys()]) {
          app.hide(id);
          if (saved(id)) app.show(id);
        }
      },
      sectionScrollRef: ref({ state: scroll ? "on" : "off", liveIds: () => [...shown.keys()], afterUndo: none } as never),
      keptHistory: ref({
        changed: (before: Project, after: Project) => { for (const id of evictionsFor(before, after)) keeper.outsideChange(start.id, id); },
        edited: (id: string) => keeper.forget({ projectId: start.id, entryId: id }),
      } as never),
      splitRef: { get current() { return { panes: [...shown.keys()].map((id) => ({ kind: "entry", id })) } as never; }, set current(_) {} },
      activeRef: ref(start.order[0]), structuralSelect: ref(false), paneEditors: ref({}), pendingJump: ref(null), pendingContentChange: bridge.pendingContentChange,
    });
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  adoptTimeline(start);
  setUndoProject(start.id);
  opened.push(app);
  return app;
}
type App = ReturnType<typeof open>;
const opened: { close(): void }[] = [];

let clock = 0;
beforeEach(() => {
  clock = 1_900_000_000_000;
  vi.useFakeTimers({ toFake: ["Date"], now: clock });
});
afterEach(() => {
  for (const app of opened.splice(0)) app.close();
  setUndoProject(null);
  setGateDomForTesting(null);
  vi.useRealTimers();
});
const pass = (ms: number) => vi.setSystemTime((clock += ms));

/** One change in a section's editor; `ms` after the last thing done, in a turn of its own as every key is. */
async function change(app: App, id: string, make: (tr: Transaction) => Transaction, ms = 10) {
  pass(ms);
  const editor = app.editor(id);
  editor.view.dispatch(make(editor.state.tr).setTime(clock));
  await null;
}
/** Types right after what was typed last, at the end of the section's first paragraph. */
const type = (app: App, id: string, text: string, ms = 10) => change(app, id, (tr) => tr.insertText(text, tr.doc.firstChild!.nodeSize - 1), ms);
const note = (id: string) => ({ label: "Insert footnote", amend: (p: Project): Project => ({ ...p, research: { ...p.research!, footnotes: [...p.research!.footnotes, { id, text: "" }] } }) });
/** A footnote put in at the end of the first paragraph, with its record riding on it. */
const addNote = (app: App, id: string, noteId: string, ms = 10) =>
  change(app, id, (tr) => {
    rideWith(tr, note(noteId));
    return tr.insert(tr.doc.firstChild!.nodeSize - 1, tr.doc.type.schema.nodes.footnoteReference.create({ id: noteId }));
  }, ms);
const kinds = (items: Item[]) => items.map((item) => (item.kind === "step" && item.events ? "step+" : item.kind));
/** As an editor writes it, with every attribute. */
const written = (content: JSONContent) => schema.nodeFromJSON(content).toJSON();
/** What a person made: the project without its stamps, and without the plain text, which is made from the content. */
const made = ({ revision: _r, updatedAt: _u, entries, ...rest }: Project) =>
  JSON.parse(JSON.stringify({ ...rest, entries: entries.map(({ updatedAt: _e, contentRevision: _c, text: _t, ...e }) => ({ ...e, content: written(e.content) })) }));
/** The page shows what is saved. */
function expectPageIsSaved(app: App) {
  for (const [id, { editor }] of app.shown) expect(editor.getJSON()).toEqual(written(app.project.entries.find((e) => e.id === id)!.content));
}

describe("typing and project steps in one list", () => {
  it("a letter, a rename step, a letter, all inside 500 ms: two marks and one step, in order", async () => {
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    const states = [made(app.project)];
    const did = async (what: () => unknown) => { await what(); states.push(made(app.project)); };
    await did(() => type(app, a.id, "x"));
    await did(() => app.rename("Second"));
    await did(() => type(app, a.id, "y"));
    expect(kinds(timelineOf(app.project.id).done)).toEqual(["mark", "step", "mark"]);
    for (const at of [2, 1, 0]) { app.undo(); expect(made(app.project)).toEqual(states[at]); }
    expect(app.undo()).toBe(false);
    for (const at of [1, 2, 3]) { app.redo(); expect(made(app.project)).toEqual(states[at]); }
    expect(app.redo()).toBe(false);
    expectPageIsSaved(app);
  });

  it("an undone or redone step also ends the typing: the next letter is a mark of its own", async () => {
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    app.rename("Second");
    await type(app, a.id, "x");
    app.api.undoStep(app.project.id, (timelineOf(app.project.id).done[0] as { id: number }).id);
    await type(app, a.id, "y");
    expect(kinds(timelineOf(app.project.id).done)).toEqual(["mark", "mark"]);
  });

  it.each([0, 130])("after %i events: a letter, then a change with a rider right beside it inside 500 ms: undo twice gives the start, redo twice the end", async (events) => {
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    for (let i = 0; i < events; i++) await type(app, a.id, "x", 1000);
    pass(1000);
    const states = [made(app.project)];
    await type(app, a.id, "y");
    states.push(made(app.project));
    await addNote(app, a.id, "n1");
    states.push(made(app.project));
    expect(app.project.research!.footnotes).toHaveLength(1);
    expect(kinds(timelineOf(app.project.id).done).slice(-2)).toEqual(["mark", "step+"]);
    app.undo();
    expect(made(app.project)).toEqual(states[1]);
    app.undo();
    expect(made(app.project)).toEqual(states[0]);
    app.redo();
    expect(made(app.project)).toEqual(states[1]);
    app.redo();
    expect(made(app.project)).toEqual(states[2]);
    expect(app.notices).toEqual([]);
    expectPageIsSaved(app);
  });

  it("a letter and then a step in one turn, as a script or a pasted note may do it: the letter stays an item of its own", async () => {
    for (const [then, list] of [
      [(app: App) => app.rename("Second"), ["mark", "step"]],
      [(_app: App, { view }: Editor) => { const { tr } = view.state; rideWith(tr, note("n1")); view.dispatch(tr.insert(3, tr.doc.type.schema.nodes.footnoteReference.create({ id: "n1" }))); }, ["mark", "step+"]],
    ] as const) {
      const a = section("A");
      const app = open(book(a));
      app.show(a.id);
      const states = [made(app.project)];
      const editor = app.editor(a.id);
      editor.view.dispatch(editor.state.tr.insertText("x", 2));
      states.push(made(app.project));
      then(app, editor);
      await null;
      expect(kinds(timelineOf(app.project.id).done)).toEqual(list);
      for (const state of [states[1], states[0]]) expect([app.undo(), made(app.project)]).toEqual([true, state]);
      expect(app.undo()).toBe(false);
      app.close();
    }
  });

  it("past 120 events the oldest items go, a step with an event among them", async () => {
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    app.rename("Second");
    await addNote(app, a.id, "n1");
    for (let i = 0; i < 119; i++) await type(app, a.id, "x", 1000);
    expect(undoDepth(app.editor(a.id).state)).toBe(120);
    expect(kinds(timelineOf(app.project.id).done).slice(0, 3)).toEqual(["step", "step+", "mark"]);
    await type(app, a.id, "x", 1000);
    const depth = undoDepth(app.editor(a.id).state);
    expect(depth).toBeLessThan(120);
    // The rename holds no event and is reached once the typing that is left has been taken back.
    expect(kinds(timelineOf(app.project.id).done)).toEqual(["step", ...Array(depth).fill("mark")]);
    for (let i = 0; i < depth; i++) app.undo();
    expect(app.project.title).toBe("Second");
    app.undo();
    expect(app.project.title).toBe("Book");
    expect(app.undo()).toBe(false);
    expect(app.project.research!.footnotes).toHaveLength(1);
  });

  it("a letter in one section, one in another, one in the first again, all at once: they go back in that order", async () => {
    const [a, b] = [section("A"), section("B")];
    const app = open(book(a, b));
    app.show(a.id);
    app.show(b.id);
    await type(app, a.id, "1");
    await type(app, b.id, "2");
    await type(app, a.id, "3");
    const texts = () => [app.text(a.id), app.text(b.id)].join(" ");
    const seen = [texts()];
    while (app.undo()) seen.push(texts());
    expect(seen).toEqual(["a13 b2", "a1 b2", "a1 b", "a b"]);
  });

  const deleteNote = (app: App, id: string, noteId: string) =>
    change(app, id, (tr) => {
      rideWith(tr, { label: "Delete footnote", amend: (p) => ({ ...p, research: { ...p.research!, footnotes: p.research!.footnotes.filter((n) => n.id !== noteId) } }) });
      tr.doc.descendants((node, pos) => { if (node.attrs.id === noteId) tr.delete(pos, pos + 1); });
      return tr;
    });

  it("a deleted note, then typing: two undos bring mark and note back together, and the caret stays in its words", async () => {
    const a = section("A", doc([words("one")], [words("two")]));
    const app = open(book(a));
    app.show(a.id);
    await addNote(app, a.id, "n1");
    const start = made(app.project);
    await deleteNote(app, a.id, "n1");
    await change(app, a.id, (tr) => tr.setSelection(TextSelection.atEnd(tr.doc)));
    await change(app, a.id, (tr) => tr.insertText("x", tr.doc.content.size - 1));
    app.undo();
    expect([app.text(a.id), app.project.research!.footnotes.length]).toEqual(["one\n\ntwo", 0]);
    app.undo();
    expect(made(app.project)).toEqual(start);
    expect(app.editor(a.id).state.selection.$from.parent.textContent).toBe("two");
    expectPageIsSaved(app);
    expect(app.remounts).toBe(0);
  });

  it("a step's marker and its record are put back, and taken out again, in one revision each", async () => {
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    await addNote(app, a.id, "n1");
    const { revision } = app.project;
    app.undo();
    expect([app.project.revision, app.project.research!.footnotes.length]).toEqual([revision + 1, 0]);
    app.redo();
    expect([app.project.revision, app.project.research!.footnotes.length]).toEqual([revision + 2, 1]);
    expect(JSON.stringify(app.project.entries)).toContain("footnoteReference");
    expectPageIsSaved(app);
  });

  it("a deletion that cannot be taken back says why, and leaves the typing before it alone", async () => {
    const [a, b, c] = [section("A"), section("B"), section("C")];
    const app = open(book(a, b, c));
    app.show(a.id);
    await type(app, a.id, " new");
    app.step("Delete section", (p) => ({ ...p, entries: p.entries.filter((e) => e.id !== b.id), order: [a.id, c.id] }));
    app.api.mutate((p) => ({ ...p, order: [c.id, a.id] }), undefined, { undo: false });
    app.undo();
    expect(app.notices).toEqual([expect.stringContaining("Could not undo “Delete section”. That list was reordered after this step.")]);
    expect([app.text(a.id), app.project.order]).toEqual(["a new", [c.id, a.id]]);
  });
});

describe("what an editor adds to a change", () => {
  const li = (text: string) => ({ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [words(text)] }] }] });

  it("typing, a step, then a last paragraph that becomes a heading or a list, so that the editor adds an empty one: three undos give the start, three redos the end", async () => {
    for (const make of [
      (editor: Editor) => editor.chain().setTextSelection(editor.state.doc.content.size - 1).toggleHeading({ level: 2 }).run(),
      (editor: Editor) => editor.chain().setTextSelection(editor.state.doc.content.size - 1).toggleBulletList().run(),
    ]) {
      const a = section("A", doc([words("first")], [words("second")]));
      const app = open(book(a));
      app.show(a.id);
      const start = made(app.project);
      await type(app, a.id, " typed");
      app.rename("Second");
      make(app.editor(a.id));
      await null;
      expect(app.project.entries[0].content.content).toHaveLength(3);
      expect(kinds(timelineOf(app.project.id).done)).toEqual(["mark", "step", "mark"]);
      expect(undoDepth(app.editor(a.id).state)).toBe(2);
      const end = made(app.project);
      for (let i = 0; i < 3; i++) expect(app.undo()).toBe(true);
      expect(made(app.project)).toEqual(start);
      for (let i = 0; i < 3; i++) expect(app.redo()).toBe(true);
      expect(made(app.project)).toEqual(end);
      expectPageIsSaved(app);
      app.close();
    }
  });

  it("the empty paragraph after a saved list, added at the first click, is nothing to undo and leaves Redo alone", async () => {
    const a = section("A", { type: "doc", content: [...doc([words("first")]).content!, li("item")] });
    const app = open(book(a));
    app.show(a.id);
    app.rename("Second");
    app.undo();
    const { view } = app.editor(a.id);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)));
    await null;
    expect(view.state.doc.childCount).toBe(3);
    expect(undoDepth(view.state)).toBe(0);
    expect(undoAvailable(app.project.id)).toBe(false);
    expect(app.redo()).toBe(true);
    expect(app.project.title).toBe("Second");
  });

  const table = (...rows: string[][]) => ({ type: "table", content: rows.map((cells) => ({ type: "tableRow", content: cells.map((c) => ({ type: "tableCell", content: [{ type: "paragraph", content: [words(c)] }] })) })) });
  it.each([
    [false, "a list", li("item")], [true, "a list", li("item")],
    [false, "a table that lacks a cell", table(["x", "y"], ["z"])], [true, "a table that lacks a cell", table(["x", "y"], ["z"])],
  ] as const)("a step that is the first change of a section saved without what the editor adds to it is undone in place (Scroll through sections: %s, %s last)", async (scroll, _what, last) => {
    const [a, b] = [section("A"), section("B", { type: "doc", content: [...doc([words("here")]).content!, last] })];
    const comment = { id: "c", entryId: b.id, quote: "ere", text: "", resolved: false, createdAt: "", kind: "comment" as const, anchor: createCommentAnchor(schema.nodeFromJSON(b.content), 2, 5, 0)! };
    const app = open({ ...book(a, b), annotations: [comment] }, { scroll });
    app.show(a.id);
    app.show(b.id);
    /** Without the stamp of the comment's anchor: the section's revision. */
    const now = () => JSON.parse(JSON.stringify(made(app.project), (key, value) => (key === "entryRevision" ? undefined : value)));
    const states = [now()];
    await type(app, a.id, "x");
    states.push(now());
    await addNote(app, b.id, "n1");
    states.push(now());
    for (const at of [1, 0]) expect([app.undo(), now()]).toEqual([true, states[at]]);
    for (const at of [1, 2]) expect([app.redo(), now()]).toEqual([true, states[at]]);
    expectPageIsSaved(app);
    for (const at of [1, 0]) expect([app.undo(), now()]).toEqual([true, states[at]]);
    expect(app.remounts).toBe(0);
    // What the editor added is unsaved again: the next letter writes it, and the comment goes along.
    await change(app, b.id, (tr) => tr.insertText("T", 1));
    expectPageIsSaved(app);
    if (!scroll && last.type === "table") return; // there a repaired table lets the comments of its section go, as after opening it
    expect(app.project.annotations![0]).toMatchObject({ quote: "ere", anchor: { status: "attached", from: 3, to: 6 } });
    app.undo();
    expect(app.text(b.id)).not.toContain("T");
    expect(app.project.annotations![0]).toMatchObject({ quote: "ere", anchor: { status: "attached", from: 2, to: 5 } });
  });
});

/** What a section can end in, for which the editor adds an empty last line. */
const ENDS: Record<string, JSONContent> = (() => {
  const line = { type: "paragraph", content: [words("a last cat")] };
  return {
    heading: { type: "heading", attrs: { level: 2 }, content: line.content },
    list: { type: "bulletList", content: [{ type: "listItem", content: [line] }] },
    table: { type: "table", content: [line, line].map((l) => ({ type: "tableRow", content: [l, l].map((c) => ({ type: "tableCell", content: [c] })) })) },
    picture: { type: "image", attrs: { assetId: "a".repeat(64), alt: "a cat" } },
    "page break": { type: "pageBreak" },
  };
})();
const endingIn = (what: string, title = "A") => section(title, { type: "doc", content: [...doc([words("a cat sat")]).content!, ENDS[what]] });
/** Without the empty last line that the editor added. */
function withoutAddedLine(content: JSONContent): JSONContent {
  const blocks = content.content!;
  const added = blocks.length > 1 && blocks.at(-2)!.type !== "paragraph" && JSON.stringify(blocks.at(-1)) === JSON.stringify(written(doc([])).content[0]);
  return added ? { ...content, content: blocks.slice(0, -1) } : content;
}
const withoutAddedLines = (p: Project) =>
  ({ ...made(p), entries: (made(p).entries as Entry[]).map((e) => ({ ...e, content: withoutAddedLine(e.content) })) });
/** The page shows what is saved, and at most the editor's empty last line besides: not saved until the next letter. */
function expectPageIsSavedButForTheLine(app: App) {
  for (const [id, { editor }] of app.shown) {
    const saved = written(app.project.entries.find((e) => e.id === id)!.content);
    expect([editor.getJSON(), withoutAddedLine(editor.getJSON())]).toContainEqual(saved);
  }
}

describe.each([false, true])("a section that ends in no paragraph (Scroll through sections: %s)", (scroll) => {
  const replace = (from: string, to: string) => (p: Project): Project =>
    ({ ...p, entries: p.entries.map((e) => ({ ...e, content: JSON.parse(JSON.stringify(e.content).replaceAll(from, to)) })) });

  it.each(Object.keys(ENDS))("%s: a letter typed and taken back does not stand in the way of the step before it, all along a chain", async (what) => {
    for (const keepEditors of [true, false]) {
      const a = endingIn(what);
      const app = open(book(a), { scroll });
      app.show(a.id);
      const states = [made(app.project)];
      const lines = [withoutAddedLines(app.project)];
      const next = () => { states.push(made(app.project)); lines.push(withoutAddedLines(app.project)); };
      app.step("Replace", replace("cat", "dog"), { keepEditors });
      next();
      await type(app, a.id, "x");
      next();
      expect([app.undo(), app.undo()]).toEqual([true, true]);
      expect(withoutAddedLines(app.project)).toEqual(lines[0]);
      expectPageIsSaved(app);
      expect(app.redo()).toBe(true);
      expect(withoutAddedLines(app.project)).toEqual(lines[1]);
      expect(app.redo()).toBe(true);
      expect(made(app.project)).toEqual(states[2]);
      // On from there: steps and letters in turn, each letter in the same words the next step changes.
      for (const [from, to] of [["dog", "cow"], ["cow", "hen"], ["hen", "fox"]]) {
        app.step("Replace", replace(from, to), { keepEditors: true });
        next();
        await type(app, a.id, "x", 1000);
        next();
      }
      const last = states.length - 1;
      for (let round = 0; round < 2; round++) {
        for (let at = last - 1; at >= (keepEditors ? 0 : 2); at--) {
          expect(app.undo(), `undo to ${at}`).toBe(true);
          expect(withoutAddedLines(app.project), `undo to ${at}`).toEqual(lines[at]);
          expectPageIsSaved(app);
        }
        for (let at = keepEditors ? 1 : 3; at <= last; at++) {
          expect(app.redo(), `redo to ${at}`).toBe(true);
          expect(withoutAddedLines(app.project), `redo to ${at}`).toEqual(lines[at]);
        }
        expect(made(app.project)).toEqual(states[last]);
      }
      expect(app.notices).toEqual([]);
      app.close();
    }
  });

  it.each([...Object.keys(ENDS), "paragraph"])("%s: an added section goes again once the letter typed in it is taken back", async (what) => {
    const [a, b] = [section("A"), what === "paragraph" ? section("B") : endingIn(what, "B")];
    const app = open(book(a), { scroll });
    app.show(a.id);
    const start = made(app.project);
    app.step("Add section", (p) => ({ ...p, entries: [...p.entries, b], order: [...p.order, b.id] }));
    app.show(b.id);
    await type(app, b.id, "x");
    expect(app.undo()).toBe(true);
    expect(app.undo()).toBe(true);
    expect(made(app.project)).toEqual(start);
    expect(app.notices).toEqual([]);
  });

  it.each(Object.keys(ENDS))("%s: a step made after the letter was taken back is redone too", async (what) => {
    const a = endingIn(what);
    const app = open(book(a), { scroll });
    app.show(a.id);
    app.step("Replace", replace("cat", "dog"), { keepEditors: true });
    await type(app, a.id, "x");
    app.undo();
    app.step("Replace", replace("sat", "ran"), { keepEditors: true });
    const end = made(app.project);
    for (const press of [app.undo, app.undo, app.redo, app.redo]) expect(press()).toBe(true);
    expect(made(app.project)).toEqual(end);
    expect(app.notices).toEqual([]);
  });

  it.each(Object.keys(ENDS))("%s: split off from the paragraph after it, a letter there and one in the next section: all of it back, and all of it again", async (what) => {
    const a = section("A", { type: "doc", content: [...doc([words("a cat sat")]).content!, ENDS[what], ...doc([words("tail")]).content!] });
    const b = section("B");
    const app = open(book(a, b), { scroll });
    app.show(a.id);
    app.show(b.id);
    const states = [made(app.project)];
    const at = schema.nodeFromJSON(a.content);
    app.step("Split section", (p) => splitEntry(p, a.id, at.content.size - at.lastChild!.nodeSize, "Tail"), { keepEditors: true });
    states.push(made(app.project));
    await type(app, a.id, "x");
    states.push(made(app.project));
    await type(app, b.id, "y", 1000);
    states.push(made(app.project));
    const lines = states.map((state) => withoutAddedLines(state as Project));
    for (let round = 0; round < 2; round++) {
      for (const i of [2, 1, 0]) expect([app.undo(), withoutAddedLines(app.project)]).toEqual([true, lines[i]]);
      expect(made(app.project)).toEqual(states[0]);
      for (const i of [1, 2, 3]) expect([app.redo(), withoutAddedLines(app.project)]).toEqual([true, lines[i]]);
      expect(made(app.project)).toEqual(states[3]);
    }
    expect(app.notices).toEqual([]);
  });

  it("empty lines the writer typed at the end, or a letter in the last one, are later typing: the step waits, and is done when they are taken back", async () => {
    for (const what of Object.keys(ENDS)) for (const write of [
      (tr: Transaction) => tr.insert(tr.doc.content.size, tr.doc.type.schema.nodes.paragraph.create()),
      (tr: Transaction) => tr.insertText("x", tr.doc.content.size - 1),
      (tr: Transaction) => tr.setNodeAttribute(tr.doc.content.size - 2, "textAlign", "center"),
    ]) {
      const a = endingIn(what);
      const app = open(book(a), { scroll });
      app.show(a.id);
      const start = made(app.project);
      app.step("Replace", replace("cat", "dog"), { keepEditors: true });
      const { id } = timelineOf(app.project.id).done.at(-1)!;
      const { view } = app.editor(a.id);
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1))); // the editor adds its line
      await change(app, a.id, write, 1000);
      const saved = app.project;
      expect(app.api.undoStep(app.project.id, id)).toBe(false);
      expect(app.project).toBe(saved);
      expect(app.undo()).toBe(true);
      expect(app.api.undoStep(app.project.id, id)).toBe(true);
      expect(withoutAddedLines(app.project)).toEqual(start);
      app.close();
    }
  });
});

describe.each([false, true])("typing in a section that Undo takes away (Scroll through sections: %s)", (scroll) => {
  const added = (what?: string) => (p: Project): Project => {
    const b = what ? endingIn(what, "New") : section("New", doc([]));
    return { ...p, entries: [...p.entries, b], order: [...p.order, b.id] };
  };
  const [head] = [ENDS.heading];
  const ways: [string, () => Entry, (p: Project) => Project][] = [
    ["a new section", () => section("A"), added()],
    ["a new section that ends in a list", () => section("A"), added("list")],
    ["a split", () => section("A", doc([words("one")], [words("two")])), (p) => splitEntry(p, p.order[0], 5, "Tail")],
    ["a split before a heading", () => section("A", { type: "doc", content: [...doc([words("one")]).content!, head] }), (p) => splitEntry(p, p.order[0], 5, "Tail")],
    ["a split behind a heading", () => section("A", { type: "doc", content: [head, ...doc([words("two")]).content!] }), (p) => splitEntry(p, p.order[0], schema.nodeFromJSON(head).nodeSize, "Tail")],
    ["a fragment", () => section("A"), (p) => ({ ...p, entries: [...p.entries, { ...section("Kept"), kind: "fragment" }] })],
  ];

  it.each(ways)("%s: letters, a note, a comment, a step in it, a comment's words deleted, a letter in another section: all of it back, and all of it again", async (_what, first, step) => {
    const app = open(book(first(), section("Z")), { scroll });
    const [a, z] = app.project.entries;
    app.show(a.id);
    app.show(z.id);
    const states = [withoutAddedLines(app.project)];
    const did = async (what: () => unknown) => { await what(); states.push(withoutAddedLines(app.project)); };
    await did(() => app.step("Add", step, { keepEditors: true }));
    const { id } = app.project.entries.find((e) => e.id !== a.id && e.id !== z.id)!;
    app.show(id);
    await did(() => type(app, id, " hen", 1000));
    await did(() => addNote(app, id, "n1", 1000));
    await did(() => app.step("Add comment", (p) => {
      const e = p.entries.find((e) => e.id === id)!, content = schema.nodeFromJSON(e.content), at = content.firstChild!.nodeSize - 5;
      return { ...p, annotations: [{ id: "c", entryId: id, quote: "hen", text: "Why?", resolved: false, createdAt: "", kind: "comment", anchor: createCommentAnchor(content, at, at + 3, e.contentRevision ?? 0)! }] };
    }));
    expect(app.project.annotations![0].quote).toBe("hen");
    await did(() => change(app, id, (tr) => tr.insertText("Now ", 1), 1000));
    await did(() => app.step("Replace", (p) => ({ ...p, entries: p.entries.map((e) => (e.id === id ? { ...e, content: JSON.parse(JSON.stringify(e.content).replace("Now", "Then")) } : e)) }), { keepEditors: true }));
    await did(() => change(app, z.id, (tr) => tr.insertText("y", 1), 1000));
    await did(() => change(app, id, (tr) => { const { from, to } = app.project.annotations![0].anchor!; return tr.delete(from, to); }, 1000));
    await did(() => type(app, id, "!", 1000));
    expect(app.project.annotations![0].anchor!.status).toBe("detached");
    const [stamped, end] = [(p: object) => JSON.parse(JSON.stringify(p, (key, value) => (key === "entryRevision" ? undefined : value))), states.length - 1];
    for (let round = 0; round < 2; round++) {
      for (let at = end - 1; at >= 0; at--) expect([app.undo(), at, stamped(withoutAddedLines(app.project))]).toEqual([true, at, stamped(states[at])]);
      expect(app.undo()).toBe(false);
      for (let at = 1; at <= end; at++) {
        expect([app.redo(), at, stamped(withoutAddedLines(app.project))]).toEqual([true, at, stamped(states[at])]);
        app.show(id); // the page draws it
      }
      expect(app.redo()).toBe(false);
      expectPageIsSavedButForTheLine(app);
    }
    expect(app.notices).toEqual([]);
  });

  it("leaving a section is as before: what was taken back in it goes with its editor, or waits for it where it is kept", async () => {
    const [a, b] = [section("A"), section("B")];
    const app = open(book(a, b), { scroll });
    app.show(a.id);
    app.show(b.id);
    await type(app, b.id, "x");
    app.undo();
    app.hide(b.id);
    expect(app.redo()).toBe(false);
    app.show(b.id);
    expect([app.redo(), app.text(b.id)]).toEqual(scroll ? [true, "bx"] : [false, "b"]);
  });
});

it("typing taken back in a section off the page, whose words an Undo then changes: Redo brings both back, and Undo takes both back again", async () => {
  const [a, b] = [section("A"), section("B")];
  const app = open(book(a, b), { scroll: true });
  app.show(a.id);
  app.show(b.id);
  const states = [made(app.project)];
  app.step("Replace", (p) => ({ ...p, entries: p.entries.map((e) => (e.id === b.id ? { ...e, content: doc([words("new")]) } : e)) }), { keepEditors: true });
  states.push(made(app.project));
  await type(app, b.id, " typed", 1000);
  states.push(made(app.project));
  expect([app.undo(), made(app.project)]).toEqual([true, states[1]]);
  app.hide(b.id); // scrolled away: its editor is kept, until the Undo changes the words
  expect([app.undo(), made(app.project)]).toEqual([true, states[0]]);
  for (const at of [1, 2]) expect([app.redo(), made(app.project)]).toEqual([true, states[at]]);
  for (const at of [1, 0]) expect([app.undo(), made(app.project)]).toEqual([true, states[at]]);
  app.show(b.id);
  expectPageIsSaved(app);
  expect(app.notices).toEqual([]);
});

describe("comments that go along with cut words", () => {
  /** Cuts, pastes or deletes the words `on`, each a second after the last; pasted over nothing where `on` is empty: at the end of the first paragraph. */
  async function act(app: App, [what, id, on]: readonly ["cut" | "paste" | "delete", string, string]) {
    app.draw();
    const editor = app.editor(id);
    const at = on ? editor.getText({ blockSeparator: "\n\n" }).indexOf(on) + 1 : editor.state.doc.firstChild!.nodeSize - 1;
    expect(at).toBeGreaterThan(0);
    await change(app, id, (tr) => tr.setSelection(TextSelection.create(tr.doc, at, at + on.length)), 1000);
    const { plugins } = editor.state, view = { get state() { return editor.state; }, dispatch: editor.view.dispatch.bind(editor.view) } as unknown as EditorView;
    if (what === "paste") {
      const event = { clipboardData: { getData: () => "", files: [], items: [] }, preventDefault: none } as unknown as ClipboardEvent;
      const slice = Slice.fromJSON(editor.schema, clip as never), mine = plugins.filter((p) => !(p as unknown as { key: string }).key.startsWith("handlePasteLink"));
      for (const p of mine) p.props.handleDOMEvents?.paste?.call(p, view, event);
      if (!mine.some((p) => p.props.handlePaste?.call(p, view, event, slice))) view.dispatch(editor.state.tr.replaceSelection(slice).setMeta("paste", true).setMeta("uiEvent", "paste"));
    } else {
      if (what === "cut") {
        clip = editor.state.selection.content().toJSON();
        for (const p of plugins) p.props.handleDOMEvents?.cut?.call(p, view, {} as ClipboardEvent);
      }
      view.dispatch(editor.state.tr.deleteSelection().setTime(clock));
    }
    await null;
  }
  let clip: unknown;

  it.each([
    ["the words beside the old place deleted since", [["cut", "a", "say Echo now "], ["paste", "b", ""], ["delete", "a", "two"]]],
    ["pasted over the words round the old place", [["cut", "a", "Echo"], ["paste", "a", "ay  no"]]],
    ["pasted right beside the old place, then deleted with what is round it", [["cut", "a", "Echo"], ["paste", "a", " now"], ["delete", "a", " Echo two"]]],
  ] as const)("every Undo and Redo puts the comment where it was: %s", async (_what, acts) => {
    const a = section("A", doc([words("One say Echo now two.")], [words("End.")])), b = section("B", doc([words("Here Kilo now.")], [words("End.")]));
    const on = (e: Entry, quote: string) => {
      const from = e.text.indexOf(quote) + 1;
      return { id: quote, entryId: e.id, quote, text: "", resolved: false, createdAt: "", kind: "comment" as const, anchor: createCommentAnchor(schema.nodeFromJSON(e.content), from, from + quote.length, 0)! };
    };
    const app = open({ ...book(a, b), annotations: [on(a, "Echo"), on(b, "Kilo")] });
    app.show(a.id);
    app.show(b.id);
    const now = () => [app.text(a.id)!.replace(/\n+/, "/"), app.text(b.id)!.replace(/\n+/, "/"), ...app.project.annotations!.map((c) => [c.entryId === a.id ? "a" : "b", c.quote, c.anchor!.lost ? "lost" : c.anchor!.from])];
    const states = [now()];
    for (const [what, id, words] of acts) {
      await act(app, [what, id === "a" ? a.id : b.id, words]);
      states.push(now());
    }
    const back = states.slice(1).map(() => (app.undo(), now())).reverse();
    const forth = states.slice(1).map(() => (app.redo(), now()));
    expect([back, forth]).toEqual([states.slice(0, -1), states.slice(1)]);
  });
});

describe("which editors count", () => {
  it("a parked editor's marks are passed and come back when it resumes", async () => {
    const [a, b] = [section("A"), section("B")];
    const app = open(book(a, b), { scroll: true });
    app.show(a.id);
    app.show(b.id);
    app.rename("Second");
    await type(app, a.id, "x");
    const { editor } = app.shown.get(a.id)!;
    app.hide(a.id);
    app.undo();
    expect([app.project.title, app.text(a.id)]).toEqual(["Book", "ax"]);
    expect(undoAvailable(app.project.id)).toBe(false);
    app.show(a.id);
    expect(app.editor(a.id)).toBe(editor);
    expect(undoAvailable(app.project.id)).toBe(true);
    app.undo();
    expect(app.text(a.id)).toBe("a");
    app.redo();
    app.redo();
    expect([app.project.title, app.text(a.id)]).toEqual(["Second", "ax"]);
  });

  it("a destroyed editor's marks are gone and its step stays, and is taken back from what it holds", async () => {
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    await type(app, a.id, "x");
    const before = made(app.project);
    await addNote(app, a.id, "n1");
    const after = made(app.project);
    app.hide(a.id);
    expect(kinds(timelineOf(app.project.id).done)).toEqual(["step"]);
    app.undo();
    expect(made(app.project)).toEqual(before);
    app.redo();
    expect(made(app.project)).toEqual(after);
  });

  it("a destroyed editor's step that was undone in it can be redone without it", async () => {
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    await addNote(app, a.id, "n1");
    const after = made(app.project);
    app.undo();
    app.hide(a.id);
    app.show(a.id);
    app.redo();
    expect(made(app.project)).toEqual(after);
    expect(app.notices).toEqual([]);
    expectPageIsSaved(app);
  });

  it("a step whose change is in a parked editor: taken back there too, silently, and the editor keeps its typing", async () => {
    const [a, b] = [section("A"), section("B")];
    const app = open(book(a, b), { scroll: true });
    const warned = vi.spyOn(console, "warn").mockImplementation(none);
    app.show(a.id);
    app.show(b.id);
    await type(app, a.id, "x");
    await addNote(app, a.id, "n1");
    const { editor } = app.shown.get(a.id)!;
    app.hide(a.id);
    app.undo();
    expect(app.project.research!.footnotes).toEqual([]);
    app.show(a.id);
    expect(app.editor(a.id)).toBe(editor);
    expectPageIsSaved(app);
    app.undo();
    expect(app.text(a.id)).toBe("a");
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
  });
});

describe("a step changes the words of an open editor in place", () => {
  const big = [{ type: "textFormat", attrs: { fontSize: "18pt" } }];
  const restyled = (id: string) => (p: Project): Project => ({ ...p, entries: p.entries.map((e) => (e.id === id ? { ...e, content: JSON.parse(JSON.stringify(e.content, (k, v) => (k === "marks" ? undefined : v))) } : e)) });

  it("a letter, then a change that takes a size mark off every word in place, then a letter: three undos give the start", async () => {
    const a = section("A", doc([words("one two ", big), words("three")], [words("four", big)]));
    const app = open(book(a));
    app.show(a.id);
    const start = made(app.project);
    await change(app, a.id, (tr) => tr.insertText("x", 4));
    app.step("Take the size away", restyled(a.id), { keepEditors: true });
    expect(app.remounts).toBe(0);
    expectPageIsSaved(app);
    await change(app, a.id, (tr) => tr.insertText("y", 5));
    const end = made(app.project);
    for (let i = 0; i < 3; i++) expect(app.undo()).toBe(true);
    expect(app.remounts).toBe(0);
    expect(made(app.project)).toEqual(start);
    expectPageIsSaved(app);
    for (let i = 0; i < 3; i++) app.redo();
    expect(made(app.project)).toEqual(end);
    expect(app.redo()).toBe(false);
  });

  it("only the words that differ are replaced: typing in the paragraph after them can still be taken back", async () => {
    const a = section("A", doc([words("aa cat")], [words("dog")]));
    const app = open(book(a));
    app.show(a.id);
    await change(app, a.id, (tr) => tr.insertText("!", tr.doc.content.size - 1));
    app.step("Replace", (p) => ({ ...p, entries: p.entries.map((e) => ({ ...e, content: JSON.parse(JSON.stringify(e.content).replace("aa cat", "aaa cats")) })) }), { keepEditors: true });
    expect(app.remounts).toBe(0);
    expect(app.editor(a.id).getText()).toBe("aaa cats\n\ndog!");
    app.undo();
    expect(app.editor(a.id).getText()).toBe("aa cat\n\ndog!");
    app.undo();
    expect(app.editor(a.id).getText()).toBe("aa cat\n\ndog");
    expectPageIsSaved(app);
  });

  const swap = (from: string, to: string) => (p: Project): Project => ({ ...p, entries: p.entries.map((e) => ({ ...e, content: JSON.parse(JSON.stringify(e.content).replaceAll(from, to)) })) });

  it.each([
    ["typed over the new word", "cat", "dog", (tr: Transaction) => tr.insertText("horse", 5, 8)],
    ["typed at its last letter", "cat", "cats", (tr: Transaction) => tr.insertText("Q", 7)],
    ["typed inside it", "cat", "cXtXt", (tr: Transaction) => tr.insertText("M", 7)],
    ["a list made of it", "cat", "dog", null],
  ])("words replaced by a step, then %s: undo and redo both, twice over, and every state is exact", async (_what, from, to, make) => {
    const a = section("A", doc([words("the cat sat")], [words("tail")]));
    const app = open(book(a));
    app.show(a.id);
    const states = [made(app.project)];
    app.step("Replace", swap(from, to), { keepEditors: true });
    states.push(made(app.project));
    if (make) await change(app, a.id, make, 1000);
    else app.editor(a.id).chain().setTextSelection(6).toggleBulletList().run();
    await null;
    states.push(made(app.project));
    for (let i = 0; i < 2; i++) {
      for (const at of [1, 0]) expect([app.undo(), made(app.project)]).toEqual([true, states[at]]);
      for (const at of [1, 2]) expect([app.redo(), made(app.project)]).toEqual([true, states[at]]);
    }
    expect(app.remounts).toBe(0);
    expectPageIsSaved(app);
  });

  it("typing in the very words that a step then replaces can still be taken back after the step", async () => {
    const a = section("A", doc([words("the c")]));
    const app = open(book(a));
    app.show(a.id);
    const start = made(app.project);
    await type(app, a.id, "at");
    app.step("Replace", swap("cat", "dog"), { keepEditors: true });
    const end = made(app.project);
    app.undo();
    app.undo();
    expect(made(app.project)).toEqual(start);
    app.redo();
    app.redo();
    expect(made(app.project)).toEqual(end);
    expect(app.remounts).toBe(0);
  });

  it("only the open project's editor takes the words, though a duplicate's section has the same id", () => {
    const a = section("A", doc([words("a cat")]));
    const other = open({ ...book(a), id: "other" });
    other.show(a.id);
    const app = open(book(a));
    app.show(a.id);
    app.step("Replace", swap("cat", "dog"), { keepEditors: true });
    expect([app.editor(a.id).getText(), other.editor(a.id).getText()]).toEqual(["a dog", "a cat"]);
  });

  it("an editor that cannot take the words, or whose section went, answers false or is drawn again", async () => {
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    const editor = app.editor(a.id);
    expect(applyContentInPlace(editor, { type: "doc", content: [{ type: "no such block" }] })).toBe(false);
    expect(applyContentInPlace(editor, { type: "doc", content: [{ type: "text", text: "loose" }] })).toBe(false);
    expect(editor.getText()).toBe("a");
    expect(applyContentInPlace(editor, app.project.entries[0].content)).toBe(true);
  });

  it("an editor that still holds the repair of its saved words is drawn again", async () => {
    const table = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [words("cell")] }] }] }] };
    const a = section("A", { type: "doc", content: [{ type: "paragraph", content: [words("a cat")] }, table] });
    const app = open(book(a));
    app.show(a.id);
    const editor = app.editor(a.id);
    holdOnMount(editor);
    expect(applyContentInPlace(editor, doc([words("other")]))).toBe(false);
    expect(editor.getText()).toContain("a cat");
    app.step("Replace", (p) => ({ ...p, entries: p.entries.map((e) => ({ ...e, content: JSON.parse(JSON.stringify(e.content).replace("cat", "dog")) })) }), { keepEditors: true });
    expect(app.remounts).toBe(1);
    expect(app.editor(a.id).getText()).toContain("a dog");
  });
});

describe("the ways in", () => {
  /** The key as the editor's own keymap answers it. */
  const key = (app: App, id: string, name: string) => {
    const editor = app.editor(id);
    const { config } = editor.extensionManager.extensions.find((e) => e.name === "undoMarks")!;
    const keys = (config.addKeyboardShortcuts as unknown as () => Record<string, () => boolean>)();
    expect(keys[name]()).toBe(true);
  };

  it("while edits are held Undo and Redo change nothing, and the typing is still there to be taken back", async () => {
    setGateDomForTesting({ root: () => null, active: () => null, selection: () => none, listen: () => none });
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    await type(app, a.id, "x");
    const release = (await holdEdits())!;
    runAction("edit.undo", app.ctx);
    key(app, a.id, "Mod-z");
    expect([app.editor(a.id).getText(), app.text(a.id)]).toEqual(["ax", "ax"]);
    release();
    runAction("edit.undo", app.ctx);
    expect([app.editor(a.id).getText(), app.text(a.id)]).toEqual(["a", "a"]);
  });

  it("the notice's Undo waits for a letter that is being composed, as the key does", async () => {
    const heard = new Map<string, (target: never) => void>();
    setGateDomForTesting({ root: () => null, active: () => null, selection: () => none, listen: (name: string, hear: (target: never) => void) => (heard.set(name, hear), none) } as never);
    const app = open(book(section("A")));
    app.rename("Second");
    const [step] = timelineOf(app.project.id).done;
    heard.get("compositionstart")!({ isConnected: true } as never);
    expect(app.api.undoStep(app.project.id, step.id)).toBe(false);
    expect([app.project.title, app.notices]).toEqual(["Second", [STILL_TYPING]]);
    setGateDomForTesting(null);
    expect(app.api.undoStep(app.project.id, step.id)).toBe(true);
    expect(app.project.title).toBe("Book");
  });

  it("Mod-Y and Mod-Z in the editor never go round the list", async () => {
    const a = section("A");
    const app = open(book(a));
    app.show(a.id);
    await type(app, a.id, "x");
    app.rename("Second");
    app.undo();
    app.undo();
    app.rename("Third"); // ends redo in the list; the editor's own history still has the letter
    expect(redoDepth(app.editor(a.id).state)).toBe(1);
    key(app, a.id, "Mod-y");
    expect(app.text(a.id)).toBe("a");
    key(app, a.id, "Mod-z");
    expect(app.project.title).toBe("Book");
  });
});

// Typing, steps, notes, undo and redo in any order, with the real editors and the app's own `mutate`.
describe("in any order", () => {
  type Roll = ReturnType<typeof dice>;
  function dice(seed: number) {
    let x = seed * 7919 + 1;
    const next = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
    return { next, pick: <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)] };
  }
  const RUNS = Number(process.env.UNDO_RUNS ?? 25);
  let made_ = 0;
  const LINE = doc([words("zz")]).content![0];
  const wordsIn = (p: Project) => new Set(p.entries.map((e) => textOf(e.content)).join().match(/<\d+>/g) ?? []);
  const content = (change: (json: string) => string, only?: string) => (p: Project): Project =>
    ({ ...p, entries: p.entries.map((e) => (only && e.id !== only ? e : { ...e, content: JSON.parse(change(JSON.stringify(e.content))) })) });

  /** Something a person does in a section on screen. */
  async function edit(app: App, id: string, { next, pick }: Roll) {
    const size = app.editor(id).state.doc.content.size;
    const spots: number[] = [];
    app.editor(id).state.doc.descendants((node, pos) => { if (node.isTextblock) for (let i = 0; i <= node.content.size; i++) spots.push(pos + 1 + i); });
    const at = next() < 0.4 ? app.editor(id).state.selection.from : pick(spots);
    const [from, to] = [Math.min(at, size - 1), Math.min(at + 1 + Math.floor(next() * 4), size - 1)];
    const ms = pick([5, 100, 800]);
    const r = next();
    if (r < 0.6) await change(app, id, (tr) => tr.insertText(`<${++made_}>`, spots.includes(from) ? from : spots[0]), ms);
    else if (r < 0.7) await change(app, id, (tr) => tr.delete(from, to), ms);
    else if (r < 0.8) await change(app, id, (tr) => tr.addMark(from, to, tr.doc.type.schema.marks.bold.create()), ms);
    else if (r < 0.88) await change(app, id, (tr) => tr.split(spots.includes(from) ? from : spots[0]), ms);
    else await addNote(app, id, `n${++made_}`, ms);
  }
  /** A change of the project that is a step. */
  function step(app: App, { pick, next }: Roll) {
    pass(pick([5, 100, 1500]));
    const some = pick(app.project.entries);
    const r = next();
    if (r < 0.3) app.rename(`T${++made_}`);
    else if (r < 0.45) app.step("Rename section", (p) => ({ ...p, entries: p.entries.map((e) => (e.id === some.id ? { ...e, title: `S${++made_}` } : e)) }));
    else if (r < 0.6) app.step("Reorder", (p) => ({ ...p, order: [...p.order].reverse() }));
    else if (r < 0.75) app.step("Bold off", content((json) => json.replaceAll('{"type":"bold"}', "").replaceAll('"marks":[],', "")), { keepEditors: true });
    else if (r < 0.83) app.step("Replace", content((json) => json.replace(/(?<="text":"[^"]*)a/g, "bb")), { keepEditors: true });
    else if (r < 0.9) app.step("Add line", (p) => ({ ...p, entries: p.entries.map((e) => (e.id === some.id ? { ...e, content: { ...e.content, content: [LINE, ...e.content.content!] } } : e)) }), { keepEditors: true });
    else {
      const made = section(`S${++made_}`);
      app.step("Add section", (p) => ({ ...p, entries: [...p.entries, made], order: [made.id, ...p.order] }));
    }
  }

  /** `added`: the sections end in no paragraph, and the editor's empty last line is no difference. */
  async function everyState(scroll: boolean, sections: (run: number) => Entry[], added = false) {
    const [seen, pageIsSaved] = added ? [withoutAddedLines, expectPageIsSavedButForTheLine] : [made, expectPageIsSaved];
    for (let run = 1; run <= RUNS; run++) {
      const roll = dice(run);
      const app = open(book(...sections(run)), { scroll });
      for (const { id } of app.project.entries) app.show(id);
      const states = [seen(app.project)];
      let at = 0;
      // In Scroll through sections a step in a section nobody has touched yet draws the editors again: older typing is gone.
      if (added && scroll) for (const { id } of app.project.entries) {
        await type(app, id, "-");
        at = states.push(seen(app.project)) - 1;
      }
      const is = (what: string) => {
        expect(seen(app.project), `run ${run}: ${what} at ${at}`).toEqual(states[at]);
        pageIsSaved(app);
      };
      for (let i = 0; i < 60; i++) {
        const { done } = timelineOf(app.project.id);
        const [count, top] = [done.length, done.at(-1)?.id];
        const r = roll.next();
        if (r < 0.65) {
          if (r < 0.45) await edit(app, roll.pick([...app.shown.keys()]), roll);
          else step(app, roll);
          const now = timelineOf(app.project.id).done;
          const listed = now.length !== count || now.at(-1)?.id !== top; // else it joined the typing before it, or was nothing
          if (listed) at += 1;
          if (listed || JSON.stringify(seen(app.project)) !== JSON.stringify(states[at])) states.splice(at, states.length, seen(app.project));
          is("a change");
        } else if (r < 0.88) {
          if (app.undo()) at -= 1;
          is("undo");
        } else {
          if (app.redo()) at += 1;
          is("redo");
        }
      }
      while (app.undo()) { at -= 1; is("undo to the start"); }
      expect(at).toBe(0);
      while (app.redo()) { at += 1; is("redo to the end"); }
      expect(at).toBe(states.length - 1);
      expect(app.notices).toEqual([]);
      if (scroll) expect(app.remounts).toBe(0);
      app.close();
    }
  }
  it.each([false, true])("every undo gives the state before, and every redo the one after (Scroll through sections: %s)", (scroll) =>
    everyState(scroll, () => [section("A", doc([words("a cat sat")], [words("and a bat")])), section("B")]), 60_000);
  it.each([false, true])("... also in sections that end in no paragraph, but for the empty last line (Scroll through sections: %s)", (scroll) =>
    everyState(scroll, (run) => [run, run + 1].map((n, i) => endingIn(Object.keys(ENDS)[n % Object.keys(ENDS).length], "AB"[i])), true), 60_000);

  it.each([false, true])("with sections leaving and coming back, a press takes only what its own item put in, and the page is what is saved (Scroll through sections: %s)", async (scroll) => {
    const warned = vi.spyOn(console, "warn").mockImplementation(none);
    for (let run = 1; run <= RUNS; run++) {
      const roll = dice(run + 500);
      const app = open(book(section("A", doc([words("a cat sat")], [words("and a bat")])), section("B"), section("C")), { scroll });
      app.show(app.project.order[0]);
      // The words each item put in or took out when it was made: a press may change no others.
      const own = new Map<number, Set<string>>();
      let before = wordsIn(app.project);
      const differ = () => {
        const now = wordsIn(app.project);
        const words = [...before].filter((w) => !now.has(w)).concat([...now].filter((w) => !before.has(w)));
        before = now;
        return words;
      };
      for (let i = 0; i < 80; i++) {
        const r = roll.next();
        const shown = [...app.shown.keys()];
        const list = timelineOf(app.project.id);
        if (r < 0.4 && shown.length) await edit(app, roll.pick(shown), roll);
        else if (r < 0.5 && app.project.entries.length) step(app, roll);
        else if (r < 0.55 && app.project.entries.length > 1) {
          const { id } = roll.pick(app.project.entries);
          app.step("Delete section", (p) => ({ ...p, entries: p.entries.filter((e) => e.id !== id), order: p.order.filter((x) => x !== id) }));
        } else if (r < 0.7) {
          const { id } = roll.pick(app.project.entries);
          if (app.shown.has(id)) app.hide(id);
          else app.show(id);
        } else {
          const dir = r < 0.88 ? "undo" : "redo";
          const from = [...(dir === "undo" ? list.done : list.undone)];
          app[dir]();
          const left = new Set((dir === "undo" ? list.done : list.undone).map((item) => item.id));
          const moved = from.filter((item) => !left.has(item.id));
          const allowed = new Set(moved.flatMap((item) => [...(own.get(item.id) ?? [])]));
          expect(differ().filter((word) => !allowed.has(word)), `run ${run}, ${i}: ${dir}`).toEqual([]);
        }
        const top = list.done.at(-1);
        if (top) own.set(top.id, new Set([...(own.get(top.id) ?? []), ...differ()]));
        expectPageIsSaved(app);
        const notes = new Set(app.project.research!.footnotes.map((n) => n.id));
        for (const [, id] of JSON.stringify(app.project.entries).matchAll(/"footnoteReference","attrs":\{"id":"(\w+)"/g)) expect(notes, `run ${run}, ${i}: a mark without its note`).toContain(id);
      }
      app.close();
    }
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
  }, 60_000);
});
