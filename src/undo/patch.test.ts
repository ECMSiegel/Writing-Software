import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { createCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { entry, newProject, validateProject, type Annotation, type Entry, type Project } from "../model";
import { applyPatch, canApply, diffProject, type Direction, type Patch } from "./patch";

const LATER = "Later typing in this section is in the way.";
const REORDERED = "That list was reordered after this step.";
const CHANGED = "That item changed after this step.";

const doc = (...paragraphs: string[]) =>
  ({ type: "doc", content: paragraphs.map((text) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] })) }) as Entry["content"];
const LONG_AGO = "2026-01-01T00:00:00.000Z";
function section(title: string, text: string, kind: Entry["kind"] = "section"): Entry {
  return { ...entry(kind, title), content: doc(text), text, updatedAt: LONG_AGO };
}
const schema = getSchema(documentExtensions());
/** An attached place in the words of an entry. */
const place = (e: Entry, from: number, to: number) => createCommentAnchor(schema.nodeFromJSON(e.content), from, to, e.contentRevision ?? 0)!;
function book(...sections: Entry[]): Project {
  const p = newProject("Book");
  return {
    ...p, entries: sections, order: sections.filter((e) => e.kind === "section").map((e) => e.id),
    annotations: [], research: { sources: [], notes: [], footnotes: [] },
  };
}
/** What the app's `mutate` does after a change. */
const change = (p: Project, make: (p: Project) => Project): Project => ({ ...withCommentRevisions(p, make(p)), revision: p.revision + 1 });
const edit = (p: Project, id: string, fields: Partial<Entry>): Project =>
  ({ ...p, entries: p.entries.map((e) => (e.id === id ? { ...e, ...fields } : e)) });
/** Typing, with its comments carried along by hand: `shift` is how far the words in the section moved. */
function type(p: Project, id: string, text: string, shift = 0): Project {
  const next = edit(p, id, { content: doc(text), text, contentRevision: (at(p, id).contentRevision ?? 0) + 1, updatedAt: "2026-12-23T10:00:00.000Z" });
  return {
    ...next, revision: p.revision + 1,
    annotations: p.annotations!.map((a) => (a.entryId === id && a.anchor
      ? { ...a, anchor: place(at(next, id), a.anchor.from + shift, a.anchor.to + shift) } : a)),
  };
}
const at = (p: Project, id: string) => p.entries.find((e) => e.id === id)!;
function comment(on: Entry, quote: string, from: number): Annotation {
  return {
    id: crypto.randomUUID(), entryId: on.id, quote, text: "check this", resolved: false, createdAt: "2026-12-01T00:00:00.000Z", kind: "comment",
    anchor: place(on, from, from + quote.length),
  };
}
const source = (id: string) => ({ id, title: id, authors: [], kind: "book" as const });

/** Takes the step back (or puts it back) and answers with a project the app can save. */
function step(p: Project, patch: Patch, dir: Direction): Project {
  expect(canApply(p, patch, dir)).toEqual({ ok: true });
  const next = applyPatch(p, patch, dir);
  validateProject(structuredClone(next));
  return next;
}
/** The project as the writer sees it: without the stamps. */
const plain = (p: Project) => ({
  ...p, revision: 0, updatedAt: "",
  entries: p.entries.map((e) => ({ ...e, updatedAt: "", contentRevision: 0 })),
  annotations: p.annotations?.map((a) => ({ ...a, anchor: a.anchor && { ...a.anchor, entryRevision: 0 } })),
});

