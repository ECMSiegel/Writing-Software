import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { undoDepth } from "@tiptap/pm/history";
import { documentExtensions } from "../editor/extensions";
import { passRiders, ridersOn } from "../editor/projectRider";
import { heldRepair, holdOnMount } from "../editor/mountRepair";
import { createCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { entry, jsonDepthOk, newProject, validateProject, type Project } from "../model";
import { useFragmentActions } from "./useFragmentActions";

// No screen here: the hook's one piece of state is for the sidebar's slide-in.
vi.mock("react", async (actual) => ({ ...(await actual<typeof import("react")>()), useState: () => [undefined, () => {}] }));

const editors: Editor[] = [];
afterEach(() => { for (const e of editors.splice(0)) e.destroy(); });

const para = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
/** A bullet list `levels` deep: one item a level, "start" above the inner list, "bottom" alone in the deepest. */
const list = (levels: number): JSONContent => ({
  type: "bulletList",
  content: [{ type: "listItem", content: levels > 1 ? [para("start"), list(levels - 1)] : [para("bottom")] }],
});
const deep = (levels: number): JSONContent => ({ type: "doc", content: [list(levels), para("end")] });

/** A section with a 21-level list and a fragment with an 11-level one; the caret after `words` of the section. */
function setUp(words: (text: string) => boolean, offset: number) {
  const base = newProject("T");
  const section = { ...base.entries[0], content: deep(21) };
  const fragment = { ...entry("fragment", "F"), content: deep(11) };
  const project: Project = { ...base, entries: [section, fragment] };
  validateProject(project);
  const changed: unknown[] = [];
  const editor = new Editor({
    element: null,
    content: section.content,
    extensions: [...documentExtensions()],
    onTransaction: ({ transaction }) => {
      if (transaction.docChanged || ridersOn(transaction).length) changed.push(transaction);
    },
  });
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  editors.push(editor);
  let at = 0;
  editor.state.doc.descendants((node, pos) => { if (node.isText && words(node.text!)) at = pos; });
  editor.commands.setTextSelection(at + offset);
  const said: string[] = [];
  const { insertFragment } = useFragmentActions({
    mutate: () => { throw new Error("the project must not be written around the editor"); },
    current: { current: project }, editorFor: () => editor, active: section.id,
    setNotice: (text) => said.push(text), notifyUndo: () => {}, pointerInput: { current: false },
  });
  return { editor, said, changed, insert: () => insertFragment(fragment) };
}

describe("Insert at cursor", () => {
  it("refuses a fragment that would nest the section deeper than it can be saved, before anything changes", () => {
    const { editor, said, changed, insert } = setUp((text) => text === "bottom", "bot".length);
    const before = editor.state.doc;
    insert();
    expect(jsonDepthOk(editor.state.doc.toJSON())).toBe(true);
    expect(editor.state.doc.eq(before)).toBe(true);
    expect(changed).toEqual([]);
    expect(undoDepth(editor.state)).toBe(0);
    expect(said).toEqual(["Nothing was pasted: here it would nest lists or tables deeper than a section can be saved."]);
  });

  it("takes the same fragment where it can be saved", () => {
    const { editor, said, changed, insert } = setUp((text) => text === "end", 3);
    insert();
    expect(changed).toHaveLength(1);
    expect(undoDepth(editor.state)).toBe(1);
    expect(said).toEqual(["Fragment inserted. The original remains in Fragments."]);
  });
});

describe("a fragment's notes", () => {
  const cited = (id: string): JSONContent => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Passage" }, { type: "footnoteReference", attrs: { id } }] }] });
  const marksIn = (node: JSONContent): string[] => [...(node.type === "footnoteReference" ? [node.attrs!.id as string] : []), ...(node.content ?? []).flatMap(marksIn)];

  /** A project with one empty section and a fragment that cites a source; `open`: the section is on the page. */
  function start(open: boolean) {
    const base = newProject("T");
    const section = base.entries[0];
    const fragment = { ...entry("fragment", "F"), content: cited("n") };
    const current: { current: Project | null } = { current: {
      ...base, entries: [section, fragment],
      research: { sources: [{ id: "s", kind: "book", title: "Birds", authors: [] }], notes: [], footnotes: [{ id: "n", text: "See", sourceId: "s", locator: "12" }] },
    } };
    const steps: string[] = [];
    const editor = new Editor({
      element: null, content: section.content, extensions: [...documentExtensions()],
      // As the page writes it: the words and all that rides on them in one change (app/writerBridge.ts).
      onTransaction: ({ editor, transaction }) => {
        passRiders(transaction, [], transaction);
        const riders = ridersOn(transaction);
        if (!transaction.docChanged && !riders.length) return;
        steps.push(riders[0]?.label ?? "typing");
        const p = current.current!;
        const next = { ...p, entries: p.entries.map((e) => (e.id === section.id ? { ...e, content: editor.getJSON() } : e)) };
        current.current = riders.reduce((all, rider) => rider.apply(all), next);
      },
    });
    editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
    editors.push(editor);
    const actions = useFragmentActions({
      mutate: (change, _edit, undo) => { current.current = change(current.current!); steps.push(undo!.label!); return 1; },
      current, editorFor: () => (open ? editor : null), active: section.id,
      setNotice: () => {}, notifyUndo: () => {}, pointerInput: { current: false },
    });
    return { actions, current, fragment, section, steps };
  }

  it.each([["Insert at cursor", true], ["Append to the open section", true], ["Append to a closed section", false]] as const)("%s: each copy has notes of its own, linked to the same source, in the one step", (way, open) => {
    const { actions, current, fragment, section, steps } = start(open);
    for (let i = 0; i < 2; i++) way === "Insert at cursor" ? actions.insertFragment(fragment) : actions.appendFragment(fragment, section.id);
    const p = current.current!;
    validateProject(p);
    const marks = marksIn(p.entries[0].content);
    expect(marks).toHaveLength(2);
    expect(new Set(["n", ...marks]).size).toBe(3);
    expect(marksIn(p.entries[1].content)).toEqual(["n"]);
    expect(p.research!.footnotes).toEqual(["n", ...marks].map((id) => ({ id, text: "See", sourceId: "s", locator: "12" })));
    expect(p.entries[1].uses).toHaveLength(2);
    expect(steps).toHaveLength(2);
  });
});

describe("Move to Fragments in a section whose repair on load is not saved yet (Scroll through sections)", () => {
  it("saves the repair with the move: comments keep their words, and the next edit is mapped", () => {
    const cell = (text: string, rowspan = 1): JSONContent => ({ type: "tableCell", attrs: { rowspan }, content: [para(text)] });
    const row = (...content: JSONContent[]): JSONContent => ({ type: "tableRow", content });
    // A table with a hole: the repair on load puts a cell in, so every place after it moves.
    const holed: JSONContent = { type: "table", content: [row(cell("a"), cell("b"), cell("c", 2)), row(cell("d"))] };
    const base = newProject("T");
    const section = { ...base.entries[0], content: { type: "doc", content: [holed, para("Say Echo now."), para("Tail stays.")] } as JSONContent };
    const editor = new Editor({ element: null, content: section.content, extensions: [...documentExtensions()] });
    editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
    editors.push(editor);
    const place = (words: string): [number, number] => {
      let at = -1;
      editor.state.doc.descendants((node, pos) => { if (node.isText && node.text!.includes(words)) at = pos + node.text!.indexOf(words); });
      return [at, at + words.length];
    };
    const comment = (id: string, quote: string) => ({ id, entryId: section.id, quote, text: id, resolved: false, createdAt: section.updatedAt, kind: "comment" as const, anchor: createCommentAnchor(editor.state.doc, ...place(quote), 0)! });
    const current: { current: Project | null } = { current: { ...base, entries: [section], annotations: [comment("moves", "Echo"), comment("stays", "stays")] } };
    holdOnMount(editor);
    expect(heldRepair(editor)).toBeDefined();
    const steps: (string | undefined)[] = [];
    const starts: (Project | undefined)[] = [];
    const before = current.current!;
    const { extract } = useFragmentActions({
      mutate: (change, edit, undo) => {
        const p = current.current!;
        current.current = { ...withCommentRevisions(p, change(p), edit), revision: p.revision + 1 };
        if (undo?.undo) { steps.push(undo.label); starts.push(undo.from); }
        return 1;
      },
      current, editorFor: () => editor, active: section.id, setNotice: () => {}, notifyUndo: () => {}, pointerInput: { current: false },
    });
    const [from, to] = place("Say Echo now.");
    editor.commands.setTextSelection({ from, to });
    extract(editor);
    const p = current.current!;
    validateProject(p);
    const fragment = p.entries.find((e) => e.kind === "fragment")!;
    expect(steps).toEqual(["Move to Fragments"]);
    // Its Undo gives back what was saved before the repair: the steps before it start from there.
    expect(starts).toEqual([before]);
    const [moves, stays] = p.annotations!;
    expect(moves).toMatchObject({ entryId: fragment.id, quote: "Echo", anchor: { status: "attached" } });
    expect(stays).toMatchObject({ entryId: section.id, quote: "stays", anchor: { status: "attached" } });
    expect(resolveCommentAnchor(stays, editor.state.doc)).not.toBeNull();
    // Nothing is held any more: the next edit starts at what is saved.
    expect(p.entries[0].content).toEqual(editor.getJSON());
    expect(heldRepair(editor)).toBeUndefined();
  });
});
