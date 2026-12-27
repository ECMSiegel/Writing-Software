import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

/** Where `words` first stand in one text node of `doc`; throws when they are nowhere. */
export function posOf(doc: ProseMirrorNode, words: string): number {
  let at = -1;
  doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text!.includes(words)) at = pos + node.text!.indexOf(words);
  });
  if (at < 0) throw new Error(`no "${words}"`);
  return at;
}
