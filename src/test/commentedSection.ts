import { getSchema, type JSONContent } from "@tiptap/core";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { createCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import type { Annotation, Project } from "../model";

export const schema = getSchema(documentExtensions());
const STAMP = "2026-12-22T12:00:00.000Z";

type Now = { state: EditorState; project: Project };

/** A project of one section at revision 4, one comment "c" on [from, to), and the section's editor state. */
export function commentedSection(content: JSONContent, from: number, to: number, id: string, entryId: string): Now {
  const doc = schema.nodeFromJSON(content);
  const annotation: Annotation = {
    id: "c", entryId, quote: doc.textBetween(from, to, "\n"), text: "Check", resolved: false, createdAt: STAMP,
    kind: "comment", anchor: createCommentAnchor(doc, from, to, 4)!,
  };
  const project = {
    id, title: "C1", createdAt: STAMP, updatedAt: STAMP, revision: 1, order: [entryId],
    entries: [{ id: entryId, kind: "section", title: "One", content, contentRevision: 4, text: "", updatedAt: STAMP, origin: null }],
    annotations: [annotation],
  } as Project;
  return { state: EditorState.create({ doc }), project };
}

/** One change of the first section as the app hands it on: the new content with its own transaction. */
export function change(now: Now, edit: (tr: Transaction) => Transaction): Now {
  const transaction = edit(now.state.tr);
  const entryId = now.project.entries[0].id;
  const next = { ...now.project, entries: now.project.entries.map((e) => e.id === entryId ? { ...e, content: transaction.doc.toJSON() } : e) };
  return { state: now.state.apply(transaction), project: withCommentRevisions(now.project, next, { entryId, transaction }) };
}