describe("comments", () => {
  it("a comment add is undone after typing before it (anchor and stamps differ)", () => {
    const one = section("One", "alpha beta");
    const before = book(one);
    const added = change(before, (p) => ({ ...p, annotations: [comment(one, "beta", 7)] }));
    const typed = type(added, one.id, "My alpha beta", 3);
    const undone = step(typed, diffProject(before, added), "undo");
    expect(undone.annotations).toEqual([]);
    expect(at(undone, one.id).text).toBe("My alpha beta");
  });

  it("a comment add is undone after typing inside its words", () => {
    const one = section("One", "alpha beta");
    const before = book(one);
    const added = change(before, (p) => ({ ...p, annotations: [comment(one, "beta", 7)] }));
    const typed = type(added, one.id, "alpha be-ta");
    const stretched = { ...typed, annotations: typed.annotations!.map((a) => ({ ...a, quote: "be-ta", anchor: place(at(typed, one.id), 7, 12) })) };
    expect(step(stretched, diffProject(before, added), "undo").annotations).toEqual([]);
  });

  it("a deleted comment comes back on its words after typing before them, after them, or right beside them", () => {
    const one = section("One", "alpha beta gamma");
    const before = { ...book(one), annotations: [comment(one, "beta", 7)] };
    const deleted = change(before, (p) => ({ ...p, annotations: [] }));
    for (const [text, from] of [["My alpha beta gamma", 10], ["alpha beta gamma, more", 7], ["alpha so beta gamma", 10], ["alpha beta, gamma", 7]] as const) {
      const [back] = step(type(deleted, one.id, text), diffProject(before, deleted), "undo").annotations!;
      expect(back.anchor, text).toMatchObject({ status: "attached", from, to: from + 4 });
    }
  });

  it("a deleted comment comes back lost, never on other words, when its own were changed or it cannot be told which are its own", () => {
    const one = section("One", "alpha beta gamma");
    const before = { ...book(one), annotations: [comment(one, "beta", 7)] };
    const deleted = change(before, (p) => ({ ...p, annotations: [] }));
    for (const text of ["alpha bta gamma", "gamma beta alpha", "alpha beta beta gamma", "beta gamma"]) {
      const [back] = step(type(deleted, one.id, text), diffProject(before, deleted), "undo").annotations!;
      if (text === "beta gamma") expect(back.anchor).toMatchObject({ status: "attached", from: 1 });
      else expect(back.anchor?.lost, text).toBe(true);
    }
  });

  it("a comment that was lost when it was deleted comes back lost at its own spot", () => {
    const one = section("One", "alpha gamma");
    const lost = comment(one, "alpha", 1);
    lost.quote = "beta";
    lost.anchor = { ...lost.anchor!, from: 7, to: 7, status: "detached", lost: true };
    const before = { ...book(one), annotations: [lost] };
    const deleted = change(before, (p) => ({ ...p, annotations: [] }));
    const [back] = step(type(deleted, one.id, "My alpha gamma"), diffProject(before, deleted), "undo").annotations!;
    expect(back.anchor).toMatchObject({ from: 10, to: 10, status: "detached", lost: true });
  });

  it("a comment attached by hand to the second of two equal passages goes back to its old place, and redo puts it on the second again", () => {
    const one = section("One", "same and same");
    const before = { ...book(one), annotations: [comment(one, "same", 1)] };
    const moved = change(before, (p) => ({ ...p, annotations: p.annotations!.map((a) => ({ ...a, anchor: place(one, 10, 14) })) }));
    const patch = diffProject(before, moved);
    const undone = step(moved, patch, "undo");
    expect(undone.annotations![0].anchor).toMatchObject({ from: 1, to: 5, status: "attached" });
    expect(step(undone, patch, "redo").annotations![0].anchor).toMatchObject({ from: 10, to: 14, status: "attached" });
  });

  it("a comment moved to another section goes back on undo with the first section's stamp, though only the second section's words changed", () => {
    const [one, two] = [{ ...section("One", "alpha beta"), contentRevision: 4 }, { ...section("Two", ""), contentRevision: 9 }];
    const before = { ...book(one, two), annotations: [comment(one, "beta", 7)] };
    const moved = change(before, (p) => {
      const next = edit(p, two.id, { content: doc("beta"), text: "beta" });
      return { ...next, annotations: p.annotations!.map((a) => ({ ...a, entryId: two.id, anchor: place({ ...at(next, two.id), contentRevision: 10 }, 1, 5) })) };
    });
    const undone = step(moved, diffProject(before, moved), "undo");
    expect(undone.annotations![0]).toMatchObject({ entryId: one.id, anchor: { from: 7, to: 11, entryRevision: 4, status: "attached" } });
    expect(at(undone, two.id).text).toBe("");
  });

  it("a comment that lost letters since a step that wrote before it is whole again on undo and on redo", () => {
    const one = section("One", "Here Kilo");
    const before = { ...book(one), annotations: [comment(one, "Kilo", 6)] };
    const after = type(before, one.id, "Echo, Kilo", 1);
    /** Its letters went and came back, with nothing left to say which they were. */
    const less = (p: Project): Project => ({ ...p, annotations: p.annotations!.map((a) => ({ ...a, quote: "o", anchor: { ...a.anchor!, to: a.anchor!.from, status: "detached", lost: true } })) });
    const patch = diffProject(before, after);
    const undone = step(less(after), patch, "undo");
    expect(undone.annotations![0]).toMatchObject({ quote: "Kilo", anchor: { from: 6, to: 10, status: "attached" } });
    expect(step(less(undone), patch, "redo").annotations![0]).toMatchObject({ quote: "Kilo", anchor: { from: 7, to: 11, status: "attached" } });
  });

  it("comments of a section come back attached when its words come back", () => {
    const one = section("One", "alpha beta");
    const before = { ...book(one), annotations: [comment(one, "beta", 7)] };
    const gone = change(before, (p) => edit(p, one.id, { content: doc("nothing"), text: "nothing" }));
    expect(gone.annotations![0].anchor!.status).toBe("detached");
    const undone = step(gone, diffProject(before, gone), "undo");
    expect(undone.annotations![0].anchor).toMatchObject({ from: 7, to: 11, status: "attached", entryRevision: at(undone, one.id).contentRevision });
  });

  it("a deleted section comes back with its comments", () => {
    const [one, two] = [section("One", "alpha beta"), section("Two", "gamma")];
    const before = { ...book(one, two), annotations: [comment(one, "beta", 7)] };
    const deleted = change(before, (p) => ({ ...p, entries: [two], order: [two.id], annotations: [] }));
    const typed = type(deleted, two.id, "gamma, and more");
    const undone = step(typed, diffProject(before, deleted), "undo");
    expect(undone.entries.map((e) => e.text)).toEqual(["alpha beta", "gamma, and more"]);
    expect(undone.annotations![0].anchor).toMatchObject({ from: 7, to: 11, status: "attached" });
  });

  it("a passage with half of a comment's words comes back whatever the comment holds by then, or without it", () => {
    const one = section("One", "The quick brown fox runs.");
    const before = { ...book(one), annotations: [comment(one, "quick brown fox", 5)] };
    const half = (quote: string) => (p: Project) => ({ ...edit(p, one.id, { content: doc("The quick  runs."), text: "The quick  runs." }),
      annotations: [{ ...before.annotations[0], quote, anchor: place(section("", "The quick  runs."), 5, 5 + quote.length) }] });
    const patch = diffProject(before, half("quick ")(before));
    // One Backspace at the end of its words, and Undo: the comment keeps one letter less.
    const undone = step(half("quick")(before), patch, "undo");
    expect(undone.annotations![0]).toMatchObject({ quote: "quick brown fox", anchor: { from: 5, to: 20, status: "attached" } });
    const without = step({ ...half("quick ")(before), annotations: [] }, patch, "undo");
    expect([at(without, one.id).text, without.annotations]).toEqual(["The quick brown fox runs.", []]);
  });

  it("a comment deleted since is not brought back by the undo of its move", () => {
    const one = section("One", "same and same");
    const before = { ...book(one), annotations: [comment(one, "same", 1)] };
    const moved = change(before, (p) => ({ ...p, annotations: p.annotations!.map((a) => ({ ...a, anchor: place(one, 10, 14) })) }));
    const deleted = change(moved, (p) => ({ ...p, annotations: [] }));
    expect(step(deleted, diffProject(before, moved), "undo").annotations).toEqual([]);
  });

  it("stamps are rebuilt, and an anchor goes back to its own words or becomes lost", () => {
    const one = section("One", "same and same");
    const before = { ...book(one), annotations: [comment(one, "same", 1)] };
    const moved = change(before, (p) => ({ ...p, annotations: p.annotations!.map((a) => ({ ...a, anchor: place(one, 10, 14) })) }));
    const typed = type(moved, one.id, "XXX same and same", 4);
    const undone = step(typed, diffProject(before, moved), "undo");
    expect(undone.annotations![0].quote).toBe("same");
    expect(undone.annotations![0].anchor).toMatchObject({ from: 5, to: 9, status: "attached", entryRevision: at(typed, one.id).contentRevision });
    const other = type(moved, one.id, "some and same");
    expect(step(other, diffProject(before, moved), "undo").annotations![0].anchor).toMatchObject({ from: 1, to: 1, status: "detached", lost: true, entryRevision: at(other, one.id).contentRevision });

    const text = change(before, (p) => edit(p, one.id, { content: doc("new words"), text: "new words" }));
    const back = step(text, diffProject(before, text), "undo");
    expect(at(back, one.id)).toMatchObject({ text: "same and same", contentRevision: at(text, one.id).contentRevision! + 1 });
    expect(at(back, one.id).updatedAt).not.toBe(LONG_AGO);
  });
});

