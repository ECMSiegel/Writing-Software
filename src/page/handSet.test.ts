import { getSchema, type JSONContent } from "@tiptap/core";
import { describe, expect, it, vi } from "vitest";
import type { AppContext } from "../actions/context";
import { createCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { recall, remember } from "../editor/commentMemory";
import { documentExtensions } from "../editor/extensions";
import { entry, newProject, validateProject, type Annotation, type Entry, type Project } from "../model";
import { editorSettings } from "../research/documentSettingsDefaults";
import { applyPatch, canApply, diffProject } from "../undo/patch";
import type { ChangeOptions } from "../undo/stack";
import { handSetSentence, handSetSummary, makeThemMatch, matchDocument, type HandSetKind } from "./handSet";

const schema = getSchema(documentExtensions());
const format = (attrs: Record<string, string>) => ({ type: "textFormat", attrs });
const text = (words: string, ...marks: JSONContent["marks"] & object) => ({ type: "text", text: words, ...(marks.length ? { marks } : {}) });
const para = (content: JSONContent[], attrs?: Record<string, unknown>) => ({ type: "paragraph", content, ...(attrs ? { attrs } : {}) });
const doc = (...content: JSONContent[]) => ({ type: "doc", content }) as Entry["content"];
const big = format({ fontSize: "12pt" });
const section = (title: string, content: Entry["content"], kind: Entry["kind"] = "section"): Entry =>
  ({ ...entry(kind, title), content, contentRevision: 1 });
function book(...entries: Entry[]): Project {
  const p = newProject("Book");
  return { ...p, entries, order: entries.filter((e) => e.kind === "section").map((e) => e.id), annotations: [] };
}
const look = editorSettings({ fontSize: 11 });
const docOf = (p: Project, at = 0) => schema.nodeFromJSON(p.entries[at].content);

/** One section with every kind of its own, and every place that keeps its look on purpose. */
const marked = () =>
  section("Marked", doc(
    para([text("Plain "), text("twelve", big, { type: "bold" }), text(" and "), text("red", format({ fontSize: "12pt", color: "red" }))]),
    para([text("Spaced and pushed in.", format({ fontFamily: "Courier New, monospace" }))], { lineHeight: "1.5", firstLineIndent: "0" }),
    para([text("Action.", big)], { paragraphStyle: "action", lineHeight: "1", firstLineIndent: "0" }),
    para([text("Centred title")], { textAlign: "center", firstLineIndent: "0" }),
    { type: "heading", attrs: { level: 2, lineHeight: "1" }, content: [text("Heading", big)] },
    { type: "bulletList", content: [{ type: "listItem", content: [para([text("In a list", big)], { lineHeight: "1" })] }] },
    { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [para([text("In a cell", big)])] }] }] },
    { type: "codeBlock", content: [text("code")] },
  ));

describe("what is named", () => {
  it("counts manuscript sections whose body has a look of its own", () => {
    const p = book(marked(), section("Same", doc(para([text("Same.", format({ fontSize: "11pt" }))]))), section("Note", doc(para([text("x", big)])), "fragment"));
    expect(handSetSummary(p, look)).toEqual({ total: 1, sections: [{ entryId: p.entries[0].id, title: "Marked", kinds: ["font", "size", "spacing", "indent"] }] });
  });

  it("names nothing for what keeps its look on purpose", () => {
    const nodes = marked().content!.content!.slice(2);
    expect(handSetSummary(book(section("Skipped", doc(...nodes))), look).total).toBe(0);
  });

  it("compares sizes in points, whatever unit they are written in", () => {
    const sized = (fontSize: string) => handSetSummary(book(section("S", doc(para([text("x", format({ fontSize }))])))), editorSettings({ fontSize: 12 })).total;
    expect([sized("16px"), sized("12pt"), sized("14px"), sized("11pt"), sized("medium")]).toEqual([0, 0, 1, 1, 1]);
  });

  it("compares spacing, indent and typeface with the document's own", () => {
    const one = (attrs: Record<string, unknown>, settings: object) =>
      handSetSummary(book(section("S", doc(para([text("x")], attrs)))), editorSettings(settings)).total;
    expect([one({ lineHeight: "2" }, {}), one({ lineHeight: "2" }, { lineSpacing: 1.5 })]).toEqual([0, 1]);
    expect([one({ firstLineIndent: "0.5in" }, {}), one({ firstLineIndent: "0.5in" }, { paragraphLook: "space", firstLineIndent: false })]).toEqual([0, 1]);
    const face = (fontFamily: string) => handSetSummary(book(section("S", doc(para([text("x", format({ fontFamily }))])))), editorSettings({})).total;
    expect([face('"Times New Roman", serif'), face("Arial, sans-serif")]).toEqual([0, 1]);
  });

  it("says it in one sentence", () => {
    const summary = (total: number, ...kinds: HandSetKind[]) => ({ total, sections: [{ entryId: "a", title: "A", kinds }] });
    expect(handSetSentence(summary(3, "size"))).toBe("3 sections keep their own size.");
    expect(handSetSentence(summary(1, "size", "spacing"))).toBe("“A” keeps its own size and line spacing.");
    expect(handSetSentence({ total: 1, sections: [{ entryId: "a", title: " ", kinds: ["font"] }] })).toBe("1 section keeps its own typeface.");
    expect(handSetSentence(summary(2, "font", "size", "indent"))).toBe("2 sections keep their own typeface, size and indent.");
  });
});

