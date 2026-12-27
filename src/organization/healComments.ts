import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { migrateLegacyCommentAnchor, readEntryDocument, resolveCommentAnchor } from "../editor/commentAnchors";
import type { Project } from "../model";

/** Tasks are gone (C16): an old one is an ordinary comment. `kind` alone changes; the same object when there is none. */
export function tasksToComments(p: Project): Project {
  return p.annotations?.some((a) => a.kind === "task")
    ? { ...p, annotations: p.annotations.map((a) => (a.kind === "task" ? { ...a, kind: "comment" as const } : a)) }
    : p;
}

/**
 * A stored project or version as it is shown (K7.6): tasks read as comments, an old comment gets its place, anchors
 * are healed. What is stored stays as it is until the writer's next change, so whatever compares a stored copy with
 * the screen converts both.
 */
export const commentsForDisplay = (p: Project): Project => healComments(placeOldComments(tasksToComments(p)));

/**
 * A comment with a quote and no anchor (the old form) is placed by its words. One whose words are not there stays as
 * it is. The same object when none is placed.
 */
function placeOldComments(p: Project): Project {
  const docs = new Map<string, ProseMirrorNode | null>();
  let changed = false;
  const annotations = p.annotations?.map((a) => {
    const entry = a.quote && !a.anchor ? p.entries.find((e) => e.id === a.entryId) : undefined;
    if (!entry) return a;
    if (!docs.has(entry.id)) docs.set(entry.id, readEntryDocument(entry));
    const doc = docs.get(entry.id);
    const placed = doc && migrateLegacyCommentAnchor(a, doc, entry.contentRevision ?? 0);
    if (!placed?.anchor || placed.anchor.status === "detached") return a;
    changed = true;
    return placed;
  });
  return changed ? { ...p, annotations } : p;
}

/**
 * The comments of a project just opened, held against its words: a stale stamp on words that still match is renewed. A
 * lost comment stays lost: the words at its spot can be those of an equal passage, and only the change that puts words
 * back can tell (K7.2). The same object when nothing changes; no revision moves, nothing is written.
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
    if (anchor.status !== "attached" || anchor.entryRevision === revision) return a;
    if (!docs.has(entry.id)) docs.set(entry.id, readEntryDocument(entry));
    const doc = docs.get(entry.id);
    if (!doc || !resolveCommentAnchor(a, doc)) return a;
    changed = true;
    return { ...a, anchor: { ...anchor, entryRevision: revision } };
  });
  return changed ? { ...p, annotations } : p;
}

/**
 * A version about to be restored whole over `live`: its comments stand in its own words, so they get the stamp their
 * section will have (a section with the same words keeps the one it has). Else the change looks for them as if they
 * were the live text's. So does the spot of deleted words, when it is of the version's own text (K7.1).
 */
export function forRestore(version: Project, live: Project): Project {
  const theirs = new Map(version.entries.map((e) => [e.id, e]));
  const docs = new Map<string, { size: number; stamp: number } | null>();
  const sectionOf = (id: string) => {
    const [now, next] = [live.entries.find((e) => e.id === id), theirs.get(id)];
    const [was, doc] = [now && readEntryDocument(now), next && readEntryDocument(next)];
    return was && doc ? { size: doc.content.size, stamp: (now!.contentRevision ?? 0) + (was.eq(doc) ? 0 : 1) } : null;
  };
  return !version.annotations ? version : { ...version, annotations: version.annotations.map((a) => {
    const { anchor } = a;
    if (!anchor || (anchor.status === "detached" && !anchor.lost)) return a;
    if (!docs.has(a.entryId)) docs.set(a.entryId, sectionOf(a.entryId));
    const section = docs.get(a.entryId);
    if (!section || (anchor.lost && (anchor.entryRevision !== (theirs.get(a.entryId)!.contentRevision ?? 0) || anchor.from > section.size))) return a;
    return { ...a, anchor: { ...anchor, entryRevision: section.stamp } };
  }) };
}