describe("what stands in the way", () => {
  it("a section rename is undone after typing in that section (content is not in the patch)", () => {
    const one = section("One", "alpha");
    const before = book(one);
    const renamed = change(before, (p) => edit(p, one.id, { title: "First" }));
    const patch = diffProject(before, renamed);
    expect(patch.changes).toEqual([{ kind: "field", path: `entries/${one.id}/title`, before: "One", after: "First" }]);
    expect(at(step(type(renamed, one.id, "alpha beta"), patch, "undo"), one.id)).toMatchObject({ title: "One", text: "alpha beta" });
  });

  it("a content step is refused after typing in its section, and nothing changes (same object)", () => {
    const one = section("One", "alpha");
    const before = book(one);
    const replaced = change(before, (p) => edit(p, one.id, { content: doc("omega"), text: "omega" }));
    const typed = type(replaced, one.id, "omega!");
    const copy = structuredClone(typed);
    expect(canApply(typed, diffProject(before, replaced), "undo")).toEqual({ ok: false, why: LATER });
    expect(typed).toEqual(copy);
  });

  it("a step with one blocked part moves none of its other parts", () => {
    const [one, two] = [section("One", "alpha"), section("Two", "beta")];
    const before = book(one, two);
    const both = change(before, (p) => edit(edit(p, one.id, { content: doc("A"), text: "A" }), two.id, { content: doc("B"), text: "B" }));
    const typed = type(both, two.id, "B typed");
    expect(canApply(typed, diffProject(before, both), "undo")).toEqual({ ok: false, why: LATER });
  });

  it("an added section that was written in since is not taken away", () => {
    const [one, two] = [section("One", "alpha"), section("Two", "")];
    const before = book(one);
    const added = change(before, (p) => ({ ...p, entries: [one, two], order: [one.id, two.id] }));
    const patch = diffProject(before, added);
    expect(canApply(type(added, two.id, "new writing"), patch, "undo")).toEqual({ ok: false, why: CHANGED });
    const commented = change(added, (p) => ({ ...p, annotations: [{ ...comment(one, "alpha", 1), entryId: two.id }] }));
    expect(canApply(commented, patch, "undo")).toEqual({ ok: false, why: CHANGED });
    expect(step(added, patch, "undo").order).toEqual([one.id]);
  });

  it("an added source that is cited since is not taken away", () => {
    const before = book(section("One", ""));
    const added = change(before, (p) => ({ ...p, research: { ...p.research!, sources: [source("s1")] } }));
    const patch = diffProject(before, added);
    const cited = change(added, (p) => ({ ...p, research: { ...p.research!, footnotes: [{ id: "f1", text: "", sourceId: "s1" }] } }));
    expect(canApply(cited, patch, "undo")).toEqual({ ok: false, why: CHANGED });
    expect(step(added, patch, "undo").research!.sources).toEqual([]);
  });

  it("a field of a section deleted since is refused, also when the field was empty before", () => {
    const [one, two] = [section("One", "alpha"), section("Two", "beta")];
    const before = book(one, two);
    const grouped = change(before, (p) => edit(p, two.id, { synopsis: undefined, group: "g" }));
    const gone = (p: Project) => change(p, (q) => ({ ...q, entries: [one], order: [one.id] }));
    const patch = diffProject(before, grouped);
    expect(canApply(gone(grouped), patch, "undo")).toEqual({ ok: false, why: CHANGED });
    expect(canApply(gone(before), patch, "redo")).toEqual({ ok: false, why: CHANGED });
  });

  it("numbers and switches are compared by what they are", () => {
    const before = { ...book(section("One", "")), goals: { dailyWords: 100 } } as Project;
    const more = change(before, (p) => ({ ...p, goals: { ...p.goals, dailyWords: 200 } }) as Project);
    const again = change(more, (p) => ({ ...p, goals: { ...p.goals, dailyWords: 300 } }) as Project);
    expect(canApply(again, diffProject(before, more), "undo")).toEqual({ ok: false, why: CHANGED });
  });
});