describe("matchDocument", () => {
  it("removes the listed kinds from body paragraphs and nothing else", () => {
    const p = book(marked());
    const [first, second, ...rest] = matchDocument(p, ["font", "size", "spacing", "indent"]).entries[0].content!.content!;
    expect(first.content).toEqual([text("Plain "), text("twelve", { type: "bold" }), text(" and "), text("red", expect.objectContaining({ type: "textFormat" }))]);
    expect(first.content![3].marks![0].attrs).toMatchObject({ fontSize: null, color: "red" });
    expect(second.content).toEqual([text("Spaced and pushed in.")]);
    expect(second.attrs).toMatchObject({ lineHeight: null, firstLineIndent: null });
    const before = docOf(p), after = docOf(matchDocument(p, ["font", "size", "spacing", "indent"]));
    for (let i = 2; i < before.childCount; i++) expect(after.child(i).eq(before.child(i))).toBe(true);
    expect(rest).toHaveLength(6);
  });

  it("removes only what it is asked to", () => {
    const [, second] = matchDocument(book(marked()), ["spacing"]).entries[0].content!.content!;
    expect(second.attrs).toMatchObject({ lineHeight: null, firstLineIndent: "0" });
    expect(second.content![0].marks).toHaveLength(1);
  });

  it("leaves the spacing and indent of a block quote, which are the quote's own, and matches its words", () => {
    const quote = (...marks: JSONContent["marks"] & object) =>
      ({ type: "blockquote", content: [para([text("Quoted.", ...marks)], { lineHeight: "1", firstLineIndent: "0" })] });
    const p = book(section("S", doc(quote(big))));
    expect(handSetSummary(p, editorSettings({ fontSize: 11, lineSpacing: 2, firstLineIndent: true })).sections[0].kinds).toEqual(["size"]);
    const after = matchDocument(p, ["font", "size", "spacing", "indent"]);
    expect(docOf(after).eq(schema.nodeFromJSON(doc(quote())))).toBe(true);
  });

  it("joins words that are alike once the mark is gone, as the editor would", () => {
    const p = book(section("S", doc(para([text("one "), text("two", big), text(" three")]))));
    expect(matchDocument(p, ["size"]).entries[0].content!.content![0].content).toEqual([text("one two three")]);
  });

  it("is the same project when there is nothing to take off", () => {
    const p = book(section("S", doc(para([text("x")]))));
    expect(matchDocument(p, ["font", "size", "spacing", "indent"])).toBe(p);
  });
});

/** A comment on the words `quote` of section `at`. */
function comment(p: Project, at: number, quote: string): Annotation {
  const page = docOf(p, at);
  let from = 0;
  page.descendants((node, pos) => { const i = node.isText ? node.text!.indexOf(quote) : -1; if (i >= 0 && !from) from = pos + i; });
  return {
    id: crypto.randomUUID(), entryId: p.entries[at].id, quote, text: "check", resolved: false, createdAt: "2026-12-01T00:00:00.000Z", kind: "comment",
    anchor: createCommentAnchor(page, from, from + quote.length, p.entries[at].contentRevision!)!,
  };
}

/** A project and the app's `mutate` over it. */
function app(start: Project) {
  const state = { project: start as Project | null };
  const calls: ChangeOptions[] = [];
  const mutate: AppContext["mutate"] = (change, opts) => {
    const p = state.project!;
    const changed = change(p);
    state.project = { ...(opts?.restore ? changed : withCommentRevisions(p, changed)), revision: p.revision + 1 };
    calls.push(opts!);
    return calls.length;
  };
  return { state, calls, mutate, current: () => state.project };
}
/** A snapshot that waits until it is let go. */
function held() {
  let release!: () => void;
  const snapshot = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
  return { snapshot, release: () => release() };
}
const sized = () => section("Sized", doc(para([text("Some words in "), text("twelve", big), text(" between "), text("and more", big), text(" after.")])));
const done = async (start: Project, kinds: HandSetKind[] = ["size"]) => {
  const it = app(start);
  const snapshot = vi.fn(async () => {});
  return { ...it, snapshot, result: await makeThemMatch({ ...it, snapshot, kinds }) };
};
const found = (p: Project) => p.annotations!.map((a) => [a.quote, !!resolveCommentAnchor(a, docOf(p, p.entries.findIndex((e) => e.id === a.entryId)))]);

