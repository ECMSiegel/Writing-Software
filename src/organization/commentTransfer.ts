// Comments that leave with a passage moved to Fragments, and what the writing hands on so that they stay on their words.
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { Mapping } from "@tiptap/pm/transform";
import { createCommentAnchor, resolveCommentAnchor } from "../editor/commentAnchors";
import { composeHeld } from "../editor/mountRepair";
import type { Annotation, Entry } from "../model";

/**
 * The project's comments once from..to of the section (`sourceDoc`, as it was before the cut) has become `fragment`:
 * one that stood wholly inside goes to the same words there. Any other is left as it is, for the change of the section.
 * `mapping` is what was done to the cut to make it fit to be saved (savablePiece).
 */
export function commentsForExtraction(
  annotations: Annotation[], sourceId: string, sourceDoc: ProseMirrorNode, from: number, to: number,
  fragment: Entry, fragmentDoc: ProseMirrorNode, mapping?: Mapping,
): Annotation[] {
  // The cut keeps the lists and quotes around its start: a place in it is that much further in.
  const depth = sourceDoc.resolve(from).depth;
  const there = (at: number, side: number) => mapping?.map(at - from + depth, side) ?? at - from + depth;
  // A mended piece can hold an empty line more than the text did: the words are what must be the same.
  const words = (quote: string) => quote.replace(/\n+/g, "\n");
  return annotations.map((a) => {
    const at = a.entryId === sourceId ? resolveCommentAnchor(a, sourceDoc) : null;
    if (!at || at.from < from || at.to > to) return a;
    const anchor = createCommentAnchor(fragmentDoc, there(at.from, 1), there(at.to, -1), fragment.contentRevision ?? 0);
    const quote = anchor && fragmentDoc.textBetween(anchor.from, anchor.to, "\n");
    return anchor && words(quote!) === words(a.quote) ? { ...a, entryId: fragment.id, quote: quote!, anchor } : a;
  });
}

/**
 * The change and what the editor's plugins added to it (a repaired table), as one mapping from the document before to
 * `doc`. Without it the comments of the text cannot be carried through, and all let go.
 */
export function withAppended(transaction: Transaction, appended: readonly Transaction[], doc: ProseMirrorNode): Transaction {
  if (!appended.some((t) => t.docChanged)) return transaction;
  try {
    const whole = composeHeld([], [transaction, ...appended], doc);
    const history = transaction.getMeta("history$"); // the key of ProseMirror's history: an undo stays an undo
    return history ? whole.setMeta("history$", history) : whole;
  } catch (error) {
    console.error("Change not composed", error);
    return transaction;
  }
}