describe("what was made since the step", () => {
  const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
  const words = (...content: unknown[]) => ({ type: "doc", content: [{ type: "paragraph", content }] }) as Entry["content"];
  const text = (value: string) => ({ type: "text", text: value });
  const note = (id: string) => ({ sources: [], notes: [], footnotes: [{ id, text: "A note" }] });

  it("a comment goes along with its words when the undo brings something back before them, also right beside them", () => {
    const one = { ...section("One", ""), content: words(text("One "), mark("n"), text(" end. Last")) };
    const before = { ...book(one), research: note("n") };
    const gone = change(before, (p) => ({ ...edit(p, one.id, { content: words(text("One "), text(" end. Last")) }), research: { ...note("n"), footnotes: [] } }));
    const patch = diffProject(before, gone);
    const on = (quote: string, from: number) => ({ ...comment(at(gone, one.id), quote, from), entryId: one.id });
    const lost = on("Last", 11);
    const since = change(gone, (p) => ({ ...p, annotations: [on("One", 1), on("end", 6), { ...lost, anchor: { ...lost.anchor!, to: 11, status: "detached", lost: true } }] }));
    const undone = step(since, patch, "undo");
    expect(undone.annotations!.map((a) => [a.anchor!.status, a.anchor!.from, a.anchor!.lost])).toEqual([["attached", 1, undefined], ["attached", 7, undefined], ["detached", 12, true]]);
    const doc = schema.nodeFromJSON(at(undone, one.id).content);
    expect(undone.annotations!.slice(0, 2).map((a) => doc.textBetween(a.anchor!.from, a.anchor!.to))).toEqual(["One", "end"]);
  });

  it("the step waits when a comment stands between its changes or in one of two equal passages", () => {
    const one = section("One", "cat one cat");
    const before = book(one);
    const all = change(before, (p) => edit(p, one.id, { content: doc("dog one dog"), text: "dog one dog" }));
    const between = change(all, (p) => ({ ...p, annotations: [comment(at(p, one.id), "one", 5)] }));
    expect(canApply(between, diffProject(before, all), "undo")).toEqual({ ok: false, why: CHANGED });
    const same = "a".repeat(50) + "word" + "b".repeat(50);
    const two = section("Two", "X" + same + same);
    const pair = book(two);
    const cut = change(pair, (p) => edit(p, two.id, { content: doc("X" + same), text: "X" + same }));
    const second = change(cut, (p) => ({ ...p, annotations: [comment(at(p, two.id), "word", 52)] }));
    expect(canApply(second, diffProject(pair, cut), "undo")).toEqual({ ok: false, why: CHANGED });
  });

  it("the deletion of a section is redone though a comment there had lost its words before, or a task has none", () => {
    const [one, two] = [section("One", "alpha"), section("Two", "beta")];
    const lost = comment(two, "beta", 1);
    const task: Annotation = { ...lost, id: crypto.randomUUID(), quote: "", anchor: undefined };
    const before = { ...book(one, two), annotations: [{ ...lost, anchor: { ...lost.anchor!, status: "detached" as const } }, task] };
    const gone = change(before, (p) => ({ ...p, entries: [one], order: [one.id] }));
    const patch = diffProject(before, gone);
    expect(step(step(gone, patch, "undo"), patch, "redo").order).toEqual([one.id]);
  });

  it("a header with a section put under it, and a note whose mark stands in another section, are not taken away", () => {
    const one = section("One", "alpha");
    const before = { ...book(one), groups: [{ id: "g", title: "Part" }], research: note("n") };
    const bare = change(before, (p) => ({ ...p, groups: [] }));
    const under = change(before, (p) => edit(p, one.id, { group: "g" }));
    expect(canApply(under, diffProject(before, bare), "redo")).toEqual({ ok: false, why: CHANGED });
    const silent = change(before, (p) => ({ ...p, research: { ...note("n"), footnotes: [] } }));
    const cited = change(before, (p) => edit(p, one.id, { content: words(text("alpha"), mark("n")) }));
    expect(canApply(cited, diffProject(before, silent), "redo")).toEqual({ ok: false, why: CHANGED });
    expect(canApply(before, diffProject(before, silent), "redo")).toEqual({ ok: true });
  });

  it("words with the mark of a note that was deleted since stay away; with their note, or beside a mark already there, they come back", () => {
    const [one, two] = [{ ...section("One", "alpha"), content: words(text("alpha"), mark("n")) }, section("Two", "beta")];
    const before = { ...book(one, two), research: note("n") };
    const none = { ...note("n"), footnotes: [] };
    const cut = change(before, (p) => edit(p, one.id, { content: doc("alpha") }));
    const gone = change(before, (p) => ({ ...p, entries: [two], order: [two.id] }));
    for (const after of [cut, gone]) {
      expect(canApply(after, diffProject(before, after), "undo")).toEqual({ ok: true });
      const noteless = change(after, (p) => ({ ...p, research: none }));
      expect(canApply(noteless, diffProject(before, after), "undo")).toEqual({ ok: false, why: CHANGED });
      expect(canApply(noteless, diffProject(before, noteless), "undo")).toEqual({ ok: true });
    }
    const stray = { ...before, research: none };
    const longer = change(stray, (p) => edit(p, one.id, { content: words(text("alpha b"), mark("n")) }));
    expect(canApply(longer, diffProject(stray, longer), "undo")).toEqual({ ok: true });
  });

  it("a copy of the last line is not taken back from under a comment made on it: its twin would get the comment (B8)", () => {
    const one = { ...section("One", ""), content: doc("Alpha", "Beta"), text: "Alpha\nBeta" };
    const before = book(one);
    const after = change(before, (p) => edit(p, one.id, { content: doc("Alpha", "Beta", "Beta"), text: "Alpha\nBeta\nBeta" }));
    const patch = diffProject(before, after);
    const commented = { ...after, annotations: [comment(at(after, one.id), "Beta", 14)] };
    expect(canApply(commented, patch, "undo")).toEqual({ ok: false, why: CHANGED });
  });

  it("words added at the end that end in the same full stop are taken back from beside a comment on the sentence before (B8)", () => {
    const one = { ...section("One", ""), content: doc("Alpha.", "Last."), text: "Alpha.\nLast." };
    const before = book(one);
    const after = change(before, (p) => edit(p, one.id, { content: doc("Alpha.", "Last.", "Borrowed."), text: "Alpha.\nLast.\nBorrowed." }));
    const patch = diffProject(before, after);
    const on = (quote: string, from: number) => ({ ...after, annotations: [comment(at(after, one.id), quote, from)] });
    const kept = on("Last.", 9);
    expect(canApply(kept, patch, "undo")).toEqual({ ok: true });
    expect(applyPatch(kept, patch, "undo").annotations![0]).toMatchObject({ quote: "Last.", anchor: { from: 9, to: 14, status: "attached" } });
    for (const gone of [on("Borrowed.", 16), on(".", 24)])
      expect(canApply(gone, patch, "undo")).toEqual({ ok: false, why: CHANGED });
  });

  it("typing that was taken back is not in the way, though the editor writes the words with its own attributes", () => {
    const one = section("One", "cat");
    const before = book(one);
    const dog = change(before, (p) => edit(p, one.id, { content: doc("dog"), text: "dog" }));
    const typed = change(dog, (p) => edit(p, one.id, { content: schema.nodeFromJSON(doc("dog")).toJSON() }));
    expect(JSON.stringify(at(typed, one.id).content)).not.toBe(JSON.stringify(at(dog, one.id).content));
    expect(at(step(typed, diffProject(before, dog), "undo"), one.id).text).toBe("cat");
  });
});

