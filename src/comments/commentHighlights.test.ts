import { afterEach, describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { documentExtensions } from "../editor/extensions";
import { createCommentAnchor, mapCommentAnchors } from "../editor/commentAnchors";
import { holdOnMount } from "../editor/mountRepair";
import type { SectionPorts } from "../editor/useSectionEditor";
import { part } from "../editor/live/comments";
import type { Annotation } from "../model";
import { commentHighlightsKey, highlightsBehind } from "./commentHighlights";
import { selectComment, setCommentView, setShowResolved } from "./commentViewStore";

const editors: Editor[] = [];
afterEach(() => {
  editors.splice(0).forEach((e) => e.destroy());
  setCommentView(false);
  setShowResolved(false);
  selectComment(null);
});

const p = (text: string): JSONContent => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
const list = (text: string): JSONContent => ({ type: "bulletList", content: [{ type: "listItem", content: [p(text)] }] });

/** A headless editor of section "a" whose body has `project`; the part is the one the app loads. */
function make(content: JSONContent[], project: { annotations?: Annotation[] } | undefined) {
  const ports = { actionCtxRef: { current: { project } }, itemRef: { current: { id: "a", contentRevision: 0 } } } as unknown as SectionPorts;
  const editor = new Editor({ element: null, extensions: [...documentExtensions(), part.build(() => ports)!], content: { type: "doc", content } });
  editors.push(editor);
  // A headless editor gets its plugins only with a view; without one they are added here.
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  return editor;
}

function find(editor: Editor, words: string) {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text!.includes(words)) at = pos + node.text!.indexOf(words);
  });
  return at;
}

/** A comment as the app saves it: anchored in the saved document. */
function comment(editor: Editor, id: string, words: string, fields: Partial<Annotation> = {}): Annotation {
  const from = find(editor, words);
  return { id, entryId: "a", quote: words, text: "", resolved: false, createdAt: "", kind: "comment", anchor: createCommentAnchor(editor.state.doc, from, from + words.length, 0)!, ...fields };
}

/** What the page would draw: the words under each decoration, its classes and its comment. */
function drawn(editor: Editor) {
  const plugin = commentHighlightsKey.get(editor.state)!;
  const set = plugin.props.decorations!.call(plugin, editor.state) as import("@tiptap/pm/view").DecorationSet | null;
  return (set?.find() ?? []).map((d) => {
    const attrs = (d as unknown as { type: { attrs: Record<string, string> } }).type.attrs;
    return { words: editor.state.doc.textBetween(d.from, d.to, "|"), id: attrs["data-comment-id"], class: attrs.class };
  });
}
const type = (editor: Editor, text: string, from: number, to = from) => editor.view.dispatch(editor.state.tr.insertText(text, from, to));
const words = (editor: Editor) => drawn(editor).map((d) => d.words);
const refresh = (editor: Editor) => editor.view.dispatch(editor.state.tr.setMeta(commentHighlightsKey, "refresh"));

/** One section, "Echo" and "gone" commented, plus everything that must have no highlight. */
function seeded() {
  const project: { annotations: Annotation[] } = { annotations: [] };
  const editor = make([p("Say Echo now, then gone.")], project);
  const echo = comment(editor, "echo", "Echo");
  project.annotations = [
    echo,
    comment(editor, "ticked", "then", { resolved: true }),
    { ...echo, id: "lost", quote: "missing", anchor: { ...echo.anchor!, status: "detached", lost: true } },
    { ...echo, id: "section", quote: "", anchor: undefined },
    { ...echo, id: "elsewhere", entryId: "b" },
  ];
  refresh(editor);
  return { editor, project };
}

