import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { readEntryDocument, resolveCommentAnchor } from "../editor/commentAnchors";
import { reattachAt } from "../editor/commentReattach";
import type { Project } from "../model";

/**
 * The comments of a project just opened, held against its words: a stale stamp on words that still match is renewed,
 * and a lost comment comes back when its own words stand at its spot (K7). The same object when nothing changes; no
 * revision moves, nothing is written.
 */
export function healComments(p: Project): Project {
  const entries = new Map(p.entries.map((entry) => [entry.id, entry]));
  const docs = new Map<string, ProseMirrorNode | null>();
  let changed = false;
  const annotations = p.annotations?.map((a) => {
    const { anchor } = a;
    const entry = entries.get(a.entryId);
    if (!anchor || !entry) return a;
    const revision = entry.contentRevision ?? 0;
    // A lost comment's spot is trusted only with its section's own stamp (K7.3).
    if (anchor.lost ? anchor.entryRevision !== revision : anchor.status !== "attached" || anchor.entryRevision === revision) return a;
    if (!docs.has(entry.id)) docs.set(entry.id, readEntryDocument(entry));
    const doc = docs.get(entry.id);
    if (!doc) return a;
    const healed = anchor.lost ? reattachAt(a, doc, revision)
      : resolveCommentAnchor(a, doc) ? { ...a, anchor: { ...anchor, entryRevision: revision } } : null;
    changed ||= !!healed;
    return healed ?? a;
  });
  return changed ? { ...p, annotations } : p;
}
