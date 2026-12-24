// Comments that go along with cut words to the place they are pasted (CONTRACTS K7.5).
import type { Schema } from "@tiptap/pm/model";
import type { Annotation, Project } from "../model";
import { createCommentAnchor, readEntryDocument } from "./commentAnchors";

/** A comment as its cut left it, and as only Undo of the paste that moved it puts it back. */
export type CutComment = { id: string; entryId: string; quote: string; prefix: string; suffix: string };
export type CommentMove = CutComment & { from: number; to: number };

/** Lost since that cut, and not later at another passage: one the writer chose, or one it was pasted at. */
export const lostByCut = (a: Annotation, cut: CutComment) =>
  !!a.anchor?.lost && a.id === cut.id && a.entryId === cut.entryId && a.quote === cut.quote &&
  a.anchor.prefix === cut.prefix && a.anchor.suffix === cut.suffix;

/**
 * Attaches each comment that is still lost by its cut to its words at `from`-`to` of the section `entryId`, whose saved
 * content already holds them. For the write that brings them there: the anchor is stamped with the revision that write gives.
 */
export function moveComments(p: Project, entryId: string, moves: CommentMove[], schema: Schema): Project {
  const entry = p.entries.find((e) => e.id === entryId);
  const doc = entry && readEntryDocument(entry, schema);
  if (!doc) return p;
  let moved = false;
  const annotations = p.annotations?.map((a) => {
    const move = moves.find((m) => lostByCut(a, m));
    const anchor = move && createCommentAnchor(doc, move.from, move.to, (entry.contentRevision ?? 0) + 1);
    if (!anchor || doc.textBetween(anchor.from, anchor.to, "\n") !== move.quote) return a;
    moved = true;
    return { ...a, entryId, quote: move.quote, anchor };
  });
  return moved ? { ...p, annotations } : p;
}