describe("the empty last line the editor adds after a heading, a list and the like", () => {
  const block = (type: string, attrs?: object) => (...content: object[]) => ({ type, ...(attrs && { attrs }), content });
  const [p_, h] = [block("paragraph"), block("heading", { level: 2 })];
  const text = (t: string) => ({ type: "text", text: t });
  const ENDS: [string, (t: string) => object][] = [
    ["heading", (t) => h(text(t))],
    ["picture", () => ({ type: "image", attrs: { assetId: "a".repeat(64), alt: "" } })],
  ];
  const content = (...blocks: object[]) => ({ type: "doc", content: blocks }) as Entry["content"];
  const words = (...blocks: object[]) => ({ content: content(...blocks), text: "" });
  const [first, line] = [(t: string) => p_(text(`a ${t} sat`)), schema.nodes.paragraph.create().toJSON()];
  const centred = schema.nodes.paragraph.create({ textAlign: "center" }).toJSON();
  const blocksOf = (p: Project, id: string) => schema.nodeFromJSON(at(p, id).content).toJSON().content;
  const same = (...blocks: object[]) => schema.nodeFromJSON(content(...blocks)).toJSON().content;

  it.each(ENDS)("%s: saved since the step it is not in the way, either way, and it stays where it is", (_what, end) => {
    const one = { ...section("One", ""), ...words(first("cat"), end("cat")) };
    const before = book(one);
    const after = change(before, (p) => edit(p, one.id, words(first("dog"), end("dog"))));
    const patch = diffProject(before, after);
    const since = change(after, (p) => edit(p, one.id, words(first("dog"), end("dog"), line)));
    const back = step(since, patch, "undo");
    expect(blocksOf(back, one.id)).toEqual(same(first("cat"), end("cat"), line));
    expect(blocksOf(step(back, patch, "redo"), one.id)).toEqual(same(first("dog"), end("dog"), line));
    // A step made with the line there, when it is not saved any more: exactly its own words.
    const later = diffProject(since, change(since, (p) => edit(p, one.id, words(first("cow"), end("cow"), line))));
    expect(blocksOf(step(after, later, "redo"), one.id)).toEqual(same(first("cow"), end("cow"), line));
  });

  it.each(ENDS)("%s: any other line at the end is the writer's, and in the way", (_what, end) => {
    const one = { ...section("One", ""), ...words(first("cat"), end("cat")) };
    const before = book(one);
    const after = change(before, (p) => edit(p, one.id, words(first("dog"), end("dog"))));
    const patch = diffProject(before, after);
    for (const typed of [[line, line], [centred], [p_(text("x"))], [p_(text(" "))], [h()], [{ type: "pageBreak" }, line]])
      expect(canApply(change(after, (p) => edit(p, one.id, words(first("dog"), end("dog"), ...typed))), patch, "undo"), JSON.stringify(typed)).toEqual({ ok: false, why: LATER });
    // Something else changed as well.
    expect(canApply(change(after, (p) => edit(p, one.id, words(first("dog!"), end("dog"), line))), patch, "undo")).toEqual({ ok: false, why: LATER });
  });

  it("an empty line typed after a paragraph is in the way, and one that was there before the step comes back with it", () => {
    const one = { ...section("One", ""), ...words(h(text("cat")), line, line) };
    const before = book(one);
    const after = change(before, (p) => edit(p, one.id, words(h(text("cat")))));
    const patch = diffProject(before, after);
    // The words before the step ended in the writer's own lines: exactly those, and none more.
    const since = change(after, (p) => edit(p, one.id, words(h(text("cat")), line)));
    expect(blocksOf(step(since, patch, "undo"), one.id)).toEqual(same(h(text("cat")), line, line));
    const plain = change(before, (p) => edit(p, one.id, words(first("dog"))));
    expect(canApply(change(plain, (p) => edit(p, one.id, words(first("dog"), line))), diffProject(before, plain), "undo")).toEqual({ ok: false, why: LATER });
  });

  it("a comment made since, after the words the step changed, goes along with its own", () => {
    const one = { ...section("One", ""), ...words(first("cat"), h(text("last"))) };
    const before = book(one);
    const after = change(before, (p) => edit(p, one.id, words(first("horse"), h(text("last")))));
    const patch = diffProject(before, after);
    const since = change(after, (p) => edit(p, one.id, words(first("horse"), h(text("last")), line)));
    const from = schema.nodeFromJSON(at(since, one.id).content).child(0).nodeSize + 1;
    const made = { ...since, annotations: [comment(at(since, one.id), "last", from)] };
    const [back] = step(made, patch, "undo").annotations!;
    expect(back.anchor).toMatchObject({ status: "attached", from: from - 2, to: from + 2 });
    // Also where the words before the step went on in a paragraph: then the line goes.
    const longer = change(after, (p) => edit(p, one.id, words(first("horse"), h(text("last")), first("cat"))));
    const whole = step(made, diffProject(longer, after), "undo");
    expect(blocksOf(whole, one.id)).toEqual(same(first("horse"), h(text("last")), first("cat")));
    expect(whole.annotations![0].anchor).toMatchObject({ status: "attached", from, to: from + 4 });
  });

  it("a comment on the empty line itself: a writer's own line is not left out of the count, and a comment never lets go", () => {
    const end = (e: Entry) => schema.nodeFromJSON(e.content).content.size - 1;
    const to = (...was: object[]) => ({ ...section("One", ""), ...words(...was) });
    // Its words were deleted there: it keeps the spot, though the text goes on in a heading before the step.
    for (const its of [[first("cat")], [h(text("cat"))]]) {
      const before = book(to(...its, line, h(text("last"))));
      const [{ id }] = before.entries;
      const after = change(before, (p) => edit(p, id, words(...its, line)));
      const from = end(at(after, id));
      const lost = { ...comment(at(after, id), "gone", 1), anchor: { version: 1 as const, from, to: from, entryRevision: at(after, id).contentRevision!, prefix: "", suffix: "", status: "detached" as const, lost: true as const } };
      const [back] = step({ ...after, annotations: [lost] }, diffProject(before, after), "undo").annotations!;
      expect(back.anchor).toMatchObject({ status: "detached", lost: true, from });
    }
    // It covers the line, and the step takes that away: the step waits.
    const before = book(to(h(text("cat"))));
    const [{ id }] = before.entries;
    const after = change(before, (p) => edit(p, id, words(h(text("cat")), line)));
    const all = { ...comment(at(after, id), "cat", 1), quote: "cat\n", anchor: place(at(after, id), 1, end(at(after, id))) };
    expect(all.anchor.status).toBe("attached");
    expect(canApply({ ...after, annotations: [all] }, diffProject(before, after), "undo")).toEqual({ ok: false, why: CHANGED });
  });

  it("an added section with nothing written in it but that line is taken away; with a word in it, or another name, it is not", () => {
    const one = section("One", "alpha");
    const two = { ...section("Two", ""), ...words(first("cat"), h(text("last"))) };
    const before = book(one);
    const after = change(before, (p) => ({ ...p, entries: [...p.entries, two], order: [...p.order, two.id] }));
    const patch = diffProject(before, after);
    const now = (fields: Partial<Entry>) => change(after, (p) => edit(p, two.id, fields));
    expect(step(now(words(first("cat"), h(text("last")), line)), patch, "undo").entries).toHaveLength(1);
    for (const fields of [words(first("cat"), h(text("last")), line, line), words(first("cats"), h(text("last")), line), { ...words(first("cat"), h(text("last")), line), title: "Mine" }])
      expect(canApply(now(fields), patch, "undo")).toEqual({ ok: false, why: CHANGED });
  });
});

