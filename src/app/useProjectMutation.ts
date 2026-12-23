import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import type { AppContext } from "../actions/context";
import type { NoticeAction } from "../components/Notice";
import { withCommentRevisions } from "../editor/commentAnchors";
import { now, type Project } from "../model";
import { normalized } from "../organization/groups";
import type { SaveQueue } from "../save-queue";
import type { Split } from "../split";
import { clearUndo, onUndone, pushUndo, recordEditorTransaction, undoLast } from "../undo/stack";
import { countForTrial, type KeptHistory, type useSectionScroll } from "./useSectionScroll";

// Every change to the open project goes through here: `apply` puts a project on screen and in the save
// queue, `mutate` makes the next revision (with its undo entry), `undoProject` takes the last one back and
// `notifyUndo` offers that in a notice. `mutate` keeps one identity for the life of the app (an editor's
// ready callback captures it once), so every dependency must be a ref, a state setter or a function that
// only reads those.
type Deps = {
  current: MutableRefObject<Project | null>;
  queue: SaveQueue;
  setProject: Dispatch<SetStateAction<Project | null>>;
  setActive: Dispatch<SetStateAction<string>>;
  setSplit: Dispatch<SetStateAction<Split | null>>;
  setReattachment: (value: null) => void;
  setNoticeState: (value: { text: string; action?: NoticeAction } | null) => void;
  setNotice: (text: string, action?: NoticeAction) => void;
  remountEditors: () => void;
  sectionScrollRef: MutableRefObject<ReturnType<typeof useSectionScroll> | null>;
  keptHistory: MutableRefObject<KeptHistory | null>;
  splitRef: MutableRefObject<Split | null>;
  activeRef: MutableRefObject<string>;
  structuralSelect: MutableRefObject<boolean>;
  paneEditors: MutableRefObject<Record<string, Editor | null>>;
  pendingUndoFocus: MutableRefObject<{ id: string; pos: number } | null>;
  pendingJump: MutableRefObject<{ id: string; entryId: string } | null>;
  pendingContentChange: MutableRefObject<{
    projectId: string;
    entryId: string;
    amend: (project: Project) => Project;
    undoLabel?: string;
  } | null>;
  undoNoticeRevision: MutableRefObject<number | null>;
};

// Read off the hook, not written out: a declared `=> void` would accept a `mutate` that returns something.
export type Mutate = ReturnType<typeof useProjectMutation>["mutate"];

