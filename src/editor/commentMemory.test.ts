import { beforeEach, describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { StepMap } from "@tiptap/pm/transform";
import type { Annotation, Project } from "../model";
import { splitEntry } from "../organization/splitMerge";
import { documentExtensions } from "./extensions";
import { createCommentAnchor, mapCommentAnchors, withCommentRevisions } from "./commentAnchors";
import { carryMemory, forget, forgetEntry, forgetProject, moveMemory, recall, remember } from "./commentMemory";

const schema = getSchema(documentExtensions());
const STAMP = "2026-12-22T12:00:00.000Z";
const docOf = (words: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });

/** "Say Echo now." in section s of project `id`, the comment c on Echo at 5 to 9. */
function start(id: string) {
  const content = docOf("Say Echo now.");
  const doc = schema.nodeFromJSON(content);
  const annotation: Annotation = { id: "c", entryId: "s", quote: "Echo", text: "Check", resolved: false, createdAt: STAMP, kind: "comment", anchor: createCommentAnchor(doc, 5, 9, 4)! };
  const project = {
    id, title: "C1", createdAt: STAMP, updatedAt: STAMP, revision: 1, order: ["s"],
    entries: [{ id: "s", kind: "section", title: "One", content, contentRevision: 4, text: "", updatedAt: STAMP, origin: null }],
    annotations: [annotation],
  } as Project;
  return { state: EditorState.create({ doc }), project };
}
type Now = ReturnType<typeof start>;
function change(now: Now, edit: (tr: Transaction) => Transaction): Now {
  const transaction = edit(now.state.tr);
  const next = { ...now.project, entries: now.project.entries.map((e) => e.id === "s" ? { ...e, content: transaction.doc.toJSON() } : e) } as Project;
  return { state: now.state.apply(transaction), project: withCommentRevisions(now.project, next, { entryId: "s", transaction }) };
}
const backspace = (at: number) => (tr: Transaction) => tr.delete(at - 1, at);
const annotation = (id: string, entryId = "s"): Annotation => ({ ...start("p").project.annotations![0], id, entryId });
const spot = (project = "p", section = "s", id = "c") => recall(project, section, id)?.at;

beforeEach(() => ["p", "p1", "p10", "q"].forEach(forgetProject));

