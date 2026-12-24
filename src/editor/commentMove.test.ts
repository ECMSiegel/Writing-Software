import { afterEach, describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { Slice } from "@tiptap/pm/model";
import { redo, undo } from "@tiptap/pm/history";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";
import type { AppContext } from "../actions/context";
import { newProject, type Project } from "../model";
import { reattachComment } from "../organization/commentOps";
import { createCommentAnchor, withCommentRevisions } from "./commentAnchors";
import { forget, recall } from "./commentMemory";
import { moveComments } from "./commentMove";
import { documentExtensions } from "./extensions";
import { part as movePart } from "./live/commentMove";
import { part as pastePart } from "./live/paste";
import { composeHeld } from "./mountRepair";
import { passRiders, ridersOn } from "./projectRider";
import type { SectionPorts } from "./useSectionEditor";

const text = (words: string) => ({ type: "text", text: words });
const para = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const p = (words = "") => (words ? para(text(words)) : { type: "paragraph" });
const mark = { type: "footnoteReference", attrs: { id: "n1" } };
const cell = (words: string): JSONContent => ({ type: "tableCell", content: [p(words)] });
const table = (...rows: string[][]): JSONContent => ({ type: "table", content: rows.map((words) => ({ type: "tableRow", content: words.map(cell) })) });
/** The table of tables.test.ts where no cells can be pasted at H0, beside a cell that spans 49 rows. */
const stuckFirst = table(["F0", "F1", "F2"], ["f0", "f1", "f2"]);
const stuck: JSONContent = { type: "table", content: [
  { type: "tableRow", content: [{ type: "tableHeader", content: [p("H0")] }, { type: "tableHeader", attrs: { rowspan: 49 }, content: [p("H1")] }] },
  ...Array.from({ length: 48 }, (_, i) => ({ type: "tableRow", content: [cell(`r${i + 1}`)] })),
  { type: "tableRow", content: [cell("L0"), cell("L1")] },
] };

const open: Editor[] = [];
afterEach(() => { for (const e of open.splice(0)) e.destroy(); });

type Section = { id: string; editor: Editor; sent: Transaction[] };
/** Sections of one project, each with its editor, written as writerBridge and useProjectMutation write them. */
function make(...sections: JSONContent[][]) {
  const base = newProject("T");
  const entries = sections.map((content, i) => ({ ...base.entries[0], id: `s${i}`, content: { type: "doc", content } }));
  const project = { current: { ...base, entries, order: entries.map((e) => e.id), annotations: [] } as Project };
  const made = entries.map((entry): Section => {
    const sent: Transaction[] = [];
    const ports = () => ({
      itemRef: { current: project.current.entries.find((e) => e.id === entry.id)! },
      actionCtxRef: { current: { project: project.current, notify: () => {} } as unknown as AppContext },
    }) as SectionPorts;
    const editor = new Editor({
      element: null,
      content: entry.content,
      extensions: [...documentExtensions(), pastePart.build(ports)!, ...[movePart.build(ports) ?? []].flat()],
      onUpdate: ({ editor, transaction, appendedTransactions }) => {
        passRiders(transaction, appendedTransactions, transaction);
        sent.push(transaction);
        const before = project.current;
        const next = ridersOn(transaction).reduce((all, rider) => rider.apply(all),
          { ...before, entries: before.entries.map((e) => (e.id === entry.id ? { ...e, content: editor.getJSON() } : e)) });
        project.current = withCommentRevisions(before, next, { entryId: entry.id, transaction });
      },
    });
    editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
    // What is in the editor is what is saved: the schema's defaults written out.
    project.current.entries.find((e) => e.id === entry.id)!.content = editor.getJSON();
    open.push(editor);
    return { id: entry.id, editor, sent };
  });
  return { project, sections: made };
}

/** The position `words` start at, the `nth` time they stand in one piece. */
function find(editor: Editor, words: string, nth = 0) {
  const found: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (let at = node.text!.indexOf(words); at >= 0; at = node.text!.indexOf(words, at + 1)) found.push(pos + at);
  });
  return found[nth];
}
const select = (s: Section, from: number, to = from) => s.editor.view.dispatch(s.editor.state.tr.setSelection(TextSelection.create(s.editor.state.doc, from, to)));
const selectWords = (s: Section, words: string, nth = 0) => select(s, find(s.editor, words, nth), find(s.editor, words, nth) + words.length);
const caret = (s: Section, words: string, offset = words.length, nth = 0) => select(s, find(s.editor, words, nth) + offset);

