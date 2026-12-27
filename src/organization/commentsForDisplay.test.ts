import { getSchema } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorState } from "@tiptap/pm/state";
import { takeSafetySnapshot } from "../app/useProjectActions";
import { createCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { entry, newProject, type Annotation, type Entry, type Project } from "../model";
import { storage } from "../storage";
import { commentsForDisplay, forRestore, tasksToComments } from "./healComments";

// C16: tasks are gone. An old one reads as an ordinary comment on the copy shown; what is stored stays as it was.

const schema = getSchema(documentExtensions());
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const docJson = (...lines: string[]) => ({ type: "doc", content: lines.map(para) });
const SECTION = "00000000-0000-4000-8000-000000000001"; // the store takes no other shape
const section = (lines: string[], contentRevision = 0): Entry =>
  ({ ...entry("section", "One"), id: SECTION, content: docJson(...lines), text: lines.join("\n"), contentRevision, updatedAt: "2026-01-01T00:00:00.000Z" });
const note = (id: string, fields: Partial<Annotation> = {}): Annotation =>
  ({ id, entryId: SECTION, quote: "", text: `Note ${id}`, resolved: false, createdAt: "2026-12-01T00:00:00.000Z", kind: "comment", ...fields });
const book = (lines: string[], annotations?: Annotation[], contentRevision = 0): Project => {
  const only = section(lines, contentRevision);
  return { ...newProject("Book"), entries: [only], order: [only.id], revision: 3, ...(annotations && { annotations }) };
};
/** An anchor on the first `words` of `lines`, as the editor would make it. */
function on(lines: string[], words: string, revision = 0) {
  const doc = schema.nodeFromJSON(docJson(...lines));
  let from = -1;
  doc.descendants((node, pos) => { if (from < 0 && node.isText && node.text!.includes(words)) from = pos + node.text!.indexOf(words); });
  return createCommentAnchor(doc, from, from + words.length, revision)!;
}
const LINES = ["Say Echo now, friend."];

describe("C16: tasksToComments", () => {
  it("makes a task a comment and changes nothing else", () => {
    const task = note("t", { kind: "task", quote: "Echo", resolved: true, anchor: on(LINES, "Echo") });
    const empty = note("e", { kind: "task" });
    const plain = note("c");
    const before = book(LINES, [task, empty, plain]);
    const after = tasksToComments(before);
    expect(after).toEqual({ ...before, annotations: [{ ...task, kind: "comment" }, { ...empty, kind: "comment" }, plain] });
    expect(after.annotations![2]).toBe(plain);
    expect(after.entries).toBe(before.entries);
    expect(before.annotations![0].kind).toBe("task");
    expect(tasksToComments(after)).toBe(after);
  });
  it("gives the same object back when there is no task", () => {
    for (const p of [book(LINES), book(LINES, []), book(LINES, [note("c")])]) expect(tasksToComments(p)).toBe(p);
  });
});

describe("C16: commentsForDisplay", () => {
  it("gives the same object back when there is no task and no stale stamp", () => {
    const p = book(LINES, [note("c", { quote: "Echo", anchor: on(LINES, "Echo") }), note("s")]);
    expect(commentsForDisplay(p)).toBe(p);
    expect(commentsForDisplay(book(LINES)).annotations).toBeUndefined();
  });
  it("converts a task and heals a stale stamp at once, moving no revision", () => {
    const p = book(LINES, [note("t", { kind: "task", quote: "Echo", anchor: on(LINES, "Echo", 4) })]);
    const after = commentsForDisplay(p);
    expect(after.annotations![0]).toEqual({ ...p.annotations![0], kind: "comment", anchor: on(LINES, "Echo", 0) });
    expect(after.revision).toBe(3);
    expect(after.entries).toBe(p.entries);
    expect(commentsForDisplay(after)).toBe(after);
  });
});

describe("C16: an old comment with a quote and no place", () => {
  it("is placed by its words, with its section's stamp", () => {
    const p = book(LINES, [note("c", { quote: "Echo" })], 4);
    const after = commentsForDisplay(p);
    expect(after.annotations![0]).toEqual({ ...p.annotations![0], anchor: on(LINES, "Echo", 4) });
    expect(after.entries).toBe(p.entries);
    expect(p.annotations![0].anchor).toBeUndefined();
    expect(commentsForDisplay(after)).toBe(after);
  });
  it("is marked, not called deleted, when its words stand twice", () => {
    const [twice] = commentsForDisplay(book(["Echo, Echo."], [note("c", { quote: "Echo" })])).annotations!;
    expect(twice.anchor?.status).toBe("ambiguous");
  });
  it("stays as stored when its words or its section are not there, as does one with no quote", () => {
    const p = book(LINES, [note("g", { quote: "heron" }), note("o", { quote: "Echo", entryId: "gone" }), note("l")]);
    expect(commentsForDisplay(p)).toBe(p);
  });
  const status = (content: unknown[], quote: string) => {
    const p = book(LINES, [note("c", { quote })]);
    p.entries[0].content = { type: "doc", content } as Entry["content"];
    const { anchor } = commentsForDisplay(p).annotations![0];
    return anchor && [anchor.status, anchor.from, anchor.to];
  };
  it("opens with a paragraph of 200,000 letters after another", () => {
    expect(status([para("Echo"), para("y".repeat(200_000))], "Echo")).toEqual(["attached", 1, 5]);
  });
  it("counts a passage beside a note's mark, so that an equal one does not get its comment", () => {
    const mark = { type: "footnoteReference", attrs: { id: "f" } };
    const first = [{ ...para(""), content: [mark, { type: "text", text: "Alpha" }] }, para("Beta")];
    expect(status(first, "Alpha\nBeta")).toEqual(["attached", 2, 13]);
    expect(status([...first, para("Alpha"), para("Beta")], "Alpha\nBeta")).toEqual(["ambiguous", 0, 0]);
    // The mark in the words themselves: whether the old quote had it cannot be told.
    expect(status([{ ...para(""), content: [{ type: "text", text: "Al" }, mark, { type: "text", text: "pha" }] }], "Alpha")).toBeUndefined();
  });
  it("finds a quote over an empty paragraph", () => {
    expect(status([para("Alpha"), { type: "paragraph" }, para("Beta")], "Alpha\n\nBeta")).toEqual(["attached", 1, 14]);
  });
});

// K7.2: two equal passages, one deleted: the comment stays lost, also when the project is opened again.
describe("C16: a lost comment and its twin", () => {
  it("is not given to the equal line that took its place", () => {
    const lines = ["List", ...Array(8).fill("Buy milk and bread."), "End"];
    const p = book(lines, [note("c", { quote: "Buy milk", anchor: on(lines, "Buy milk") })]);
    const doc = schema.nodeFromJSON(p.entries[0].content);
    const { from } = p.annotations![0].anchor!;
    const transaction = EditorState.create({ doc }).tr.delete(from, from + "Buy milk and bread.".length + 2);
    const after = withCommentRevisions(p, { ...p, entries: [{ ...p.entries[0], content: transaction.doc.toJSON() }] }, { entryId: SECTION, transaction });
    expect(after.annotations![0].anchor).toMatchObject({ status: "detached", lost: true, from });
    expect(commentsForDisplay(after)).toBe(after);
  });
});

describe("C16: the store keeps what it holds", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("load and open of a project with a task still answer the task", async () => {
    const p = book(LINES, [note("t", { kind: "task" })]);
    const kept = new Map([[`folio.preview.project.${p.id}`, JSON.stringify(p)]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
    expect((await storage.load(p.id)).annotations![0].kind).toBe("task");
    expect((await storage.open(p.id)).project.annotations![0].kind).toBe("task");
  });
});

describe("C16: a version about to be restored", () => {
  // The live section has moved on: its words differ and its stamp is higher than the version's.
  const live = book(["Say Echo now, friend.", "A line written since."], [], 5);
  const restored = (annotations: Annotation[], lines = LINES, over = live, revision = 2) => {
    const version = commentsForDisplay(book(lines, annotations, revision));
    return withCommentRevisions(over, { ...forRestore(version, over), id: over.id }).annotations!;
  };
  it("anchors an old task's quote in the version's own words, so the restore keeps it", () => {
    const [task] = restored([note("t", { kind: "task", quote: "Echo" })]);
    expect(task.kind).toBe("comment");
    expect(task.anchor).toMatchObject({ status: "attached", from: on(LINES, "Echo").from, entryRevision: 6 });
  });
  it("leaves one whose words the version does not hold detached, and one with no quote on its section", () => {
    const [gone, loose] = restored([note("g", { kind: "task", quote: "heron" }), note("l", { kind: "task" })]);
    expect(gone.anchor?.status).toBe("detached");
    expect(loose).toEqual(note("l"));
  });
  it("keeps the place its words have in the version, also when the live section has the same stamp", () => {
    const line = (first: string, last: string) => [first + "y".repeat(60) + "Echo" + "z".repeat(60) + last];
    const [c] = restored([note("c", { quote: "Echo" })], line("A", "B"), book(line("C", "D")), 0);
    expect(c.anchor).toMatchObject({ status: "attached", from: 62, to: 66, entryRevision: 1 });
  });
  it("still says that more than one passage matches", () => {
    const [c] = restored([note("c", { quote: "Echo" })], ["Echo, Echo."]);
    expect(c.anchor?.status).toBe("ambiguous");
  });
  // AR2 (K7.1): the version knows where the deleted words stood in its own text.
  const lostAt = (from: number, revision: number) => note("c", { quote: "beta", anchor: { ...on(["alpha beta"], "beta", revision), from, to: from, status: "detached", lost: true } });
  /** `text` typed at `from` in the project's section, as its editor sends it. */
  const typed = (p: Project, text: string, from: number) => {
    const tr = EditorState.create({ doc: schema.nodeFromJSON(p.entries[0].content) }).tr.insertText(text, from);
    return withCommentRevisions(p, { ...p, entries: [{ ...p.entries[0], content: tr.doc.toJSON() }] }, { entryId: SECTION, transaction: tr });
  };
  it.each([["typed in since", ["More alpha "], 6], ["as it is now", ["alpha "], 5]] as const)("keeps where deleted words stood, in a section %s: put back there, the comment is on them", (_, lines, stamp) => {
    const over = book([...lines], [], 5);
    const annotations = restored([lostAt(7, 2)], ["alpha "], over);
    expect(annotations[0].anchor).toMatchObject({ lost: true, from: 7, to: 7, entryRevision: stamp });
    const now = { ...book(["alpha "], annotations, stamp), id: over.id };
    expect(typed(now, "beta", 7).annotations![0]).toMatchObject({ quote: "beta", anchor: { status: "attached", from: 7, to: 11 } });
    expect(typed(now, "beta", 1).annotations![0].anchor!.lost).toBe(true);
  });
  it("does not trust a spot that is of another revision of the version's section, or not in it", () => {
    for (const stale of [lostAt(7, 1), lostAt(70, 2)]) {
      const [c] = restored([stale], ["alpha "]);
      expect(c.anchor?.status).toBe("detached");
      expect(c.anchor?.lost).toBeUndefined();
    }
  });
  it("whose section is as it is now: the comment gets that section's stamp", () => {
    const [c] = restored([note("c", { quote: "Echo" })], ["Say Echo now, friend.", "A line written since."]);
    expect(c.anchor).toMatchObject({ status: "attached", entryRevision: 5 });
  });
});

// K7.6: the safety copy is what is stored, the project on screen is what is shown. Both are compared converted.
describe("C16: the safety snapshot of a project not yet saved as shown", () => {
  const copyOf = (stored: Project, shown: Project) => takeSafetySnapshot({
    flush: async () => {},
    live: () => shown,
    snapshot: async () => "key",
    version: async () => structuredClone(stored),
  }, "Before");
  it("matches when the store still holds the task and the stale stamp", async () => {
    const stored = book(LINES, [note("t", { kind: "task", quote: "Echo", anchor: on(LINES, "Echo", 4) })]);
    const shown = commentsForDisplay(stored);
    await expect(copyOf(stored, shown)).resolves.toBe(shown);
  });
  it("matches when the Mac store wrote the origin an imported section lacks as null", async () => {
    const shown = book(LINES);
    delete (shown.entries[0] as Partial<Entry>).origin;
    await expect(copyOf({ ...shown, entries: [{ ...shown.entries[0], origin: null }] }, shown)).resolves.toBe(shown);
  });
  it("does not take a lost comment for one on its words", async () => {
    const anchor = on(LINES, "Echo");
    const at = (a: typeof anchor) => book(LINES, [note("c", { quote: "Echo", anchor: a })]);
    const lost = at({ ...anchor, to: anchor.from, status: "detached", lost: true });
    await expect(copyOf(lost, { ...lost, annotations: at(anchor).annotations })).rejects.toThrow("did not match");
  });
  it("still refuses a copy with other writing", async () => {
    const stored = book(LINES, [note("t", { kind: "task" })]);
    await expect(copyOf({ ...stored, title: "Other" }, commentsForDisplay(stored))).rejects.toThrow("did not match");
  });
});
