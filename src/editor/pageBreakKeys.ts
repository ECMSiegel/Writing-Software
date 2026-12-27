import { Extension, type Editor } from "@tiptap/core";

/**
 * Inserts a page break plus an empty paragraph after it, and carries the
 * formatting at the cursor into that paragraph the way Enter does: the active
 * marks (font, size, bold, italic...) become stored marks so the next typed
 * character matches, and a body paragraph's alignment, line spacing, indents
 * and spacing are copied onto the new paragraph. Both the Shift+Enter binding
 * and the Insert page break action use this. It does not focus the editor
 * (focus needs a mounted view); the action focuses first.
 */
export function insertPageBreak(editor: Editor): boolean {
  const { $from } = editor.state.selection;
  // Carry only what Enter would carry: a link or comment anchor must not
  // continue past the break.
  const { splittableMarks } = editor.extensionManager;
  const marks = (editor.state.storedMarks ?? $from.marks()).filter((m) =>
    splittableMarks.includes(m.type.name),
  );
  const attrs =
    $from.parent.type.name === "paragraph" ? { ...$from.parent.attrs } : {};
  return editor
    .chain()
    .insertContent([{ type: "pageBreak" }, { type: "paragraph", attrs }])
    .command(({ tr }) => {
      tr.setStoredMarks(marks);
      return true;
    })
    .run();
}

const NO_BREAK_IN = new Set(["tableCell", "tableHeader", "listItem", "blockquote"]);

/**
 * Whether a page break can go where the selection starts. Page view and the exports only honour top-level breaks, so
 * one inside a list item or block quote would split them apart, and one in a table cell would cut the table in two.
 */
export function takesPageBreak(editor: Editor): boolean {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) if (NO_BREAK_IN.has($from.node(depth).type.name)) return false;
  return true;
}

/**
 * Shift+Enter starts a new page; the soft line break stays on Mod-Enter.
 *
 * Priority 1000 puts this binding ahead of the HardBreak extension that
 * StarterKit installs, which also claims Shift-Enter. Where no page break can
 * go (`takesPageBreak`) the binding declines, so the ordinary soft break is made.
 */
export const PageBreakKeys: Extension = Extension.create({
  name: "pageBreakKeys",
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      "Shift-Enter": () => takesPageBreak(this.editor) && insertPageBreak(this.editor),
    };
  },
});
