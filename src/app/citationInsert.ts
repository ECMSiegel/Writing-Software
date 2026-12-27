import type { Editor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import { NodeSelection, Selection } from "@tiptap/pm/state";
import { rideWith, type ProjectRider } from "../editor/projectRider";
import { insertBeforePunctuation } from "../research/apa/punctuation";

/**
 * Where an APA in-text citation goes. `textBefore` is the text directly before the caret, across formatting, and
 * `charBeforePoint` the character before the point the citation will go ("" at the start of a block).
 * `back` is how many characters before the caret it goes (1 right after . , ; or :); `space` says it gets one space in front.
 * In a block quote, and after an abbreviation's or an ellipsis's full stop, the punctuation stays and the citation follows it.
 */
export function citationPlacement(textBefore: string, charBeforePoint: (back: number) => string, inBlockQuote = false): { back: number; space: boolean } {
  if (!/[.,;:]$/.test(textBefore)) return { back: 0, space: false };
  const back = inBlockQuote ? 0 : insertBeforePunctuation(textBefore);
  const previous = charBeforePoint(back);
  return { back, space: previous !== "" && !/\s/.test(previous) };
}

/** Where a mark goes: the caret, or right after the last selected words, which stay. */
function markPoint(selection: Selection): number {
  const { ranges, $from: { doc } } = selection;
  let end = -1;
  for (const { $from, $to } of ranges)
    doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (!node.isTextblock) return;
      const to = Math.min($to.pos, pos + 1 + node.content.size);
      if (to > Math.max($from.pos, pos + 1)) end = Math.max(end, to);
    });
  if (end >= 0) return end;
  // No words in it: the caret, a picture (the mark goes after it), or empty cells and lines.
  return selection.empty || selection instanceof NodeSelection ? selection.to : Selection.near(selection.$to, -1).to;
}

/**
 * Puts a footnote marker at the caret, or right after the selected words. `beforePunctuation` (an APA in-text citation)
 * puts it just before a full stop, comma, semicolon or colon that place comes right after, with one space before it, and
 * leaves the caret after that mark so typing carries on (where citationPlacement keeps the punctuation, the citation
 * follows it, one space on; code is left as typed). Everything else is inserted exactly there. `rider`: the
 * note's record, added to the project in the same step. False: the editor refused the change and nothing was put in.
 */
export function insertFootnoteMarker(editor: Editor, id: string, beforePunctuation: boolean, rider?: ProjectRider): boolean {
  const { selection, doc } = editor.state;
  const point = markPoint(selection);
  const $point = doc.resolve(point);
  const before = $point.nodeBefore;
  const marker: JSONContent = { type: "footnoteReference", attrs: { id } };
  let inBlockQuote = false;
  for (let depth = $point.depth; depth > 0; depth--) inBlockQuote ||= $point.node(depth).type.name === "blockquote";
  const placement = beforePunctuation && before?.isText && !$point.parent.type.spec.code
    ? citationPlacement($point.parent.textBetween(0, $point.parentOffset, undefined, "￼").split("￼").pop()!, (back) => {
        const at = point - back;
        return at > $point.start() ? doc.textBetween(at - 1, at, undefined, "￼") : "";
      }, inBlockQuote)
    : { back: 0, space: false };
  const chain = editor.chain().command(({ tr }) => { if (rider) rideWith(tr, rider); return true; });
  const content = placement.space ? [{ type: "text", text: " " }, marker] : [marker];
  chain.insertContentAt(point - placement.back, placement.space || placement.back ? content : marker);
  if (placement.back) chain.setTextSelection(point + content.length);
  chain.scrollIntoView().run();
  let marked = false;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "footnoteReference" && node.attrs.id === id) marked = true;
  });
  return marked;
}
