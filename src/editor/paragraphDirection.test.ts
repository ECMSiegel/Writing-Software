import { describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import type { Node as ProseNode } from "@tiptap/pm/model";
import type { DecorationSet } from "@tiptap/pm/view";
import { directionDecorations, ParagraphDirection } from "./paragraphDirection";
import { documentExtensions } from "./extensions";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const content = {
  type: "doc",
  content: [
    p("English"),
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "שלום" }] },
    p("السلام عليكم"),
    { type: "bulletList", content: [{ type: "listItem", content: [p("בתוך רשימה")] }] },
    { type: "blockquote", content: [p("quoted"), p("ציטוט")] },
    { type: "codeBlock", content: [{ type: "text", text: "שלום = 1;" }] },
  ],
};

// FX-16 card default (typing cost, Q064): the plugin is not in the shared extension list, so the tests add it.
function makeEditor(doc: unknown = content) {
  const editor = new Editor({ element: null, extensions: [...documentExtensions(), ParagraphDirection], content: doc as never });
  // A headless editor runs no plugins: give it the ones a mounted editor has (as undoSteps.test.ts does).
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  return editor;
}

/** One letter typed at a position, as one transaction. */
const typeAt = (editor: Editor, pos: number, text: string) => editor.view.dispatch(editor.state.tr.insertText(text, pos));

/** The plugin's own set, as the editor holds it after every transaction so far. */
function pluginSet(editor: Editor): DecorationSet {
  const plugin = editor.state.plugins.find((pl) => (pl as unknown as { key: string }).key.startsWith("paragraphDirection"))!;
  return plugin.getState(editor.state) as DecorationSet;
}

/**
 * The node decorations as the editor's view reads them, level by level ("position:node"). The view looks for a
 * node's decorations only at that node's own level of the set, so a decoration filed at the wrong level is not drawn
 * even though `find()` still lists it. `locals` and `forChild` are the calls the view itself makes.
 */
function asViewSees(set: DecorationSet, node: ProseNode, base = 0, out: string[] = []): string[] {
  const inner = set as unknown as { locals(n: ProseNode): { from: number; to: number }[]; forChild(o: number, n: ProseNode): DecorationSet };
  const locals = inner.locals(node);
  node.forEach((child, offset) => {
    if (locals.some((d) => d.from === offset && d.to === offset + child.nodeSize)) out.push(`${base + offset}:${child.type.name}`);
    if (!child.isLeaf) asViewSees(inner.forChild(offset, child), child, base + offset + 1, out);
  });
  return out;
}

/** Where a top-level block's text starts, found by the text it holds. */
function startOf(editor: Editor, text: string): number {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isTextblock && node.textContent.includes(text)) at = pos + 1;
    return at < 0;
  });
  expect(at, `a block holding "${text}"`).toBeGreaterThan(0);
  return at;
}

