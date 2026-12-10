import type { Editor } from "@tiptap/react";

/** Selects the footnote marker with this id in the editor, scrolled into view. */
export function selectFootnoteMarker(editor: Editor, footnoteId: string) {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.type.name === "footnoteReference" && node.attrs.id === footnoteId) at = pos;
    return at < 0;
  });
  if (at >= 0) editor.chain().focus().setNodeSelection(at).scrollIntoView().run();
}