describe("lists", () => {
  it("pure reorder of sections, fragments, sources and notes is a step and a later addition keeps its place", () => {
    const [a, b] = [section("A", ""), section("B", "")];
    const [f, g] = [section("F", "", "fragment"), section("G", "", "fragment")];
    const note = (id: string) => ({ id, kind: "personal" as const, text: id });
    const start: Project = { ...book(a, b, f, g), research: { sources: [source("s1"), source("s2")], notes: [note("n1"), note("n2")], footnotes: [] } };
    const cases: [string, (p: Project) => Project, (p: Project) => Project, (p: Project) => string[], string[], string[]][] = [
      ["sections", (p) => ({ ...p, order: [b.id, a.id] }),
        (p) => ({ ...p, order: [b.id, "new", a.id], entries: [...p.entries, { ...section("N", ""), id: "new" }] }), (p) => p.order, [a.id, b.id, "new"], [b.id, "new", a.id]],
      ["fragments", (p) => ({ ...p, entries: [a, b, g, f] }),
        (p) => ({ ...p, entries: [a, b, g, { ...section("N", "", "fragment"), id: "new" }, f] }), (p) => p.entries.map((e) => e.id), [a.id, b.id, f.id, g.id, "new"], [a.id, b.id, g.id, "new", f.id]],
      ["sources", (p) => ({ ...p, research: { ...p.research!, sources: [source("s2"), source("s1")] } }),
        (p) => ({ ...p, research: { ...p.research!, sources: [source("s2"), source("new"), source("s1")] } }), (p) => p.research!.sources.map((s) => s.id), ["s1", "s2", "new"], ["s2", "new", "s1"]],
      ["notes", (p) => ({ ...p, research: { ...p.research!, notes: [note("n2"), note("n1")] } }),
        (p) => ({ ...p, research: { ...p.research!, notes: [note("n2"), note("new"), note("n1")] } }), (p) => p.research!.notes.map((s) => s.id), ["n1", "n2", "new"], ["n2", "new", "n1"]],
    ];
    for (const [name, reorder, add, read, undone, redone] of cases) {
      const reordered = change(start, reorder);
      const patch = diffProject(start, reordered);
      expect(patch.changes.map((c) => c.kind), name).toEqual(["ids"]);
      const later = change(reordered, add);
      const back = applyPatch(later, patch, "undo");
      expect(canApply(later, patch, "undo"), name).toEqual({ ok: true });
      expect(read(back), name).toEqual(undone);
      expect(canApply(back, patch, "redo"), name).toEqual({ ok: true });
      expect(read(applyPatch(back, patch, "redo")), name).toEqual(redone);
    }
  });

  it("a reorder is refused after another reorder of the same list", () => {
    const [a, b, c] = [section("A", ""), section("B", ""), section("C", "")];
    const before = book(a, b, c);
    const one = change(before, (p) => ({ ...p, order: [b.id, a.id, c.id] }));
    const two = change(one, (p) => ({ ...p, order: [c.id, b.id, a.id] }));
    expect(canApply(two, diffProject(before, one), "undo")).toEqual({ ok: false, why: REORDERED });
  });

  it("a reorder is undone after a section of it was deleted, and does not bring that section back", () => {
    const [a, b, c] = [section("A", ""), section("B", ""), section("C", "")];
    const before = book(a, b, c);
    const one = change(before, (p) => ({ ...p, order: [c.id, b.id, a.id] }));
    const gone = change(one, (p) => ({ ...p, entries: [a, c], order: [c.id, a.id] }));
    expect(step(gone, diffProject(before, one), "undo").order).toEqual([a.id, c.id]);
  });
});