describe("ParagraphDirection", () => {
  it("decorates each paragraph and heading that holds a right-to-left letter, in lists and quotes too, and no code block", () => {
    const editor = makeEditor();
    const found = directionDecorations(editor.state.doc).find();
    // The heading, Arabic, the list item's paragraph, the Hebrew quoted paragraph. Not "English", not "quoted"
    // (dir="auto" would resolve them to ltr, which they already are), not the Hebrew code block.
    expect(found).toHaveLength(4);
    const decorated = found.map((d) => editor.state.doc.nodeAt(d.from)!);
    expect(decorated.map((n) => n.type.name).sort()).toEqual(["heading", "paragraph", "paragraph", "paragraph"]);
    expect(decorated.map((n) => n.textContent)).not.toContain("English");
    expect(decorated.map((n) => n.textContent)).not.toContain("quoted");
    for (const d of found) expect((d as unknown as { type: { attrs: Record<string, string> } }).type.attrs.dir).toBe("auto");
  });

  it("changes nothing in the document", () => {
    const editor = makeEditor();
    const without = new Editor({
      element: null,
      extensions: documentExtensions(),
      content: content as never,
    });
    expect(without.extensionManager.extensions.some((e) => e.name === "paragraphDirection")).toBe(false);
    expect(editor.getJSON()).toEqual(without.getJSON());
    expect(JSON.stringify(editor.getJSON())).not.toContain('"dir"');
  });

  it("is not in the shared extension list (card default), and a new Hebrew paragraph gets its decoration", () => {
    expect(documentExtensions().some((e) => e.name === "paragraphDirection")).toBe(false);
    const editor = makeEditor();
    editor.commands.insertContentAt(editor.state.doc.content.size, p("שלום עולם"));
    expect(pluginSet(editor).find()).toHaveLength(5);
  });

  it("after typing, splitting, joining, wrapping, lifting, retyping a block, pasting, deleting and undoing, holds what a fresh build holds, at the level the view reads", () => {
    const editor = makeEditor({
      type: "doc",
      content: [
        p("English one"),
        p("שלום עולם ומלואו"),
        p("English two"),
        p("مرحبا بكم"),
        { type: "bulletList", content: [{ type: "listItem", content: [p("בתוך רשימה")] }, { type: "listItem", content: [p("item")] }] },
        p("Last line"),
      ],
    });
    const steps: [string, () => void][] = [
      ["a Hebrew letter typed at the start of an English paragraph", () => { typeAt(editor, startOf(editor, "English one"), "א"); }],
      ["a Latin letter typed at the start of a Hebrew paragraph", () => { typeAt(editor, startOf(editor, "שלום"), "a"); }],
      ["that letter taken out again", () => { const at = startOf(editor, "שלום"); editor.commands.deleteRange({ from: at, to: at + 1 }); }],
      ["a Hebrew paragraph split in two", () => { editor.chain().setTextSelection(startOf(editor, "שלום") + 5).splitBlock().run(); }],
      ["two paragraphs joined", () => { editor.chain().setTextSelection(startOf(editor, "English two")).joinBackward().run(); }],
      ["three paragraphs wrapped in a quote", () => {
        editor.chain().setTextSelection({ from: startOf(editor, "שלום"), to: startOf(editor, "مرحبا") + 2 }).wrapIn("blockquote").run();
      }],
      ["the quote lifted away", () => { editor.chain().setTextSelection(startOf(editor, "مرحبا")).lift("blockquote").run(); }],
      ["a Hebrew paragraph made a heading", () => { editor.chain().setTextSelection(startOf(editor, "שלום")).setNode("heading", { level: 2 }).run(); }],
      ["an Arabic paragraph made a code block", () => { editor.chain().setTextSelection(startOf(editor, "مرحبا")).setNode("codeBlock").run(); }],
      ["several paragraphs pasted into a list item", () => {
        editor.commands.insertContentAt(startOf(editor, "item") + 2, [p("ב"), p("English"), p("ج")]);
      }],
      ["a deletion across paragraphs", () => { editor.commands.deleteRange({ from: startOf(editor, "Engl") + 2, to: startOf(editor, "Last line") + 2 }); }],
      ["undo", () => { editor.commands.undo(); }],
      ["undo again", () => { editor.commands.undo(); }],
      ["undo a third time", () => { editor.commands.undo(); }],
      ["redo", () => { editor.commands.redo(); }],
    ];
    const describeSet = (set: DecorationSet) => ({
      found: set.find().map((d) => `${d.from}-${d.to}`).sort(),
      seen: asViewSees(set, editor.state.doc),
    });
    for (const [what, act] of steps) {
      const before = editor.state.doc;
      act();
      expect(editor.state.doc.eq(before), `${what}: the step changed the document`).toBe(false);
      expect(describeSet(pluginSet(editor)), what).toEqual(describeSet(directionDecorations(editor.state.doc)));
    }
  });
});
