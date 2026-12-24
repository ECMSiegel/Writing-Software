import type { Editor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import { rideWith, type ProjectRider } from "../editor/projectRider";
import { insertBeforePunctuation } from "../research/apa/punctuation";

/**
 * Where an APA in-text citation goes. `textBefore` is the text run directly before the caret and
 * `charBeforePoint` the character before the point the citation will go ("" at the start of a block).
 * `back` is how many characters before the caret it goes (1 right after . , ; or :); `space` says it gets one space in front.
 */
export function citationPlacement(textBefore: string, charBeforePoint: (back: number) => string): { back: number; space: boolean } {
  const back = insertBeforePunctuation(textBefore);
  if (!back) return { back: 0, space: false };
  const previous = charBeforePoint(back);
  return { back, space: previous !== "" && !/\s/.test(previous) };
}

/**
 * Puts a footnote marker at the caret. `beforePunctuation` (an APA in-text citation) puts it just before a
 * full stop, comma, semicolon or colon the caret sits right after, with one space before it, and leaves the
 * caret after that mark so typing carries on. Everything else is inserted exactly where the caret is. `rider`: the
 * note's record, added to the project in the same step. False: the editor refused the change and nothing was put in.
 */
export function insertFootnoteMarker(editor: Editor, id: string, beforePunctuation: boolean, rider?: ProjectRider): boolean {
  const { selection, doc } = editor.state;
  const before = selection.$from.nodeBefore;
  const marker: JSONContent = { type: "footnoteReference", attrs: { id } };
  const placement = beforePunctuation && selection.empty && before?.isText
    ? citationPlacement(before.text ?? "", (back) => {
        const at = selection.from - back;
        return at > selection.$from.start() ? doc.textBetween(at - 1, at, undefined, "￼") : "";
      })
    : { back: 0, space: false };
  const chain = editor.chain().command(({ tr }) => { if (rider) rideWith(tr, rider); return true; });
  if (!placement.back) {
    chain.insertContent(marker).scrollIntoView().run();
  } else {
    const content = placement.space ? [{ type: "text", text: " " }, marker] : [marker];
    chain
      .insertContentAt(selection.from - placement.back, content)
      .setTextSelection(selection.from + content.length)
      .scrollIntoView()
      .run();
  }
  let marked = false;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "footnoteReference" && node.attrs.id === id) marked = true;
  });
  return marked;
}
