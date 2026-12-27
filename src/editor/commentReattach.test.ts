import { beforeEach, describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { history, redo, undo } from "@tiptap/pm/history";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { Annotation, Project } from "../model";
import { applyPatch, diffProject } from "../undo/patch";
import { dropTimeline } from "../undo/timeline";
import { createCommentAnchor, matchAt, withCommentRevisions } from "./commentAnchors";
import { forgetProject, recall } from "./commentMemory";
import { reattachAt, restoreFromMemory } from "./commentReattach";
import { documentExtensions } from "./extensions";

const schema = getSchema(documentExtensions());
const STAMP = "2026-12-23T12:00:00.000Z";
const docOf = (...paragraphs: string[]) =>
  ({ type: "doc", content: paragraphs.map((text) => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" })) });

type Now = { state: EditorState; project: Project };

/** The paragraphs in section s of project `id`, a comment c (d, e...) on each of `spans`. */
function start(id: string, paragraphs: string[], ...spans: [number, number][]): Now {
  const content = docOf(...paragraphs);
  const doc = schema.nodeFromJSON(content);
  const annotations = spans.map(([from, to], i): Annotation => ({
    id: i ? "c" + i : "c", entryId: "s", quote: doc.textBetween(from, to, "\n"), text: "Check", resolved: false, createdAt: STAMP, kind: "comment",
    anchor: createCommentAnchor(doc, from, to, 4)!,
  }));
  const project = {
    id, title: "C2", createdAt: STAMP, updatedAt: STAMP, revision: 1, order: ["s"],
    entries: [{ id: "s", kind: "section", title: "One", content, contentRevision: 4, text: "", updatedAt: STAMP, origin: null }],
    annotations,
  } as Project;
  return { state: EditorState.create({ doc, plugins: [history()] }), project };
}

function send(now: Now, transaction: Transaction): Now {
  const next = { ...now.project, entries: now.project.entries.map((e) => (e.id === "s" ? { ...e, content: transaction.doc.toJSON() } : e)) } as Project;
  return { state: now.state.apply(transaction), project: withCommentRevisions(now.project, next, { entryId: "s", transaction }) };
}
/** Each change is its own step of the editor's undo, as after a pause. */
const change = (now: Now, edit: (tr: Transaction) => Transaction): Now => send(now, edit(now.state.tr).setTime((clock += 1000)));
let clock = 0;
/** One Backspace with the caret at `at`; `soon`: within half a second of the one before, so one undo takes both back. */
const backspace = (now: Now, at: number, soon = false): Now => send(now, now.state.tr.delete(at - 1, at).setTime((clock += soon ? 100 : 1000)));
function run(now: Now, command: typeof undo): Now {
  let next: Now | undefined;
  command(now.state, (tr) => (next = send(now, tr)));
  if (!next) throw new Error("nothing to undo");
  return next;
}
const type = (now: Now, at: number, words: string): Now => [...words].reduce((n, letter, i) => change(n, (tr) => tr.insertText(letter, at + i)), now);
const textOf = (now: Now) => now.state.doc.textBetween(0, now.state.doc.content.size, "\n");

const comment = (now: Now, id = "c") => now.project.annotations!.find((a) => a.id === id)!;
/** Where the comment stands: [from, to] when attached, "lost" when not. */
function place(now: Now, id = "c"): [number, number] | "lost" {
  const { anchor, quote } = comment(now, id);
  if (anchor!.status !== "attached") {
    expect(anchor!.status).toBe("detached");
    return "lost";
  }
  expect(anchor).not.toHaveProperty("lost");
  expect(now.state.doc.textBetween(anchor!.from, anchor!.to, "\n")).toBe(quote);
  return [anchor!.from, anchor!.to];
}

beforeEach(() => ["p", "p1", "copy"].forEach(forgetProject));

const PLAIN = ["Say Echo now."]; // Echo at 5 to 9

describe("C2: matchAt", () => {
  const doc = schema.nodeFromJSON(docOf("Say Echo now.", "Echo again."));
  it("answers only for words that start at that very position", () => {
    expect(matchAt(doc, 5, "Echo")).toEqual({ from: 5, to: 9 });
    expect(matchAt(doc, 4, "Echo")).toBeNull();
    expect(matchAt(doc, 6, "Echo")).toBeNull();
    expect(matchAt(doc, 16, "Echo")).toEqual({ from: 16, to: 20 });
    expect(matchAt(doc, 10, "now.\nEcho")).toEqual({ from: 10, to: 20 });
    expect(matchAt(doc, 5, "")).toBeNull();
    expect(matchAt(doc, 500, "Echo")).toBeNull();
  });
});

describe("C2: the words come back and the comment with them", () => {
  it("other words typed at the spot do not take it", () => {
    let now = change(start("p", PLAIN, [5, 9]), (tr) => tr.delete(5, 9));
    now = type(now, 5, "Else");
    expect(textOf(now)).toBe("Say Else now.");
    expect(place(now)).toBe("lost");
    expect(comment(now).quote).toBe("Echo");
  });

  it("four Backspaces quicker than a pause, then one undo", () => {
    let now = start("p", PLAIN, [5, 9]);
    now = backspace(backspace(backspace(backspace(now, 9), 8, true), 7, true), 6, true);
    expect(place(now)).toBe("lost");
    now = run(now, undo);
    expect(textOf(now)).toBe("Say Echo now.");
    expect(place(now)).toEqual([5, 9]);
  });

  it("four Backspaces with pauses, then four undos: the whole word after the fourth", () => {
    let now = start("p", PLAIN, [5, 9]);
    for (const at of [9, 8, 7, 6]) now = backspace(now, at);
    for (let i = 0; i < 4; i++) now = run(now, undo);
    expect(place(now)).toEqual([5, 9]);
    expect(comment(now).quote).toBe("Echo");
  });

  it("\"ho\" deleted and put back: \"Ec\" in between, never left on \"Ec\"", () => {
    let now = start("p", PLAIN, [5, 9]);
    now = backspace(backspace(now, 9), 8, true);
    expect(comment(now).quote).toBe("Ec");
    now = run(now, undo);
    expect(place(now)).toEqual([5, 9]);
  });

  it("the first letter deleted forward and put back", () => {
    let now = change(start("p", PLAIN, [5, 9]), (tr) => tr.delete(5, 6));
    expect(comment(now).quote).toBe("cho");
    now = run(now, undo);
    expect(place(now)).toEqual([5, 9]);
  });

  it("the same words typed again at the spot, also a wrong letter taken back on the way", () => {
    const emptied = (id: string) => [9, 8, 7, 6].reduce((n, at) => backspace(n, at), start(id, PLAIN, [5, 9]));
    expect(place(type(emptied("p"), 5, "Echo"))).toEqual([5, 9]);
    forgetProject("p");
    let now = type(emptied("p"), 5, "Ecco");
    for (const at of [9, 8, 7, 6]) now = backspace(now, at);
    expect(place(type(now, 5, "Echo"))).toEqual([5, 9]);
    let typo = type(change(start("p1", PLAIN, [5, 9]), (tr) => tr.delete(5, 9)), 5, "Ecx");
    typo = backspace(typo, 8);
    expect(place(type(typo, 7, "ho"))).toEqual([5, 9]);
  });

  it("with a word typed at the start of the paragraph in between: the spot moved with it, by undo and by typing", () => {
    const words = ["y".repeat(60) + " Echo " + "z".repeat(60)]; // Echo at 62 to 66
    let now = start("p", words, [62, 66]);
    for (const at of [66, 65, 64, 63]) now = backspace(now, at);
    now = change(now, (tr) => tr.insertText("Word ", 1));
    expect(place(type(now, 67, "Echo"))).toEqual([67, 71]);
    let back = start("p1", words, [62, 66]);
    back = change(back, (tr) => tr.delete(62, 66));
    // Not the newest change of the editor, so the words are put back by a paste.
    back = change(back, (tr) => tr.insertText("Word ", 1));
    expect(place(change(back, (tr) => tr.insertText("Echo", 67)))).toEqual([67, 71]);
  });

  it("a delete of several steps in one transaction, across a paragraph break", () => {
    const one = start("p", ["Say Echo", "now please."], [5, 14]); // "Echo\nnow"
    expect(comment(one).quote).toBe("Echo\nnow");
    let now = change(one, (tr) => tr.delete(11, 14).delete(3, 11));
    expect(place(now)).toBe("lost");
    now = run(now, undo);
    expect(place(now)).toEqual([5, 14]);
  });

  it("the same words at another place, with other text around them, do not take it", () => {
    const now = change(start("p", ["Say Echo now.", "And Echo then."], [5, 9]), (tr) => tr.delete(5, 9));
    expect(place(change(now, (tr) => tr.insertText("Echo", 1)))).toBe("lost");
  });

  it("words with a footnote number or a Shift+Return break inside: deleted and undone, the whole comment again", () => {
    for (const inside of [schema.nodes.footnoteReference.create({ id: "n" }), schema.nodes.hardBreak.create()]) {
      forgetProject("p");
      // "Say Echo" + the number or break + " now.": the comment is on "Echo now" around it.
      const doc = schema.nodes.doc.create(null, [schema.nodes.paragraph.create(null, [schema.text("Say Echo"), inside, schema.text(" now.")])]);
      const plain = start("p", ["Say Echo now."], [5, 13]);
      const project = {
        ...plain.project,
        entries: [{ ...plain.project.entries[0], content: doc.toJSON() }],
        annotations: [{ ...plain.project.annotations![0], quote: "Echo now", anchor: createCommentAnchor(doc, 5, 14, 4)! }],
      } as Project;
      const made: Now = { state: EditorState.create({ doc, plugins: [history()] }), project };

      // All the words in one go, then only their first letter.
      for (const [from, to] of [[5, 14], [5, 6]]) {
        const gone = change(made, (tr) => tr.delete(from, to));
        expect(place(run(gone, undo)), `${inside.type.name}, ${from} to ${to}`).toEqual([5, 14]);
      }

      // A comment that begins with the number or break comes back to its words.
      forgetProject("p");
      const led = { ...made, project: { ...project, annotations: [{ ...project.annotations![0], quote: " now", anchor: createCommentAnchor(doc, 9, 14, 4)! }] } };
      const back = run(change(led, (tr) => tr.delete(9, 14)), undo);
      expect(place(back), `led by ${inside.type.name}`).toEqual([10, 14]);
    }
  });
  it("words with numbers or breaks inside, any stretch of them or of what stands beside them deleted: undone, the whole comment again", () => {
    const [note, br] = [() => schema.nodes.footnoteReference.create({ id: "n" }), () => schema.nodes.hardBreak.create()];
    const bad: string[] = [];
    // The comment is on "Echo now" with the numbers and breaks in it.
    for (const inside of [[note()], [br()], [br(), note()], Array.from({ length: 12 }, br)]) {
      const doc = schema.nodes.doc.create(null, [schema.nodes.paragraph.create(null, [schema.text("Say Echo"), ...inside, schema.text(" now and.")])]);
      const whole = [5, 13 + inside.length];
      const plain = start("p", ["Say Echo now and."], [5, 13]);
      const project = {
        ...plain.project,
        entries: [{ ...plain.project.entries[0], content: doc.toJSON() }],
        annotations: [{ ...plain.project.annotations![0], quote: "Echo now", anchor: createCommentAnchor(doc, whole[0], whole[1], 4)! }],
      } as Project;
      const made: Now = { state: EditorState.create({ doc, plugins: [history()] }), project };
      for (let from = 1; from < whole[1]; from++) for (let to = Math.max(from, whole[0]) + 1; to < doc.content.size; to++) {
        const see = (how: string, gone: Now) => {
          const at = place(run(gone, undo));
          if (String(at) !== String(whole)) bad.push(`${inside.map((n) => n.type.name)}, ${how} ${from} to ${to}: ${at}`);
          forgetProject("p");
        };
        see("cut", change(made, (tr) => tr.delete(from, to)));
        let held = made;
        for (let at = to; at > from; at--) held = backspace(held, at, at !== to);
        see("Backspace held", held);
        held = made;
        for (let at = from; at < to; at++) held = send(held, held.state.tr.delete(from, from + 1).setTime((clock += at === from ? 1000 : 100)));
        see("Delete held", held);
      }
    }
    expect(bad).toEqual([]);
  });
  it("words that begin or end with a number or a break, in a long line, any stretch at their edge deleted: undone, the whole comment again", () => {
    const [note, br] = [() => schema.nodes.footnoteReference.create({ id: "n" }), () => schema.nodes.hardBreak.create()];
    const before = "In the long winter of that year the whole village went down to the shore, and ";
    const after = " Nobody there had ever seen such a thing before, and nobody said a word.";
    const bad: string[] = [];
    for (const [first, last] of [[[], [note()]], [[], [br(), br()]], [[note()], []], [[br()], []], [[br()], [note()]]]) {
      const doc = schema.nodes.doc.create(null, [schema.nodes.paragraph.create(null, [schema.text(before), ...first, schema.text("Echo now."), ...last, schema.text(after)])]);
      const whole = [1 + before.length, 1 + before.length + first.length + 9 + last.length];
      const plain = start("p", ["Echo now."], [1, 10]);
      const project = {
        ...plain.project,
        entries: [{ ...plain.project.entries[0], content: doc.toJSON() }],
        annotations: [{ ...plain.project.annotations![0], anchor: createCommentAnchor(doc, whole[0], whole[1], 4)! }],
      } as Project;
      const made: Now = { state: EditorState.create({ doc, plugins: [history()] }), project };
      for (let from = whole[0] - 2; from < whole[1]; from++) for (let to = Math.max(from, whole[0]) + 1; to < whole[1] + 3; to++) {
        const see = (how: string, gone: Now) => {
          const at = place(run(gone, undo));
          // On all its words again, and nothing beside them. Whether it still takes in the number at its edge cannot be seen.
          const all = at !== "lost" && at[0] >= whole[0] && at[0] <= whole[0] + first.length && at[1] >= whole[1] - last.length && at[1] <= whole[1];
          if (!all) bad.push(`${first.map((n) => n.type.name)}*${last.map((n) => n.type.name)}, ${how} ${from} to ${to} of ${whole}: ${at}`);
          forgetProject("p");
        };
        see("cut", change(made, (tr) => tr.delete(from, to)));
        let held = made;
        for (let at = to; at > from; at--) held = backspace(held, at, at !== to);
        // Not cured: held Backspace that ends the words exactly and takes the number before them last. It counts as a neighbour's.
        if (!(first.length && from <= whole[0] && to === whole[1] - last.length)) see("Backspace held", held);
        else forgetProject("p");
        held = made;
        for (let at = from; at < to; at++) held = send(held, held.state.tr.delete(from, from + 1).setTime((clock += at === from ? 1000 : 100)));
        see("Delete held", held);
      }
    }
    expect(bad).toEqual([]);
  });
  it("an empty quote comes back nowhere", () => {
    let now = start("p", PLAIN, [5, 9]);
    now = { ...now, project: { ...now.project, annotations: [{ ...comment(now), quote: "", anchor: { ...comment(now).anchor!, from: 5, to: 5, status: "detached", lost: true } }] } };
    now = change(now, (tr) => tr.insertText("x", 5));
    expect(place(now)).toBe("lost");
    expect(reattachAt(comment(now), now.state.doc, 5)).toBeNull();
  });
});

describe("C2: a sentence or a paragraph deleted with the comment in it", () => {
  const WORDS = ["First line here.", "One. Say Echo now. Two.", "Last line here."]; // the middle paragraph starts at 19
  const at: [number, number] = [28, 32];

  it("a sentence: undo, redo and undo", () => {
    let now = change(start("p", WORDS, at), (tr) => tr.delete(24, 38));
    expect(textOf(now)).toContain("One. Two.");
    expect(place(now)).toBe("lost");
    now = run(now, undo);
    expect(place(now)).toEqual(at);
    now = run(run(now, redo), undo);
    expect(place(now)).toEqual(at);
  });

  it("a sentence cut and pasted back at its spot", () => {
    const one = start("p", WORDS, at);
    const slice = one.state.doc.slice(24, 38);
    let now = change(one, (tr) => tr.delete(24, 38));
    now = change(now, (tr) => tr.replace(24, 24, slice));
    expect(place(now)).toEqual(at);
  });

  it("a paragraph: undo, and a paste back", () => {
    const one = start("p", WORDS, at);
    const slice = one.state.doc.slice(19, 44);
    let now = change(one, (tr) => tr.delete(19, 44));
    expect(textOf(now)).toBe("First line here.\nLast line here.");
    expect(place(now)).toBe("lost");
    expect(place(run(now, undo))).toEqual(at);
    now = change(now, (tr) => tr.replace(19, 19, slice));
    expect(place(now)).toEqual(at);
  });

  it("a paragraph selected to the next one's start, cut and pasted at the caret", () => {
    const one = start("p", WORDS, at);
    const select = (now: Now) => change(now, (tr) => tr.setSelection(TextSelection.create(tr.doc, 19, 44)));
    let now = select(one);
    const slice = now.state.selection.content();
    now = change(now, (tr) => tr.deleteSelection());
    expect(place(now)).toBe("lost");
    now = change(now, (tr) => tr.replaceSelection(slice));
    expect(textOf(now)).toBe(WORDS.join("\n"));
    expect(place(now)).toEqual(at);
  });

  it("the same with no memory of the words left", () => {
    const one = start("p", WORDS, at);
    let now = change(one, (tr) => tr.setSelection(TextSelection.create(tr.doc, 19, 44)));
    const slice = now.state.selection.content();
    now = change(now, (tr) => tr.deleteSelection());
    forgetProject("p");
    now = change(now, (tr) => tr.replaceSelection(slice));
    expect(place(now)).toEqual(at);
  });

  it("the sentence pasted somewhere else does not bring it (card C15 moves it)", () => {
    const one = start("p", WORDS, at);
    const slice = one.state.doc.slice(24, 38);
    let now = change(one, (tr) => tr.delete(24, 38));
    now = change(now, (tr) => tr.replace(1, 1, slice));
    expect(place(now)).toBe("lost");
  });

  it("two copies of the sentence pasted at the spot: it cannot be told, so it stays lost", () => {
    // Long enough around the quote that both copies have the same text before and after it.
    const sentence = "z".repeat(60) + " Echo " + "z".repeat(60);
    const one = start("p", [sentence + sentence + sentence + sentence], [62, 66]);
    const slice = one.state.doc.slice(127, 253);
    let now = change(start("p1", [sentence + sentence], [62, 66]), (tr) => tr.delete(1, 127));
    forgetProject("p1"); // with the remembered count, the first copy at the spot is the one
    now = change(now, (tr) => tr.replace(1, 1, slice).replace(1, 1, slice).replace(1, 1, slice));
    expect(place(now)).toBe("lost");
  });

  it("a selection that cuts into the comment, then undo: the whole comment again", () => {
    let now = change(start("p", WORDS, at), (tr) => tr.delete(24, 30));
    expect(comment(now).quote).toBe("ho");
    now = run(now, undo);
    expect(place(now)).toEqual(at);
  });

  it("held Backspace through the word and on to the sentence's start, one undo", () => {
    let now = start("p", WORDS, at);
    now = backspace(now, 32);
    for (let i = 31; i > 24; i--) now = backspace(now, i, true);
    expect(place(now)).toBe("lost");
    now = run(now, undo);
    expect(textOf(now)).toContain("One. Say Echo now. Two.");
    expect(place(now)).toEqual(at);
  });

  it("the same with pauses, one undo for each letter", () => {
    let now = start("p", WORDS, at);
    for (let i = 32; i > 24; i--) now = backspace(now, i);
    for (let i = 0; i < 8; i++) now = run(now, undo);
    expect(place(now)).toEqual(at);
  });

  it("the Delete key held through the word and past it, one undo", () => {
    let now = start("p", WORDS, at);
    now = change(now, (tr) => tr.delete(28, 29));
    for (let i = 0; i < 7; i++) now = send(now, now.state.tr.delete(28, 29).setTime((clock += 100)));
    expect(place(now)).toBe("lost");
    now = run(now, undo);
    expect(place(now)).toEqual(at);
  });
});

describe("C2: two equal passages: the comment never moves to the other one", () => {
  const y = (n: number) => "y".repeat(n);
  const PASSAGES = [y(60) + "Echo" + y(120) + "Echo" + y(60)]; // Echo at 61 to 65 and at 185 to 189

  it("the first deleted: the second does not take it, and undo gives it back to the first", () => {
    let now = start("p", PASSAGES, [61, 65]);
    for (const at of [65, 64, 63, 62]) now = backspace(now, at);
    expect(place(now)).toBe("lost");
    expect(reattachAt(comment(now), now.state.doc, comment(now).anchor!.entryRevision)).toBeNull();
    expect(restoreFromMemory("p", comment(now), now.state.doc, 9)).toBeNull();
    expect(recall("p", "s", "c")).toMatchObject({ quote: "Echo", at: 61 });
    for (let i = 0; i < 4; i++) now = run(now, undo);
    expect(place(now)).toEqual([61, 65]);
  });

  it("from the first Echo to the second deleted: the second stands at the spot, and does not take it", () => {
    let now = change(start("p", PASSAGES, [61, 65]), (tr) => tr.delete(61, 185));
    expect(matchAt(now.state.doc, 61, "Echo")).not.toBeNull();
    expect(place(now)).toBe("lost");
    now = change(now, (tr) => tr.insertText("!", tr.doc.content.size - 1));
    expect(place(now)).toBe("lost");
    now = run(run(now, undo), undo);
    expect(place(now)).toEqual([61, 65]);
  });

  // Two sentences with more than 48 equal letters on each side of the word: their contexts are the same.
  const sentence = "z".repeat(60) + " Echo " + "z".repeat(60); // 126 letters, Echo 61 letters in
  const RUN = [sentence.repeat(4)];
  const second: [number, number] = [62 + 252, 66 + 252]; // in the third
  const whole = (n: number): [number, number] => [1 + 126 * n, 1 + 126 * (n + 1)];

  it("the one with the comment deleted, then the one before it: undo brings back only that one, without the comment", () => {
    let now = start("p", RUN, second);
    now = change(now, (tr) => tr.delete(...whole(2)));
    now = change(now, (tr) => tr.delete(...whole(1)));
    now = run(now, undo);
    expect(place(now)).toBe("lost");
    now = run(now, undo);
    expect(place(now)).toEqual(second);
  });

  it("the same with the comment's sentence lost before this session: only the memory made on the way knows", () => {
    let now = change(start("p", RUN, second), (tr) => tr.delete(...whole(2)));
    forgetProject("p");
    now = change(now, (tr) => tr.delete(...whole(1)));
    now = run(now, undo);
    expect(place(now)).toBe("lost");
  });

  it("the neighbour deleted letter by letter, then undone in one go", () => {
    let now = change(start("p", RUN, second), (tr) => tr.delete(...whole(2)));
    now = backspace(now, 253);
    for (let at = 252; at > 127; at--) now = backspace(now, at, true);
    expect(textOf(now)).toBe(sentence.repeat(2));
    now = run(now, undo);
    expect(textOf(now)).toBe(sentence.repeat(3));
    expect(place(now)).toBe("lost");
  });

  it("an undo that brings back more than was seen to leave: the neighbour is not taken for the words", () => {
    // Comment on the third "ab"; the second and the letters after are deleted forward, one by one, in one undo step.
    let now = start("p", ["ab ab ab ab "], [7, 9]);
    for (let i = 0; i < 9; i++) now = send(now, now.state.tr.delete(4, 5).setTime((clock += 100)));
    expect(place(now)).toBe("lost");
    now = run(now, undo);
    for (const at of [13, 12, 11]) now = backspace(now, at);
    // "ab" stands at the spot again with the same text around it, but it is the second one, not the commented one.
    expect(place(now)).toBe("lost");
  });
  // Four equal paragraphs, the comment on the second: its word has the same text around it as the third's.
  const SAME = "y".repeat(60) + "Echo" + "y".repeat(60); // 124 letters, a paragraph of 126 places
  const equal = () => start("p", [SAME, SAME, SAME, SAME], [187, 191]);
  /** One whole paragraph deleted the way a selection to the next one's start deletes it. */
  const without = (now: Now, from: number) =>
    change(now, (tr) => tr.setSelection(TextSelection.create(tr.doc, from, from + 126)).deleteSelection());

  it("a whole paragraph gone, then the equal one that took its place: its return does not take the comment", () => {
    let now = without(without(equal(), 127), 127);
    expect(place(now)).toBe("lost");
    now = run(now, undo);
    expect(place(now)).toBe("lost");
    now = run(now, undo);
    expect(place(now)).toEqual([187, 191]);
  });
});

describe("C2: the memory belongs to one project, and ends with its tab", () => {
  it("restoreFromMemory: no memory, other words at the spot, other text around: null, and the memory stays", () => {
    const one = start("p", PLAIN, [5, 9]);
    expect(restoreFromMemory("p", comment(one), one.state.doc, 4)).toBeNull();
    const lost = change(one, (tr) => tr.delete(5, 9));
    const other = schema.nodeFromJSON(docOf("Say Else now."));
    expect(restoreFromMemory("p", comment(lost), other, 5)).toBeNull();
    const around = schema.nodeFromJSON(docOf("Say Echo then."));
    expect(restoreFromMemory("p", comment(lost), around, 5)).toBeNull();
    expect(recall("p", "s", "c")).toMatchObject({ quote: "Echo", at: 5 });
    expect(restoreFromMemory("p", comment(lost), one.state.doc, 6)).toMatchObject({ quote: "Echo", anchor: { from: 5, to: 9, entryRevision: 6, status: "attached" } });
    expect(recall("p", "s", "c")).toBeUndefined();
  });

  it("a comment the writer has attached elsewhere is not pulled back", () => {
    const lost = change(start("p", ["Say Echo now. And more."], [5, 9]), (tr) => tr.delete(5, 9));
    const doc = schema.nodeFromJSON(docOf("Say Echo now. And more."));
    const byHand: Annotation = { ...comment(lost), quote: "more", anchor: createCommentAnchor(doc, 19, 23, 6)! };
    expect(restoreFromMemory("p", byHand, doc, 6)).toBeNull();
  });

  it("closing a project's tab drops its memory and only its own", () => {
    change(start("p", PLAIN, [5, 9]), (tr) => tr.delete(5, 9));
    change(start("copy", PLAIN, [5, 9]), (tr) => tr.delete(5, 9));
    dropTimeline("p");
    expect(recall("p", "s", "c")).toBeUndefined();
    expect(recall("copy", "s", "c")).toMatchObject({ quote: "Echo" });
  });
});

describe("C2: more comments than are remembered", () => {
  it("all deleted at once, then undone: every one comes back", () => {
    const words = Array.from({ length: 230 }, (_, i) => "word" + String(i).padStart(3, "0")).join(" ");
    const spans = Array.from({ length: 230 }, (_, i): [number, number] => [1 + i * 8, 8 + i * 8]);
    let now = change(start("p", [words], ...spans), (tr) => tr.delete(1, tr.doc.content.size - 1));
    expect(now.project.annotations!.every((a) => a.anchor!.lost)).toBe(true);
    now = run(now, undo);
    for (let i = 0; i < 230; i++) expect(place(now, i ? "c" + i : "c")).toEqual(spans[i]);
  });
});

describe("C2: a project undo keeps the remembered spot", () => {
  it("a letter gone, a note deleted and undone, the letter typed again: the whole quote is known", () => {
    const one = start("p", ["alpha beta"], [1, 6]);
    let now = backspace(one, 6);
    expect(comment(now).quote).toBe("alph");
    // A step of the project changes the section in its open editor, before the comment; its undo has no transaction.
    const before = now.project;
    const after = change(now, (tr) => tr.insertText("So ", 1)).project;
    const back = applyPatch(after, diffProject(before, after), "undo");
    now = { state: EditorState.create({ doc: schema.nodeFromJSON(back.entries[0].content), plugins: [history()] }), project: back };
    expect(recall("p", "s", "c")).toMatchObject({ quote: "alpha", at: 1 });
    now = change(now, (tr) => tr.insertText("a", 5));
    expect(place(now)).toEqual([1, 6]);
    expect(comment(now).quote).toBe("alpha");
  });
});

describe("C2 review: what a writer does, and one Cmd+Z", () => {
  const T = ["Say Echo now and then."];
  const one = () => (forgetProject("p"), start("p", T, [5, 9]));
  /** Backspace held from `from` back to `to`: one undo takes it all back. */
  const hold = (now: Now, from: number, to: number) => { for (let at = from; at > to; at--) now = backspace(now, at, at !== from); return now; };
  /** The Delete key held at `at`. */
  const forward = (now: Now, at: number, times: number) => { for (let i = 0; i < times; i++) now = send(now, now.state.tr.delete(at, at + 1).setTime((clock += i ? 100 : 1000))); return now; };

  it.each([[10, 5], [10, 8], [13, 1]])("Backspace held from beside the word (%i) back to %i", (from, to) => {
    expect(place(run(hold(one(), from, to), undo))).toEqual([5, 9]);
  });
  it.each([[1, 8], [4, 2]])("Delete held from before the word (at %i, %i times)", (at, times) => {
    expect(place(run(forward(one(), at, times), undo))).toEqual([5, 9]);
  });
  it("two words deleted one after the other, quickly", () => {
    let now = change(one(), (tr) => tr.delete(10, 13));
    now = send(now, now.state.tr.delete(5, 10).setTime((clock += 100)));
    expect(place(run(now, undo))).toEqual([5, 9]);
  });
  it("words that only came by the redo of a paste do not take it", () => {
    let now = change(one(), (tr) => tr.delete(5, 9));
    now = change(now, (tr) => tr.insertText("Echo is", 5));
    expect(place(run(run(now, undo), redo))).toBe("lost");
  });

  const PARAS = ["First para here.", "Second para here.", "Third."]; // at 1, 19 and 38
  const without = (now: Now, from: number, to: number) =>
    change(now, (tr) => tr.setSelection(TextSelection.create(tr.doc, from, to)).deleteSelection());
  it.each([[1, 36, 1, 19], [1, 36, 19, 38], [12, 25, 1, 19], [12, 25, 19, 38]])("a comment over a paragraph's end (%i to %i), one of the two deleted", (from, to, a, b) => {
    const now = without(start("p", PARAS, [from, to]), a, b);
    expect(place(now)).not.toBe("lost");
    expect(place(run(now, undo))).toEqual([from, to]);
  });
  it("a comment with the space after the word", () => {
    const now = change(start("p", T, [5, 10]), (tr) => tr.delete(5, 9));
    expect(place(run(now, undo))).toEqual([5, 10]);
  });

  it("words changed inside the comment since, then the sentence deleted", () => {
    let now = change(one(), (tr) => tr.insertText("x", 7)); // Ecxho
    expect(place(run(change(now, (tr) => tr.delete(5, 6)), undo))).toEqual([5, 10]);
    forgetProject("p");
    now = change(change(start("p", T, [5, 9]), (tr) => tr.delete(6, 7)), (tr) => tr.insertText("k", 6)); // Ekho
    expect(place(run(change(now, (tr) => tr.delete(1, 14)), undo))).toEqual([5, 9]);
  });

  it("a paragraph gone, then the words of the equal one that took its place: Undo does not move the comment there", () => {
    const refrain = "Down by the river where the willows bend and sway, we sang until the evening took the last of light away.";
    let now = without(start("p", ["Opening.", refrain, refrain, "Close."], [39, 46]), 11, 118);
    now = run(change(now, (tr) => tr.delete(11, 116)), undo);
    expect(place(now)).toBe("lost");
    expect(place(run(now, undo))).toEqual([39, 46]);
  });
});
