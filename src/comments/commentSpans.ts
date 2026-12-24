import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { resolveCommentAnchor } from "../editor/commentAnchors";
import type { Annotation } from "../model";

/** Where each comment of one section is: on its words, at the spot where they
 *  were, or about the whole section. The card reads `anchor.status` itself
 *  for its wording. */
export type CommentSpan = {
  id: string;
  from: number;
  to: number;
  state: "attached" | "lost" | "section";
};

const clamp = (at: number, size: number) => Math.max(0, Math.min(at, size));

/** Every comment of `entryId`, as it stands in this document at `revision`:
 *  attached ones on their words, sorted by place, then every lost or
 *  whole-section one in the order of the list. Nothing it reads is changed. */
export function commentSpansFor(
  annotations: Annotation[] | undefined,
  entryId: string,
  doc: ProseMirrorNode,
  revision: number,
): CommentSpan[] {
  const attached: CommentSpan[] = [];
  const after: CommentSpan[] = [];
  for (const annotation of annotations ?? []) {
    if (annotation.entryId !== entryId) continue;
    // Old tasks and whole-section comments carry no quote.
    if (!annotation.quote) {
      after.push({ id: annotation.id, from: 0, to: 0, state: "section" });
      continue;
    }
    const anchor = annotation.anchor;
    if (
      anchor &&
      anchor.status === "attached" &&
      anchor.entryRevision === revision &&
      resolveCommentAnchor(annotation, doc)
    ) {
      attached.push({ id: annotation.id, from: anchor.from, to: anchor.to, state: "attached" });
      continue;
    }
    // Lost, detached, ambiguous or a stale stamp: the spot where the words
    // were, clamped into the document as it stands.
    const at = anchor ? clamp(anchor.from, doc.content.size) : 0;
    after.push({ id: annotation.id, from: at, to: at, state: "lost" });
  }
  attached.sort((a, b) => a.from - b.from);
  return attached.concat(after);
}