describe("the whole project", () => {
  it("unknown extra key survives", () => {
    const one = section("One", "alpha");
    const before = { ...book(one), future: { a: 1 }, entries: [{ ...one, later: "kept" }] } as unknown as Project;
    const changed = change(before, (p) => ({ ...edit(p, one.id, { title: "First" }), future: { a: 2 } }) as unknown as Project);
    const undone = step(changed, diffProject(before, changed), "undo") as unknown as { future: unknown; entries: unknown[] };
    expect(undone.future).toEqual({ a: 1 });
    expect(undone.entries[0]).toMatchObject({ title: "One", later: "kept" });
  });

  it("a step survives the store, which gives the keys back in another order", () => {
    const flip = (v: unknown): unknown => Array.isArray(v) ? v.map(flip)
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, flip(x)])) : v;
    const one = section("One", "alpha");
    const before = book(one);
    const changed = change(before, (p) => edit(p, one.id, { content: doc("omega"), text: "omega", synopsis: undefined }));
    const stored = flip(JSON.parse(JSON.stringify(changed))) as Project;
    expect(at(step(stored, diffProject(before, changed), "undo"), one.id).text).toBe("alpha");
    expect(diffProject(changed, stored).changes).toEqual([]);
  });

  it("Page view and zoom are in no step, and Paper is undone after either changed, also where no layout was stored", () => {
    const before = book(section("One", ""));
    const layout = { mode: "continuous" as const, paper: "a4" as const, margin: 96, zoom: 100 };
    const paper = change(before, (p) => ({ ...p, pageLayout: layout }));
    const patch = diffProject(before, paper);
    expect(patch.changes.map((c) => c.path)).toEqual(["pageLayout/paper"]);
    const later = change(paper, (p) => ({ ...p, pageLayout: { ...p.pageLayout!, mode: "pages", zoom: 125 } }));
    expect(diffProject(paper, later).changes).toEqual([]);
    expect(step(later, patch, "undo").pageLayout).toEqual({ mode: "pages", paper: "letter", margin: 96, zoom: 125 });
  });

  it("undo then redo of any change gives the same projects again, without the stamps", () => {
    const [one, two] = [section("One", "alpha beta"), section("Two", "gamma")];
    const before: Project = { ...book(one, two), annotations: [comment(one, "beta", 7)] };
    const after = change(before, (p) => ({
      ...edit(p, one.id, { content: doc("beta"), text: "beta", kind: "fragment" }), title: "New", order: [two.id],
      groups: [{ id: "g", title: "Appendix" }], documentSettings: { font: "sans" } as Project["documentSettings"],
      research: { sources: [source("s")], notes: [], footnotes: [{ id: "f", text: "n", sourceId: "s" }] },
    }));
    const patch = diffProject(before, after);
    const undone = step(after, patch, "undo");
    expect(plain(undone)).toEqual({ ...plain(before), groups: [], documentSettings: {} });
    expect(plain(step(undone, patch, "redo"))).toEqual(plain(after));
  });
});