describe("C1: the memory of a whole comment", () => {
  it("the first Backspace remembers the whole anchor, three more keep that same one", () => {
    let now = start("p");
    const whole = now.project.annotations![0].anchor;
    now = change(now, backspace(9));
    const first = { id: "c", projectId: "p", entryId: "s", anchor: whole, quote: "Echo", at: 5, size: 15 };
    expect(first.anchor).toMatchObject({ prefix: "Say ", suffix: " now." });
    expect(recall("p", "s", "c")).toEqual(first);
    for (const at of [8, 7, 6]) {
      now = change(now, backspace(at));
      expect(recall("p", "s", "c")).toMatchObject(first);
    }
    expect(now.project.annotations![0]).toMatchObject({ quote: "E", anchor: { lost: true, from: 5 } });
  });

  it("a delete of all of it, a cut at its front and words typed inside it are remembered too; a change beside it is not", () => {
    change(start("p"), (tr) => tr.insertText("Oh, ", 1).insertText("XY", 13));
    expect(recall("p", "s", "c")).toBeUndefined();
    change(start("p"), (tr) => tr.insertText("XY", 7));
    expect(recall("p", "s", "c")).toMatchObject({ quote: "Echo", at: 5 });
    forgetProject("p");
    change(start("p"), (tr) => tr.delete(3, 7));
    expect(recall("p", "s", "c")).toMatchObject({ quote: "Echo", at: 3 });
    forgetProject("p");
    change(start("p"), (tr) => tr.insertText("Wolf", 5, 9).insertText("Oh, ", 1));
    expect(recall("p", "s", "c")).toMatchObject({ quote: "Echo", at: 9 });
  });

  it("its spot follows later changes, also after the comment is lost and after other words are typed there", () => {
    let now = change(start("p"), backspace(9));
    now = change(now, (tr) => tr.insertText("Oh, ", 1));
    expect(spot()).toBe(9);
    now = change(now, (tr) => tr.delete(1, 3));
    expect(spot()).toBe(7);
    now = change(now, (tr) => tr.delete(7, 10));
    now = change(now, (tr) => tr.insertText("Wolf", 7));
    now = change(now, (tr) => tr.insertText("A", 1));
    expect(recall("p", "s", "c")).toMatchObject({ quote: "Echo", at: 8 });
  });

  it("a second remember for the same comment does nothing", () => {
    remember("p", annotation("c"), 5);
    remember("p", { ...annotation("c"), quote: "Ech" }, 7);
    expect(recall("p", "s", "c")).toMatchObject({ quote: "Echo", at: 5 });
  });

  it("is dropped when the comment covers exactly its words again", () => {
    let now = change(start("p"), (tr) => tr.delete(6, 8));
    expect(recall("p", "s", "c")).toBeDefined();
    now = change(now, (tr) => tr.insertText("ch", 6));
    expect(now.project.annotations![0].quote).toBe("Echo");
    expect(recall("p", "s", "c")).toBeUndefined();
  });

  it("stays when the comment is deleted (Undo brings it back); is dropped by a change that cannot be mapped, by forget, forgetEntry and forgetProject", () => {
    const short = () => { const now = change(start("p"), backspace(9)); expect(spot()).toBe(5); return now; };
    let now = short();
    withCommentRevisions(now.project, { ...now.project, annotations: [] });
    expect(spot()).toBe(5);
    withCommentRevisions(now.project, { ...now.project, entries: [{ ...now.project.entries[0], content: docOf("Other text") }] });
    expect(recall("p", "s", "c")).toBeUndefined();
    now = short();
    withCommentRevisions(now.project, splitEntry(now.project, "s", 3, "Two"));
    expect(recall("p", "s", "c")).toBeUndefined();
    short();
    forget("p", "s", "other");
    expect(spot()).toBe(5);
    forget("p", "s", "c");
    expect(recall("p", "s", "c")).toBeUndefined();
    short();
    forgetEntry("p", "s2");
    expect(spot()).toBe(5);
    forgetEntry("p", "s");
    expect(recall("p", "s", "c")).toBeUndefined();
    short();
    forgetProject("p1");
    expect(spot()).toBe(5);
    forgetProject("p");
    expect(recall("p", "s", "c")).toBeUndefined();
  });

  it("a change of the project alone (another comment ticked, a rename) leaves it", () => {
    const now = change(start("p"), backspace(9));
    withCommentRevisions(now.project, { ...now.project, title: "New", annotations: now.project.annotations!.map((a) => ({ ...a, resolved: true })) });
    expect(spot()).toBe(5);
  });

  it("a project undo puts older text back without a mapping: the next change does not carry the old spot on", () => {
    const whole = start("p");
    const cut = change(whole, (tr) => tr.delete(1, 10));
    expect(spot()).toBe(1);
    // mutate with `restore`: the project before the cut, taken as it is; then one Backspace.
    const now = change({ state: whole.state, project: { ...whole.project, revision: cut.project.revision + 2 } }, backspace(9));
    expect(now.project.annotations![0].quote).toBe("Ech");
    expect(recall("p", "s", "c")).toMatchObject({ quote: "Echo", at: 5 });
  });

  it("holds 200: one more pushes out the oldest", () => {
    for (let i = 0; i < 200; i++) remember("p", annotation(`c${i}`), 5);
    carryMemory("p", "s", new StepMap([1, 0, 2]));
    expect(spot("p", "s", "c0")).toBe(7);
    remember("p", annotation("c200"), 5);
    expect(recall("p", "s", "c0")).toBeUndefined();
    expect(spot("p", "s", "c1")).toBe(7);
    expect(spot("p", "s", "c200")).toBe(5);
  });

  it("two projects with the same comment and section ids (a duplicate) never touch each other's", () => {
    const one = change(start("p1"), backspace(9));
    const ten = change(start("p10"), (tr) => tr.insertText("Oh, ", 1));
    expect(recall("p10", "s", "c")).toBeUndefined();
    change(ten, backspace(13));
    expect([spot("p1"), spot("p10")]).toEqual([5, 9]);
    change(one, (tr) => tr.insertText("A", 1));
    expect([spot("p1"), spot("p10")]).toEqual([6, 9]);
    expect(recall("p1", "s", "c")!.projectId).toBe("p1");
    forgetProject("p1");
    expect([spot("p1"), spot("p10")]).toEqual([undefined, 9]);
  });

  it("moveMemory: the old key is empty, the new one holds the same whole comment at the new spot and is carried there", () => {
    change(start("p"), backspace(9));
    const { anchor } = recall("p", "s", "c")!;
    moveMemory("p", "c", "s", "s2", 40);
    expect(recall("p", "s", "c")).toBeUndefined();
    expect(recall("p", "s2", "c")).toEqual({ id: "c", projectId: "p", entryId: "s2", anchor, quote: "Echo", at: 40 });
    carryMemory("p", "s2", new StepMap([1, 0, 2]), 31);
    expect(spot("p", "s2")).toBe(42);
    moveMemory("p", "none", "s", "s2", 1);
    expect(recall("p", "s2", "none")).toBeUndefined();
  });

  it.each([[1, 3], [3, 5]])("text deleted right after the passage the comment went with comes back first at Undo, and is not taken for its neighbour (%i-%i)", (from, to) => {
    let now = start("p");
    const states = [now.project];
    for (const [a, b] of [[7, 9], [1, 9], [from, to]]) states.push((now = change(now, (tr) => tr.delete(a, b))).project);
    expect(now.project.annotations![0].anchor).toMatchObject({ lost: true });
    for (const [at, words] of [[from, states[2].entries[0]], [1, states[1].entries[0]], [7, states[0].entries[0]]] as const) {
      const whole = schema.nodeFromJSON(words.content), more = whole.content.size - now.state.doc.content.size;
      now = change(now, (tr) => tr.insertText(whole.textBetween(at, at + more), at).setMeta("history$", { redo: false }));
    }
    expect(now.project.annotations![0]).toMatchObject({ quote: "Echo", anchor: { status: "attached", from: 5, to: 9 } });
  });

  it("without a project id nothing is remembered", () => {
    const { state, project } = start("p");
    const [mapped] = mapCommentAnchors(project.annotations!, "s", state.tr.delete(8, 9), 5);
    expect(mapped.quote).toBe("Ech");
    expect(recall("p", "s", "c")).toBeUndefined();
  });
});
