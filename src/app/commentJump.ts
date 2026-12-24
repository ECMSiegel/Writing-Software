import type { MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import { migrateLegacyCommentAnchor, resolveCommentAnchor } from "../editor/commentAnchors";
import type { Annotation, Project } from "../model";
import type { Destination } from "./destinations";
import type { Mutate } from "./useProjectMutation";
import { showPassage } from "./useSectionScroll";

type Jump = { id: string; entryId: string };

/**
 * Puts the writer's selection on a comment's passage once its section's editor is mounted.
 * Runs only for the section the pending jump names; it clears the jump either way.
 */
export function resolvePendingJump({ editor, entryId, current, pendingJump, mutate, setNotice }: {
  editor: Editor;
  entryId: string;
  current: MutableRefObject<Project | null>;
  pendingJump: MutableRefObject<Jump | null>;
  mutate: Mutate;
  setNotice: (text: string) => void;
}): void {
  if (pendingJump.current?.entryId !== entryId) return;
  const annotation = current.current?.annotations?.find((a) => a.id === pendingJump.current?.id);
  pendingJump.current = null;
  const entry = current.current?.entries.find((e) => e.id === annotation?.entryId);
  if (!annotation || !entry) return;
  if (!annotation.quote) {
    editor.commands.focus("start");
    return;
  }
  // An old comment gets its place in the saved words, so what is saved is right whatever the editor holds.
  const migrated = migrateLegacyCommentAnchor(annotation, editor.schema.nodeFromJSON(entry.content), entry.contentRevision ?? 0);
  const range = migrated.anchor?.entryRevision === (entry.contentRevision ?? 0)
    ? resolveCommentAnchor(migrated, editor.state.doc) : null;
  if (!range) {
    setNotice("This comment needs a new passage selection. Use Reattach to selection in Comments.");
    return;
  }
  if (migrated !== annotation)
    mutate((p) => ({ ...p, annotations: p.annotations?.map((a) => a.id === annotation.id ? migrated : a) }), undefined, { undo: false });
  showPassage(editor, range);
}

/** The "Go to" of a comment card: opens its section in the manuscript and, unless `quiet`, says so. */
export function makeCommentJump({ pendingJump, pendingFootnote, visitSection, editorReady, setMode, setDestination, setNotice }: {
  pendingJump: MutableRefObject<Jump | null>;
  pendingFootnote: MutableRefObject<Jump | null>;
  visitSection: (id: string, caret: "start" | "keep", after?: (editor: Editor) => void) => boolean;
  editorReady: (editor: Editor | null, entryId: string) => void;
  setMode: (mode: "write" | "read") => void;
  setDestination: (to: Destination) => void;
  setNotice: (text: string) => void;
}): (annotation: Annotation, quiet?: boolean) => void {
  return (annotation, quiet) => {
    const jump = { id: annotation.id, entryId: annotation.entryId };
    pendingFootnote.current = pendingJump.current = null;
    if (!visitSection(jump.entryId, "keep", (editor) => { pendingJump.current = jump; editorReady(editor, jump.entryId); }))
      pendingJump.current = jump;
    setMode("write");
    setDestination("manuscript");
    if (!quiet) setNotice(annotation.quote ? "Opened commented passage." : "Opened section.");
  };
}