function comment(project: { current: Project }, s: Section, id: string, from: number, to: number) {
  const doc = s.editor.state.doc;
  project.current = { ...project.current, annotations: [...project.current.annotations!,
    { id, entryId: s.id, quote: doc.textBetween(from, to, "\n"), text: id, resolved: false, createdAt: "", kind: "comment", anchor: createCommentAnchor(doc, from, to, project.current.entries.find((e) => e.id === s.id)!.contentRevision ?? 0)! }] };
}
const commentOn = (project: { current: Project }, s: Section, id: string, words: string, nth = 0) =>
  comment(project, s, id, find(s.editor, words, nth), find(s.editor, words, nth) + words.length);

/** Where each comment stands: "a: Echo in s1 at 9", or "a: lost in s0". */
const where = (project: { current: Project }, sections: Section[]) => project.current.annotations!.map((a) => {
  if (a.anchor!.status !== "attached") return `${a.id}: ${a.anchor!.lost ? "lost" : a.anchor!.status} in ${a.entryId}`;
  const s = sections.find((s) => s.id === a.entryId)!;
  const stamp = project.current.entries.find((e) => e.id === a.entryId)!.contentRevision ?? 0;
  const words = s.editor.state.doc.textBetween(a.anchor!.from, a.anchor!.to, "\n");
  return `${a.id}: ${words === a.quote && a.anchor!.entryRevision === stamp ? words : "WRONG"} in ${a.entryId} at ${a.anchor!.from}`;
});

const eventOn = (s: Section, type: "cut" | "copy") => {
  for (const plugin of s.editor.state.plugins) plugin.props.handleDOMEvents?.[type]?.call(plugin, { state: s.editor.state } as EditorView, {} as ClipboardEvent);
};
/** Cut as ProseMirror does it: the handlers, then the selection goes. Answers with what is on the clipboard. */
function cut(s: Section) {
  const clip = s.editor.state.selection.content().toJSON();
  eventOn(s, "cut");
  s.editor.view.dispatch(s.editor.state.tr.deleteSelection().setMeta("uiEvent", "cut"));
  return clip;
}
/** Paste as ProseMirror does it (input.ts): the event, then the handlePaste plugins, then its own replace. */
function paste(s: Section, clip: unknown) {
  const slice = Slice.fromJSON(s.editor.schema, clip as never);
  const event = { clipboardData: { getData: () => "" }, preventDefault: () => {} } as unknown as ClipboardEvent;
  const view = { get state() { return s.editor.state; }, dispatch: (tr: Transaction) => s.editor.view.dispatch(tr) } as unknown as EditorView;
  const plugins = s.editor.state.plugins;
  for (const plugin of plugins) if (plugin.props.handleDOMEvents?.paste?.call(plugin, view, event)) return;
  for (const plugin of plugins) if (plugin.props.handlePaste?.call(plugin, view, event, slice)) return;
  const single = !slice.openStart && !slice.openEnd && slice.content.childCount === 1 ? slice.content.firstChild : null;
  const tr = single ? s.editor.state.tr.replaceSelectionWith(single, false) : s.editor.state.tr.replaceSelection(slice);
  view.dispatch(tr.setMeta("paste", true).setMeta("uiEvent", "paste"));
}
/** "Attach to selection", as the comment's card does it. */
function attach(project: { current: Project }, s: Section, id: string, words: string) {
  const p = project.current, from = find(s.editor, words), doc = s.editor.state.doc;
  forget(p.id, p.annotations!.find((a) => a.id === id)!.entryId, id);
  const anchor = createCommentAnchor(doc, from, from + words.length, p.entries.find((e) => e.id === s.id)!.contentRevision ?? 0)!;
  project.current = reattachComment(p, id, s.id, words, anchor);
}
const remove = (s: Section, words: string) => {
  selectWords(s, words);
  s.editor.view.dispatch(s.editor.state.tr.deleteSelection());
};
const over = () => new Promise<void>((done) => queueMicrotask(done));