export function useProjectMutation({
  current, queue, setProject, setActive, setSplit, setReattachment, setNoticeState, setNotice,
  remountEditors, sectionScrollRef, keptHistory, splitRef, activeRef, structuralSelect, paneEditors,
  pendingUndoFocus, pendingJump, pendingContentChange, undoNoticeRevision,
}: Deps) {
  const apply = useCallback(
    (p: Project) => {
      if (undoNoticeRevision.current !== null) {
        undoNoticeRevision.current = null;
        setNoticeState(null);
      }
      if (current.current?.id !== p.id) {
        pendingJump.current = null;
        pendingContentChange.current = null;
        setReattachment(null);
        setSplit(null);
        clearUndo();
      }
      current.current = p;
      setProject(p);
      countForTrial("enqueue");
      queue.enqueue(p);
    },
    [queue],
  );
  const mutate = useCallback(
    (
      change: (p: Project) => Project,
      edit?: { entryId: string; transaction: Transaction },
      undo?: { label?: string; undo?: boolean; restore?: boolean; discrete?: boolean; group?: string },
    ) => {
      const p = current.current;
      if (p) {
        if (edit?.transaction.docChanged)
          recordEditorTransaction(edit.entryId, edit.transaction.time || Date.now());
        // HS9: every edit keeps project.order grouped by sidebar section order (no-op without custom sections).
        // Worked out before the undo entry is pushed, so a change that throws leaves no entry behind.
        // An undo restore is taken as it is: comments come back exactly as they were (MY11d).
        countForTrial("mutate");
        const changed = normalized(change(p));
        const next = { ...(undo?.restore ? changed : withCommentRevisions(p, changed, edit)), revision: p.revision + 1, updatedAt: now() };
        if (undo?.undo)
          pushUndo({
            label: undo.label ?? "Change",
            before: p,
            after: p.revision + 1,
            // When one editor transaction also changes project metadata (for
            // example deleting an empty footnote marker and its record), that
            // single user action belongs to the project undo entry.
            at: Math.max(Date.now(), (edit?.transaction.time ?? 0) + 1),
            discrete: undo.discrete,
            group: undo.group,
          });
        // SC-13: a split or merge that changed the caret's section reveals the section it selects (else the view stays).
        structuralSelect.current = (undo?.label === "Split section" || undo?.label === "Merge sections") &&
          next.entries.find((e) => e.id === activeRef.current)?.content !== p.entries.find((e) => e.id === activeRef.current)?.content;
        apply(next);
        if (edit) keptHistory.current?.edited(edit.entryId);
        else keptHistory.current?.changed(p, next);
        // A change that does not come from an editor but alters (or removes) a section an editor is
        // showing, such as a split or merge, must reload that editor; otherwise it keeps the old text and
        // can write it back. Changes that leave every shown section's text alone (settings, rulers,
        // renames, comments, footnote text) never remount, so focus and the editor's own undo stay.
        if (!edit) {
          const open = splitRef.current;
          const scroll = sectionScrollRef.current;
          const panes = open ? open.panes.flatMap((pane) => (pane.kind === "entry" ? [pane.id] : [])) : [activeRef.current];
          const mode = scroll?.state === "on";
          const shown = mode && scroll ? scroll.liveIds() : panes;
          // SC-10b: in the mode a removed section's body simply goes (its writes are dropped: no entry, no mount), so
          // only the caret's or a split pane's removed section reloads, as before SC-10.
          const stale = shown.some((id) => {
            const before = p.entries.find((e) => e.id === id);
            if (!before) return false;
            const after = next.entries.find((e) => e.id === id);
            if (!after) return !mode || id === activeRef.current || panes.includes(id);
            return after.content !== before.content && JSON.stringify(after.content) !== JSON.stringify(before.content);
          });
          if (stale) remountEditors();
        }
      }
    },
    [apply],
  );
  const undoProject = () => {
    const p = current.current;
    if (!p) return false;
    const structuralUndo = sectionScrollRef.current?.undoesRemoval(p) ?? false;
    const undone = undoLast({
      project: p,
      mutate: (change, opts) => mutate(change, undefined, opts),
    } as AppContext);
    // Open editors (both split panes) may hold content the undo just replaced, for example a
    // footnote marker stripped from the page; remount them from the restored project.
    if (undone && !structuralUndo) remountEditors();
    return undone;
  };
  // Any app-level undo (Cmd+Z, toolbar, palette, menu, notice) that changed a section's text reloads
  // both split panes from the restored project, so neither can save its old text over the restore.
  useEffect(() => onUndone(({ contentChanged }) => {
    sectionScrollRef.current?.afterUndo(current.current);
    // An undo can remove the section that was open (undoing a split): move to one that still exists.
    setActive((a) => current.current?.entries.some((e) => e.id === a) ? a : (current.current?.order[0] ?? ""));
    if (!contentChanged) return;
    const id = Object.keys(paneEditors.current).find((key) => {
      const editor = paneEditors.current[key];
      return editor && !editor.isDestroyed && editor.view.hasFocus();
    });
    const focused = id ? paneEditors.current[id] : null;
    pendingUndoFocus.current = id && focused ? { id, pos: focused.state.selection.from } : null;
    remountEditors();
  }), []);
  const notifyUndo = (text: string) => {
    const revision = current.current?.revision;
    if (revision === undefined) return setNotice(text);
    undoNoticeRevision.current = revision;
    setNoticeState({
      text: `${text.replace(/\.$/, "")}. Undo is available until the next project change.`,
      action: {
        label: "Undo",
        run: () => {
          if (current.current?.revision === revision) undoProject();
          undoNoticeRevision.current = null;
          setNoticeState(null);
        },
      },
    });
  };
  return { apply, mutate, undoProject, notifyUndo };
}
