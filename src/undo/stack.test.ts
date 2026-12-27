import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdEdits, setGateDomForTesting } from "../app/saveGate";
import type { AppContext } from "../actions/context";
import { getAction } from "../actions/registry";
import { useProjectMutation } from "../app/useProjectMutation";
import { current as onScreen } from "../components/noticeQueue";
import { createCommentAnchor } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { entry, newProject, textOf, validateProject, type Annotation, type Entry, type Project } from "../model";
import { addComment, deleteComment, reattachComment, setResolved } from "../organization/commentOps";
import { mergeEntries, splitEntry } from "../organization/splitMerge";
import type { ChangeOptions } from "./stack";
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
    type: (id: string, text: string) => app.write(id, text, schema.nodeFromJSON(at(app.project, id).content).content.size - 1),
    /** `text` in the place of from..to, as the editor of the section sends it; its editor is then gone (no mark). */
    write(id: string, text: string, from: number, to = from, history?: "undo" | "redo") {
      const state = EditorState.create({ doc: schema.nodeFromJSON(at(app.project, id).content) });
      const tr = state.tr.insertText(text, from, to);
      if (history) tr.setMeta("history$", { redo: history === "redo" });
      const content = tr.doc.toJSON() as Entry["content"];
      app.api.mutate((p) => edited(p, id, { content, text: textOf(content) }), { entryId: id, transaction: tr }, { undo: false });
    },
    undo: () => app.api.performUndo(),
    redo: () => app.api.performRedo(),
  };
  const ref = <T,>(value: T) => ({ current: value });
  function Probe() {
    app.api = useProjectMutation({
      current, queue: { enqueue: () => {} } as never, setProject: () => {}, setActive: () => {}, setSplit: () => {},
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
    app.step("Replace", removeWords(one.id));
    app.undo();
    app.redo();
    expect(app.remounts).toBe(3);
    later();
    app.rename("A");
    app.undo();
    expect(app.remounts).toBe(3);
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

// A comment a step puts back stands where it last stood, moved by what was written since, or it is lost.
describe("the place of a comment a step puts back, when the typing since is no longer in the list", () => {
  const [A, Z] = ["a".repeat(60), "z".repeat(60)];
  const PASSAGE = A + "beta" + Z;
  /** A project whose one section holds `text`, with a comment put on `quote` as a step (`nth`: on which of them). */
  function commented(text: string, quote = "beta", nth = 0) {
    const one = section("One", text);
    const app = open(book(one, section("Two", "elsewhere")));
    app.step("Add comment", (p) => addComment(p, { id: "c", entryId: one.id, quote, text: "Check", anchor: anchorOn(p, one.id, quote, nth) }), { discrete: true });
    return { app, id: one.id };
  }
  function anchorOn(p: Project, id: string, quote: string, nth = 0) {
    let from = -1;
    for (let i = 0; i <= nth; i++) from = at(p, id).text.indexOf(quote, from + 1);
    return createCommentAnchor(schema.nodeFromJSON(at(p, id).content), from + 1, from + 1 + quote.length, at(p, id).contentRevision ?? 0)!;
  }
  /** "beta at 10", "lost at 7", "detached" (its spot is not known), or "none"; "stale" when its stamp is not its section's. */
  function stands(p: Project): string {
    validateProject(structuredClone(p));
    const c = p.annotations!.find((a) => a.id === "c");
    if (!c) return "none";
    const [e, a] = [at(p, c.entryId), c.anchor!];
    if (a.status !== "attached" && !a.lost) return a.status;
    if (a.entryRevision !== (e.contentRevision ?? 0)) return "stale";
    if (a.lost) return `lost at ${a.from}`;
    const words = schema.nodeFromJSON(e.content).textBetween(a.from, a.to, "\n");
    return words === c.quote ? `${words} at ${a.from}` : `${c.quote} on ${words}`;
  }
  /** Undo takes the comment out, Redo puts it back exactly as it was. */
  function thereAndBack(app: ReturnType<typeof open>, where: string) {
    const before = app.project;
    expect(stands(before)).toBe(where);
    app.undo();
    expect(stands(app.project)).toBe("none");
    expect(app.project.entries).toEqual(before.entries);
    app.redo();
    expect(stands(app.project)).toBe(where);
    expect(app.project.annotations).toEqual(before.annotations);
  }

  it("typing before it", () => {
    const { app, id } = commented("alpha beta");
    app.write(id, "My ", 1);
    thereAndBack(app, "beta at 10");
    thereAndBack(app, "beta at 10");
  });
  it("an equal passage put in before it: not the copy", () => {
    const { app, id } = commented(PASSAGE);
    app.write(id, PASSAGE, 1);
    thereAndBack(app, "beta at 185");
  });
  it.each(["constructor", "__proto__"])("a comment whose id is %s, as an imported project may have it", (id) => {
    const app = open(book(section("One", "alpha beta")));
    app.step("Add comment", (p) => addComment(p, { id, entryId: p.order[0], quote: "beta", text: "Check", anchor: anchorOn(p, p.order[0], "beta") }), { discrete: true });
    app.write(app.project.order[0], "My ", 1);
    app.step("Resolve comment", (p) => setResolved(p, id, true), { discrete: true });
    const { annotations } = app.project;
    app.undo();
    app.undo();
    expect(app.project.annotations).toEqual([]);
    app.redo();
    app.redo();
    expect(app.project.annotations).toEqual(annotations);
  });
  it("typing inside its words", () => {
    const { app, id } = commented("alpha beta gamma");
    app.write(id, "-", 9);
    thereAndBack(app, "be-ta at 7");
  });
  it("some of its letters deleted, and it is whole again when they are typed again", () => {
    const { app, id } = commented("alpha beta gamma");
    app.write(id, "", 7, 9);
    thereAndBack(app, "ta at 7");
    app.write(id, "be", 7);
    expect(stands(app.project)).toBe("beta at 7");
  });
  it("its words deleted: lost where they stood, not on the equal ones after them, and back when typed again", () => {
    const { app, id } = commented("beta beta");
    app.write(id, "", 1, 6);
    thereAndBack(app, "lost at 1");
    app.write(id, "beta ", 1);
    expect(stands(app.project)).toBe("beta at 1");
  });
  it("its words gone, and an equal line written at the end so that the text is what it was: still lost", () => {
    const { app, id } = commented("beta beta");
    app.write(id, "", 1, 6);
    app.write(id, " beta", 5);
    expect(at(app.project, id).text).toBe("beta beta");
    thereAndBack(app, "lost at 1");
  });
  // The typing was passed over, off the screen, when the comment was undone, and is itself undone before the Redo.
  it.each([
    ["its words deleted", ["", 7, 12], ["beta ", 7], "lost at 10"],
    ["a letter put in them", ["-", 9, 9], ["", 9, 10], "lost at 10"], // no longer known, but never on other words
    ["an equal word put in before it", ["beta ", 7, 7], ["", 7, 12], "beta at 15"],
  ] as const)("typing that is taken back while the comment is out: %s", (_, there, back, again) => {
    const { app, id } = commented("alpha beta gamma");
    app.write(id, "My ", 1);
    const moved = (at: number) => at + 3;
    app.write(id, there[0], moved(there[1]), moved(there[2]));
    app.undo();
    app.write(id, back[0], moved(back[1]), moved(back[2] ?? back[1]), "undo");
    app.redo();
    expect(stands(app.project)).toBe("beta at 10");
    app.undo();
    app.write(id, there[0], moved(there[1]), moved(there[2]), "redo");
    app.redo();
    expect(stands(app.project)).toBe(again);
  });
  it("its section split before it and in its own half", () => {
    const { app, id } = commented("alpha beta gamma");
    app.write(id, "My ", 1);
    app.step("Split section", (p) => splitEntry(p, id, 14, "New section"), { discrete: true });
    expect(stands(app.project)).toBe("beta at 10");
    app.undo();
    thereAndBack(app, "beta at 10");
    app.redo();
    expect(stands(app.project)).toBe("beta at 10");
    expect(app.project.entries).toHaveLength(3);
  });
  it("cut and pasted elsewhere before Undo it stays lost; a cut between Undo and Redo ends Redo", () => {
    const { app, id } = commented("alpha beta gamma");
    app.write(id, "", 7, 12);
    app.write(id, " beta", 12);
    expect(at(app.project, id).text).toBe("alpha gamma beta");
    thereAndBack(app, "lost at 7");
    app.undo();
    app.write(id, "", 1, 7);
    app.write(id, "alpha ", 1);
    expect(app.redo()).toBe(false);
    expect(stands(app.project)).toBe("none");
  });
  it("Delete comment, undone and redone, then undone again, after typing inside its words", () => {
    const { app, id } = commented("alpha beta gamma");
    app.step("Delete comment", (p) => deleteComment(p, "c"), { discrete: true });
    app.write(id, "My ", 1);
    app.undo();
    expect(stands(app.project)).toBe("beta at 10");
    app.redo();
    expect(stands(app.project)).toBe("none");
    app.undo();
    expect(stands(app.project)).toBe("beta at 10");
  });
  it.each([["further on", PASSAGE, 61], ["at the start", "alpha beta" + Z, 7]])("Delete comment is undone after an equal passage was put in (%s): it cannot be told which was its own, so neither gets it", (_, text, from) => {
    const { app, id } = commented(text);
    app.step("Delete comment", (p) => deleteComment(p, "c"), { discrete: true });
    app.write(id, text, 1);
    app.undo();
    expect(stands(app.project)).toBe("detached");
    app.write(id, "", from, from + 4); // the copy's word deleted and typed again: still not its own
    app.write(id, "beta", from);
    expect(stands(app.project)).toBe("detached");
  });
  it.each([
    ["before both", "My ", 1, "gamma at 15", "beta at 4"],
    ["inside the new ones", "-", 14, "ga-mma at 12", "beta at 1"],
  ])("Attach to selection goes back to the words it was on, and Redo to those it was put on: typing %s", (_, text, from, put, was) => {
    const { app, id } = commented("beta alpha gamma");
    app.step("Attach comment", (p) => reattachComment(p, "c", id, "gamma", anchorOn(p, id, "gamma")), { discrete: true });
    app.write(id, text, from);
    for (let i = 0; i < 2; i++) {
      expect(stands(app.project)).toBe(put);
      app.undo();
      expect(stands(app.project)).toBe(was);
      app.redo();
    }
  });
  it("Attach from one of two equal words to the other, after an equal passage was put in before both", () => {
    const { app, id } = commented(PASSAGE + PASSAGE);
    app.step("Attach comment", (p) => reattachComment(p, "c", id, "beta", anchorOn(p, id, "beta", 1)), { discrete: true });
    app.write(id, "My " + A, 1);
    expect(stands(app.project)).toBe("beta at 248");
    app.undo();
    expect(stands(app.project)).toBe("beta at 124");
    app.redo();
    expect(stands(app.project)).toBe("beta at 248");
  });
  it("Attach to words of another section is not undone into a section the comment has left since", () => {
    const { app, id } = commented("beta and gamma");
    app.step("Attach comment", (p) => reattachComment(p, "c", id, "gamma", anchorOn(p, id, "gamma")), { discrete: true });
    app.step("Split section", (p) => splitEntry(p, id, 10, "New section"), { discrete: true });
    const second = app.project.annotations![0].entryId;
    expect(second).not.toBe(id);
    app.write(second, "beta ", 1);
    app.undo(); // the split: typed in since
    app.undo(); // the attaching: its old words are in the other section
    expect(stands(app.project)).toBe("gamma at 6");
  });
  // Delete comment can be undone while its section is merged away (the merge being passed over), and then redone.
  it("a comment redone out while its section was gone: Undo still works once the section is back", () => {
    const app = open(book(section("One", "alpha"), section("Two", "beta gamma")));
    const [first, id] = app.project.order;
    app.step("Add comment", (p) => addComment(p, { id: "c", entryId: id, quote: "gamma", text: "Check", anchor: anchorOn(p, id, "gamma") }), { discrete: true });
    const kept = app.project;
    app.step("Delete comment", (p) => deleteComment(p, "c"), { discrete: true });
    app.step("Merge sections", (p) => mergeEntries(p, first, id), { discrete: true });
    app.write(first, "My ", 1);
    app.undo(); // the merge: refused
    app.undo(); // the delete
    app.redo();
    app.step("Restore version", (p) => ({ ...p, entries: kept.entries, order: kept.order }), { discrete: true });
    app.write(id, "So ", 1);
    app.undo(); // the restore: refused
    app.undo();
    expect(stands(app.project)).toBe("gamma at 9");
  });
});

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

describe("two commands in quick succession are two steps", () => {
  /** The commands' own `run`, on the app's own `mutate`; no time passes in between. */
  const command = async (app: ReturnType<typeof open>, action: string, id: string, caret = 0) =>
    getAction(action)!.run({
      get project() { return app.project; }, activeEntryId: id, editor: { state: { selection: { from: caret } } },
      mutate: (change: (p: Project) => Project, opts?: ChangeOptions) => app.api.mutate(change, undefined, opts),
      snapshot: async () => {}, select: () => {}, notify: (text: string) => { throw new Error(text); },
    } as unknown as AppContext, { kind: "section", id } as never);

  it("Split section, Merge sections and Duplicate section", async () => {
    const one = section("One", "alpha beta gamma");
    const app = open(book(one));
    const texts = () => app.project.order.map((id) => at(app.project, id).text);
    await command(app, "section.split", one.id, 12);
    await command(app, "section.split", one.id, 7);
    expect(texts()).toEqual(["alpha ", "beta ", "gamma"]);
    app.undo();
    expect(texts()).toEqual(["alpha beta ", "gamma"]);
    app.redo();
    await command(app, "section.mergeNext", one.id);
    await command(app, "section.mergeNext", one.id);
    expect(texts()).toHaveLength(1);
    app.undo();
    expect(texts()).toHaveLength(2);
    app.undo();
    expect(texts()).toHaveLength(3);
    await command(app, "section.duplicate", one.id);
    await command(app, "section.duplicate", one.id);
    expect(texts()).toHaveLength(5);
    app.undo();
    expect(texts()).toHaveLength(4);
  });
});