describe("moveComments", () => {
  /** Two sections, comments a and b on Echo and now in the first, both lost by deleting the line. */
  function lost() {
    const made = make([p("Say Echo now.")], [p("Echo now.")]);
    const [one] = made.sections;
    commentOn(made.project, one, "a", "Echo");
    commentOn(made.project, one, "b", "now");
    select(one, 1, 14);
    one.editor.view.dispatch(one.editor.state.tr.deleteSelection());
    return made;
  }
  const ECHO = { id: "a", entryId: "s0", quote: "Echo", prefix: "Say ", suffix: " now." };
  const NOW = { id: "b", entryId: "s0", quote: "now", prefix: "Say Echo ", suffix: "." };
  const move = (p: Project, schema: Editor["schema"]) => moveComments(p, "s1", [{ ...ECHO, from: 1, to: 5 }, { ...NOW, from: 6, to: 9 }], schema);

  it("moves a lost comment to the section, stamped for the write that brings it there", () => {
    const { project, sections } = lost();
    const moved = move(project.current, sections[1].editor.schema);
    expect(moved.annotations![0]).toMatchObject({ entryId: "s1", quote: "Echo", anchor: { from: 1, to: 5, status: "attached", entryRevision: 1 } });
    expect("lost" in moved.annotations![0].anchor!).toBe(false);
  });

  it("leaves an attached one alone, and moves only the one still lost", () => {
    const { project, sections } = lost();
    const attached = { ...project.current, annotations: [project.current.annotations![0], { ...project.current.annotations![1], anchor: { ...project.current.annotations![1].anchor!, status: "attached" as const, lost: undefined } }] };
    const moved = move(attached, sections[1].editor.schema);
    expect(moved.annotations!.map((a) => a.entryId)).toEqual(["s1", "s0"]);
    expect(moved.annotations![1]).toBe(attached.annotations[1]);
  });

  it("moves nothing where the words are not the quote, or past the end", () => {
    const { project, sections } = lost();
    const schema = sections[1].editor.schema;
    expect(moveComments(project.current, "s1", [{ ...ECHO, from: 2, to: 6 }, { ...NOW, from: 60, to: 63 }], schema)).toBe(project.current);
  });
});

