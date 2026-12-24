import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { undoDepth } from "@tiptap/pm/history";
import { documentExtensions } from "../editor/extensions";
import { ridersOn } from "../editor/projectRider";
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
    current: { current: project }, editorFor: () => editor, openEntry: () => {}, active: section.id, mode: "write",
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
