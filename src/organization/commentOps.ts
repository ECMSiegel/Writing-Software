import { now, type Annotation, type CommentAnchor, type Project } from "../model";

// What a writer does to a comment (card C4). Each function answers a new project, or the same one when there is no
// such comment. The caller makes it a step of undo: mutate(change, undefined, { label, undo: true, discrete: true }).
// Without `discrete`, two steps under one label within a second become one (undo/timeline.ts).

export const COMMENT_LABELS = {
  add: "Add comment",
  edit: "Edit comment",
  delete: "Delete comment",
  resolve: "Resolve comment",
  reopen: "Reopen comment",
  attach: "Attach comment",
} as const;

export function addComment(
  p: Project,
  { id = crypto.randomUUID(), entryId, quote, text, anchor, kind = "comment" }:
    { id?: string; entryId: string; quote: string; text: string; anchor?: CommentAnchor; kind?: "comment" | "task" },
): Project {
  const comment: Annotation = { id, entryId, quote, text, resolved: false, createdAt: now(), kind, ...(anchor ? { anchor } : {}) };
  return { ...p, annotations: [...(p.annotations ?? []), comment] };
}

const has = (p: Project, id: string) => !!p.annotations?.some((a) => a.id === id);
const change = (p: Project, id: string, fields: Partial<Annotation>): Project =>
  has(p, id) ? { ...p, annotations: p.annotations!.map((a) => (a.id === id ? { ...a, ...fields } : a)) } : p;

export const editComment = (p: Project, id: string, text: string): Project => change(p, id, { text });
export const setResolved = (p: Project, id: string, resolved: boolean): Project => change(p, id, { resolved });
export const deleteComment = (p: Project, id: string): Project =>
  has(p, id) ? { ...p, annotations: p.annotations!.filter((a) => a.id !== id) } : p;
/** Attach to selection: the writer chose these words. `entryId` is their section, whichever the comment was in. */
export const reattachComment = (p: Project, id: string, entryId: string, quote: string, anchor: CommentAnchor): Project =>
  change(p, id, { entryId, quote, anchor });