describe("a cut and paste", () => {
  it("moves the comment with its words, and it stays there through the next edit", () => {
    const { project, sections } = make([p("Say Echo now.")], [p("Here: ")]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    selectWords(one, "Say Echo now.");
    const clip = cut(one);
    expect(where(project, sections)).toEqual(["a: lost in s0"]);
    caret(two, "Here: ");
    paste(two, clip);
    expect(where(project, sections)).toEqual(["a: Echo in s1 at 11"]);
    select(two, 1);
    two.editor.view.dispatch(two.editor.state.tr.insertText("So. "));
    expect(where(project, sections)).toEqual(["a: Echo in s1 at 15"]);
  });

  it("is one step for the project, and typing puts no rider on it", () => {
    const { project, sections } = make([p("Say Echo now.")], [p()]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    selectWords(one, "Say Echo now.");
    const clip = cut(one);
    two.editor.view.dispatch(two.editor.state.tr.insertText("typed "));
    expect(ridersOn(two.sent.at(-1)!)).toEqual([]);
    paste(two, clip);
    expect(ridersOn(two.sent.at(-1)!).map((r) => r.label)).toEqual(["Paste"]);
  });

  it("moves two comments, over two paragraphs, and leaves one only partly cut with what it keeps", () => {
    const { project, sections } = make([p("Alpha Bravo"), p("Charlie Delta"), p("Echo")], [p()]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Bravo");
    comment(project, one, "b", find(one.editor, "Bravo") + 2, find(one.editor, "Charlie") + 3);
    commentOn(project, one, "c", "Delta");
    select(one, find(one.editor, "Bravo"), find(one.editor, "Charlie") + "Charlie D".length);
    paste(two, cut(one));
    expect(where(project, sections)).toEqual(["a: Bravo in s1 at 1", "b: avo\nCha in s1 at 3", "c: elta in s0 at 7"]);
  });

  it("follows a comment with a footnote mark among its words", () => {
    const { project, sections } = make([para(text("Say Echo"), mark, text(" now."))], [p("Here: ")]);
    const [one, two] = sections;
    comment(project, one, "a", 5, find(one.editor, " now.") + 4);
    select(one, 1, one.editor.state.doc.content.size - 1);
    const clip = cut(one);
    caret(two, "Here: ");
    paste(two, clip);
    expect(where(project, sections)).toEqual(["a: Echo now in s1 at 11"]);
  });

  it("of the same words twice moves the comment of the cut ones only", () => {
    const { project, sections } = make([p("Say Echo now."), p("Say Echo now.")], [p()]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    commentOn(project, one, "b", "Echo", 1);
    select(one, find(one.editor, "Say", 1), find(one.editor, "Say", 1) + 13);
    one.editor.view.dispatch(one.editor.state.tr.deleteSelection());
    selectWords(one, "Say Echo now.");
    paste(two, cut(one));
    expect(where(project, sections)).toEqual(["a: Echo in s1 at 5", "b: lost in s0"]);
  });

  it("is used once: a second paste takes nothing", () => {
    const { project, sections } = make([p("Say Echo now.")], [p(), p()]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    selectWords(one, "Echo");
    const clip = cut(one);
    select(two, 1);
    paste(two, clip);
    select(two, two.editor.state.doc.content.size - 1);
    paste(two, clip);
    expect(where(project, sections)).toEqual(["a: Echo in s1 at 1"]);
    expect(ridersOn(two.sent.at(-1)!)).toEqual([]);
  });

  // Gate 2, finding 4. "Echo" too: the very words of the cut, chosen in another place.
  for (const chosen of ["other", "Echo"])
    for (const first of [true, false])
      it(`leaves a comment alone that was attached to “${chosen}” by hand ${first ? "after a first paste" : "before any paste"} and lost there`, () => {
        const { project, sections } = make([p("Say Echo now.")], [p(`First here, ${chosen} here.`)]);
        const [one, two] = sections;
        commentOn(project, one, "a", "Echo");
        selectWords(one, "Echo");
        const clip = cut(one);
        if (first) {
          caret(two, "First ");
          paste(two, clip);
          expect(where(project, sections)).toEqual(["a: Echo in s1 at 7"]);
          remove(two, "Echo");
        }
        attach(project, two, "a", chosen);
        remove(two, chosen);
        const lost = project.current.annotations;
        expect(lost![0]).toMatchObject({ entryId: "s1", quote: chosen, anchor: { lost: true } });
        select(one, one.editor.state.doc.content.size - 1);
        paste(one, clip);
        expect(project.current.annotations![0]).toMatchObject({ entryId: "s1", quote: chosen, anchor: { lost: true } });
      });

  it("used, and its words deleted where they were pasted: the next paste takes nothing", () => {
    const { project, sections } = make([p("Say Echo now.")], [p("First here.")]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    selectWords(one, "Echo");
    const clip = cut(one);
    caret(two, "First ");
    paste(two, clip);
    remove(two, "Echo");
    select(one, one.editor.state.doc.content.size - 1);
    paste(one, clip);
    expect(where(project, sections)).toEqual(["a: lost in s1"]);
  });

  it("attached by hand after the cut, and that taken back: the paste still moves it", () => {
    const { project, sections } = make([p("Say Echo now.")], [p("First here, other here.")]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    selectWords(one, "Echo");
    const clip = cut(one);
    const lost = project.current;
    attach(project, two, "a", "other");
    project.current = lost; // Undo of the attaching puts the record back
    caret(two, "First ");
    paste(two, clip);
    expect(where(project, sections)).toEqual(["a: Echo in s1 at 7"]);
  });

  it("waits for the very words: other words first leave the comment lost and the cut unused", () => {
    const { project, sections } = make([p("Say Echo now.")], [p(), p()]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    selectWords(one, "Echo");
    const clip = cut(one);
    select(two, 1);
    paste(two, { content: [{ type: "text", text: "Echoes" }] });
    expect(where(project, sections)).toEqual(["a: lost in s0"]);
    select(two, two.editor.state.doc.content.size - 1);
    paste(two, clip);
    expect(where(project, sections)).toEqual(["a: Echo in s1 at 9"]);
  });

  it("after a copy moves nothing", () => {
    const { project, sections } = make([p("Say Echo now.")], [p()]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    selectWords(one, "Echo");
    const clip = cut(one);
    selectWords(one, "now");
    eventOn(one, "copy");
    paste(two, clip);
    expect(where(project, sections)).toEqual(["a: lost in s0"]);
  });

  it("still moves it after the cut was undone and redone", () => {
    const { project, sections } = make([p("Say Echo now.")], [p()]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    selectWords(one, "Echo");
    const clip = cut(one);
    undo(one.editor.state, one.editor.view.dispatch.bind(one.editor.view));
    expect(where(project, sections)).toEqual(["a: Echo in s0 at 5"]);
    redo(one.editor.state, one.editor.view.dispatch.bind(one.editor.view));
    paste(two, clip);
    expect(where(project, sections)).toEqual(["a: Echo in s1 at 1"]);
  });

  it("of cells takes the comment into another table, though the paste says nothing of being one", () => {
    const { project, sections } = make([table(["one Echo", "two"]), p()], [table(["x", "y"]), p()]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    const doc = one.editor.state.doc;
    const [first, second] = [find(one.editor, "one Echo") - 2, find(one.editor, "two") - 2];
    one.editor.view.dispatch(one.editor.state.tr.setSelection(CellSelection.create(doc, first, second)));
    const clip = cut(one);
    caret(two, "x", 0);
    paste(two, clip);
    expect(two.sent.at(-1)!.getMeta("uiEvent")).toBeUndefined();
    expect(two.editor.state.doc.textContent).toBe("one Echotwo");
    expect(where(project, sections)).toEqual(["a: Echo in s1 at 8"]);
  });

  it("a table refuses leaves the comment lost and the cut unused", async () => {
    const { project, sections } = make([table(["one Echo", "two"], ["three", "four"]), p()], [stuckFirst, stuck, p()]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    const cells = [find(one.editor, "one Echo") - 2, find(one.editor, "four") - 2] as const;
    one.editor.view.dispatch(one.editor.state.tr.setSelection(CellSelection.create(one.editor.state.doc, ...cells)));
    const clip = cut(one);
    const before = two.editor.state.doc;
    caret(two, "H0", 1);
    paste(two, { content: [{ type: "table", content: (clip as { content: unknown[] }).content }] });
    await over();
    expect(two.editor.state.doc.eq(before)).toBe(true);
    expect(where(project, sections)).toEqual(["a: lost in s0"]);
    select(two, two.editor.state.doc.content.size - 1);
    paste(two, clip);
    expect(where(project, sections)[0]).toMatch(/^a: Echo in s1/);
  });

  it("under a held repair: the rider is on the composed change, and the comment lands behind what the repair added", () => {
    const { project, sections } = make([p("Say Echo now.")], [p("Here: ")]);
    const [one, two] = sections;
    commentOn(project, one, "a", "Echo");
    selectWords(one, "Say Echo now.");
    const clip = cut(one);
    // A repair the editor holds unwritten: its page already has it, the saved text has not.
    const saved = two.editor.state.doc;
    const repair = EditorState.create({ doc: saved }).tr.insert(0, two.editor.schema.nodeFromJSON(p("Repair.")));
    two.editor.view.updateState(EditorState.create({ doc: repair.doc, plugins: two.editor.state.plugins }));
    const before = project.current;
    caret(two, "Here: ");
    two.editor.off("update"); // written by hand below, as useSectionEditor writes a held edit
    let root: Transaction | null = null;
    two.editor.on("transaction", ({ transaction }) => { if (transaction.docChanged) root = transaction; });
    paste(two, clip);
    const sent = composeHeld([repair], [root!], two.editor.state.doc);
    passRiders(root!, [], sent);
    const next = ridersOn(sent).reduce((all, rider) => rider.apply(all),
      { ...before, entries: before.entries.map((e) => (e.id === "s1" ? { ...e, content: two.editor.getJSON() } : e)) });
    expect(sent.before.eq(saved)).toBe(true);
    project.current = withCommentRevisions(before, next, { entryId: "s1", transaction: sent });
    expect(where(project, sections)).toEqual([`a: Echo in s1 at ${find(two.editor, "Echo")}`]);
    expect(find(two.editor, "Echo")).toBe(20);
  });

  for (const [name, there] of [["another section", 1], ["the same section", 0]] as const)
    it(`into ${name}: the comment's letters deleted there come back with Undo`, () => {
      const { project, sections } = make([p("Say Echo now."), p("And more: ")], [p("Here: ")]);
      const [one] = sections, two = sections[there];
      commentOn(project, one, "a", "Echo");
      selectWords(one, "Echo now");
      const clip = cut(one);
      caret(two, there ? "Here: " : "And more: ");
      paste(two, clip);
      const at = find(two.editor, "Echo");
      expect(where(project, sections)).toEqual([`a: Echo in s${there} at ${at}`]);
      // In the same section the memory of the old place is still there: Undo of the cut needs it.
      if (!there) expect(recall(project.current.id, two.id, "a")?.at).toBeLessThan(at);
      two.editor.view.dispatch(two.editor.state.tr.setTime(Date.now() + 1000).delete(at, at + 4));
      expect(where(project, sections)).toEqual([`a: lost in s${there}`]);
      expect(recall(project.current.id, two.id, "a")?.at).toBe(at); // of the new place now
      undo(two.editor.state, two.editor.view.dispatch.bind(two.editor.view));
      expect(where(project, sections)).toEqual([`a: Echo in s${there} at ${at}`]);
    });
});

it("moved within its section, then the old place is deleted around: Undo all the way brings it back", () => {
  const { project, sections } = make([p("One two say Echo now three four."), p("End: ")]);
  const [one] = sections, later = (n: number) => one.editor.state.tr.setTime(Date.now() + n * 1000);
  const press = () => undo(one.editor.state, one.editor.view.dispatch.bind(one.editor.view));
  commentOn(project, one, "a", "Echo");
  const start = where(project, sections);
  select(one, find(one.editor, "say"), find(one.editor, "three"));
  const clip = cut(one);
  caret(one, "End: ");
  paste(one, clip);
  const old = find(one.editor, "three");
  select(one, old - 4, old + 3);
  one.editor.view.dispatch(later(10).deleteSelection());
  press(); // the deletion
  press(); // the paste
  press(); // the cut
  expect(where(project, sections)).toEqual(start);
});