describe("makeThemMatch", () => {
  it("keeps a copy quietly, then changes every section in one step", async () => {
    const start = book(...Array.from({ length: 10 }, sized));
    const { result, calls, state, snapshot } = await done(start);
    expect(result).toBe("done");
    expect(snapshot.mock.calls).toEqual([["Before making sections match the document", { quiet: true }]]);
    expect(calls).toEqual([{ label: "Make sections match the document", undo: true, keepEditors: true, restore: true }]);
    expect(handSetSummary(state.project!, look).total).toBe(0);
    expect(state.project!.entries.map((e) => e.contentRevision)).toEqual(Array(10).fill(2));
    validateProject(structuredClone(state.project!));
  });

  it("changes nothing while the copy is not made", async () => {
    const it = app(book(sized()));
    void makeThemMatch({ ...it, snapshot: held().snapshot, kinds: ["size"] });
    await Promise.resolve();
    expect(it.calls).toEqual([]);
  });

  it("changes nothing when the copy cannot be made", async () => {
    const it = app(book(sized()));
    expect(await makeThemMatch({ ...it, snapshot: async () => { throw new Error("full"); }, kinds: ["size"] })).toBe("not-saved");
    expect(it.calls).toEqual([]);
  });

  it.each([
    ["another project is open", () => book(sized())],
    ["one more letter was typed", (p: Project) => ({ ...p, revision: p.revision + 1 })],
    ["no project is open", () => null],
  ])("changes nothing when %s by the time the copy is made", async (_, then) => {
    const it = app(book(sized()));
    const { snapshot, release } = held();
    const answer = makeThemMatch({ ...it, snapshot, kinds: ["size"] });
    it.state.project = then(it.state.project!);
    release();
    expect(await answer).toBe("changed");
    expect(it.calls).toEqual([]);
  });

  it("says when there is nothing to change", async () => {
    const { result, calls } = await done(book(sized()), ["indent"]);
    expect([result, calls]).toEqual(["nothing", []]);
  });

  it("keeps each comment on its words, through the change, its undo and its redo", async () => {
    const start = book(sized());
    start.annotations = [comment(start, 0, "twelve"), comment(start, 0, "between")];
    const { state } = await done(start);
    const after = state.project!;
    expect(found(after)).toEqual([["twelve", true], ["between", true]]);
    const patch = diffProject(start, after);
    expect(canApply(after, patch, "undo")).toEqual({ ok: true });
    const undone = applyPatch(after, patch, "undo");
    expect(undone.entries[0].content).toEqual(start.entries[0].content);
    expect(found(undone)).toEqual([["twelve", true], ["between", true]]);
    expect(canApply(undone, patch, "redo")).toEqual({ ok: true });
    expect(found(applyPatch(undone, patch, "redo"))).toEqual([["twelve", true], ["between", true]]);
  });

  it("leaves an old comment, which has no place yet, to be found by its words, through the change and its undo", async () => {
    const start = book(sized());
    const { anchor: _none, ...old } = comment(start, 0, "between");
    start.annotations = [old];
    const { state } = await done(start);
    expect(state.project!.annotations).toEqual([old]);
    expect(applyPatch(state.project!, diffProject(start, state.project!), "undo").annotations).toEqual([old]);
  });

  it("lets a comment made since go along when the step is undone", async () => {
    const start = book(sized());
    const { state } = await done(start);
    const after = { ...state.project!, annotations: [comment(state.project!, 0, "between")] };
    const patch = diffProject(start, state.project!);
    expect(canApply(after, patch, "undo")).toEqual({ ok: true });
    expect(found(applyPatch(after, patch, "undo"))).toEqual([["between", true]]);
  });

  it("keeps what is remembered of a comment whose words were partly deleted", async () => {
    const start = book(sized());
    const whole = comment(start, 0, "between");
    start.annotations = [whole];
    remember(start.id, whole, whole.anchor!.from, 1);
    await done(start);
    expect(recall(start.id, start.entries[0].id, whole.id)).toMatchObject({ quote: "between", at: whole.anchor!.from });
  });
});