describe("comment highlights", () => {
  it("draws only while the view is on: attached comments of this section, ticked ones only with Show resolved", () => {
    const { editor } = seeded();
    expect(drawn(editor)).toEqual([]);
    setCommentView(true);
    expect(drawn(editor)).toEqual([{ words: "Echo", id: "echo", class: "comment-hl" }]);
    setShowResolved(true);
    selectComment("echo");
    expect(drawn(editor)).toEqual([
      { words: "Echo", id: "echo", class: "comment-hl comment-hl-selected" },
      { words: "then", id: "ticked", class: "comment-hl comment-hl-resolved" },
    ]);
  });

  it("is there from the start, and a body with no project draws nothing", () => {
    setCommentView(true);
    const project: { annotations: Annotation[] } = { annotations: [] };
    const first = make([p("Say Echo now.")], project);
    project.annotations = [comment(first, "echo", "Echo")];
    expect(words(make([p("Say Echo now.")], project))).toEqual(["Echo"]);
    expect(words(make([p("Say Echo now.")], undefined))).toEqual([]);
  });

  it("moves with the words as the writer types, and keeps one range", () => {
    const { editor } = seeded();
    setCommentView(true);
    type(editor, "Well. ", find(editor, "Say"));
    expect(words(editor)).toEqual(["Echo"]);
    type(editor, "xx", find(editor, "Echo") + 2);
    expect(words(editor)).toEqual(["Ecxxho"]);
  });

  it("goes when its words are deleted or typed over, and not before", () => {
    const { editor } = seeded();
    setCommentView(true);
    editor.view.dispatch(editor.state.tr.delete(find(editor, "ho now"), find(editor, "ho now") + 2));
    expect(words(editor)).toEqual(["Ec"]);
    type(editor, "other", find(editor, "Ec"), find(editor, "Ec") + 2);
    expect(words(editor)).toEqual([]);
  });

  it("follows a paragraph that one change takes out and puts back", () => {
    const project: { annotations: Annotation[] } = { annotations: [] };
    const editor = make([list("item"), p("Say Echo now here.")], project);
    project.annotations = [comment(editor, "echo", "Echo")];
    refresh(editor);
    setCommentView(true);
    // As Backspace joins it to the list above: the paragraph is deleted and the same one inserted in the list.
    const at = editor.state.doc.child(0).nodeSize;
    const paragraph = editor.state.doc.child(1);
    editor.view.dispatch(editor.state.tr.delete(at, at + paragraph.nodeSize).insert(at - 2, paragraph));
    expect(words(editor)).toEqual(["Echo"]);
  });

  it("asks for a redraw only when the saved comments say something other than what is drawn", () => {
    const { editor, project } = seeded();
    const behind = () => highlightsBehind(editor.state, project.annotations, "a");
    expect(behind()).toBe(false);
    // Typing: the saved anchors are carried as the highlights are.
    const tr = editor.state.tr.insertText("Well. ", 1);
    editor.view.dispatch(tr);
    project.annotations = mapCommentAnchors(project.annotations, "a", tr, 1);
    expect(behind()).toBe(false);
    const [echo, ticked, ...rest] = project.annotations;
    project.annotations = [{ ...echo, resolved: true }, ticked, ...rest];
    expect(behind()).toBe(true);
    project.annotations = [ticked, ...rest];
    expect(behind()).toBe(true);
    project.annotations = [echo, ticked, { ...echo, id: "new" }, ...rest];
    expect(behind()).toBe(true);
    project.annotations = [{ ...echo, anchor: { ...echo.anchor!, from: echo.anchor!.from + 1 } }, ticked, ...rest];
    expect(behind()).toBe(true);
  });

  it("finds a comment made in an editor that holds a repair, near the end of its section", () => {
    const project: { annotations: Annotation[] } = { annotations: [] };
    const editor = make([list("The last Echo")], project);
    holdOnMount(editor);
    project.annotations = [comment(editor, "echo", "Echo")];
    refresh(editor);
    setCommentView(true);
    expect(words(editor)).toEqual(["Echo"]);
  });

  it("finds a comment near the end of a section that the editor gave a closing paragraph", () => {
    const project: { annotations: Annotation[] } = { annotations: [] };
    const editor = make([list("The last Echo")], project);
    project.annotations = [comment(editor, "echo", "Echo")];
    refresh(editor); // TrailingNode appends its empty paragraph to this transaction
    expect(editor.state.doc.childCount).toBe(2);
    refresh(editor);
    setCommentView(true);
    expect(words(editor)).toEqual(["Echo"]);
  });
});
