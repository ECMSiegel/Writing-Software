import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { resolveCommentAnchor } from "../editor/commentAnchors";
import type { Annotation } from "../model";

/** Where one comment's words stand. */
export type CommentSpan = { id: string; from: number; to: number };

/** The comments of `entryId` whose words stand in this document at `revision`,
 *  sorted by place; lost, stale and whole-section ones are left out. Nothing it
 *  reads is changed. */
export function commentSpansFor(
  annotations: Annotation[] | undefined,
  entryId: string,
  doc: ProseMirrorNode,
  revision: number,
): CommentSpan[] {
  const spans: CommentSpan[] = [];
  for (const annotation of annotations ?? []) {
    if (annotation.entryId !== entryId) continue;
    const anchor = annotation.anchor;
    if (
      anchor &&
      anchor.status === "attached" &&
      anchor.entryRevision === revision &&
      resolveCommentAnchor(annotation, doc)
    )
      spans.push({ id: annotation.id, from: anchor.from, to: anchor.to });
  }
  return spans.sort((a, b) => a.from - b.from);
}
