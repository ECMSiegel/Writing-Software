import { useLayoutEffect, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Project } from "../model";
import { requestArrival } from "../editor/arrival";
import { focusMounted } from "../editor/restorePlace";
import type { RevealCaret } from "../editor/reveal";
import { OPEN_FIND_EVENT, openFind, takePendingFind } from "../editor/find";
import type { ScrollState } from "./sectionScroll";

export type PendingReveal = { projectId: string; entryId: string; caret: "start" | "keep" };

/**
 * SC-16: jumps (a row or rail line, Go to, a comment's passage, Find from the Projects page or the sidebar) reach their
 * section. In "Scroll through sections" a jump is SC-23's reveal, and its selection (`after`) is made once the section
 * is in view; a Find asked for from outside a writer goes the same way. Returns `visit`: the jump, revealed in the
 * scrolling view, else opened, with `after` run at once when the section's editor is already shown. `visit` returns
 * true when `after` is taken care of; otherwise the caller's own pending ref waits for the editor, as before. An ordinary
 * open ("start") takes the keyboard and goes back to where the section was left.
 */
export function useSectionJumps(
  project: Project | null,
  pendingReveal: MutableRefObject<PendingReveal | null>,
  { state, revealSection, openSection }: {
    state: ScrollState;
    revealSection: (id: string, caret: RevealCaret, jump?: boolean, after?: (editor: Editor) => void) => void;
    openSection: (id: string, caret: RevealCaret) => void;
  },
  openEntry: (id: string) => void,
  editorFor: (id: string) => Editor | null,
) {
  useLayoutEffect(() => {
    const target = pendingReveal.current;
    if (state !== "on") {
      if (state === "inactive" || !target || target.projectId !== project?.id) return;
      pendingReveal.current = null;
      // The sections came back in a split, not in the scrolling view: an ordinary open.
      if (target.caret === "start") requestArrival({ ...target, from: "open", focus: true });
      return;
    }
    const takeFind = (id: string) => {
      const query = takePendingFind(id);
      if (query === null) return false;
      revealSection(id, "keep", true, (editor) => openFind(editor, query));
      return true;
    };
    const onFind = () => {
      for (const entry of project?.entries ?? [])
        if (entry.kind === "section" && project?.order.includes(entry.id) && takeFind(entry.id)) break;
    };
    window.addEventListener(OPEN_FIND_EVENT, onFind, true);
    if (target?.projectId === project?.id && target) {
      pendingReveal.current = null;
      if (!takeFind(target.entryId)) openSection(target.entryId, target.caret);
    }
    onFind();
    return () => window.removeEventListener(OPEN_FIND_EVENT, onFind, true);
  }, [project, pendingReveal, state, revealSection, openSection]);

  return (id: string, caret: "start" | "keep", after?: (editor: Editor) => void): boolean => {
    const scrolled = !!project?.order.includes(id);
    if (scrolled && state === "on") {
      if (after) revealSection(id, caret, true, after);
      else openSection(id, caret); // A5: back to where it was left
      return true;
    }
    if (scrolled && state === "inactive" && project) pendingReveal.current = { projectId: project.id, entryId: id, caret };
    const shown = editorFor(id);
    const returns = caret === "start" && project && !(scrolled && state === "inactive");
    if (returns && !shown) requestArrival({ projectId: project.id, entryId: id, from: "open", focus: true });
    openEntry(id);
    if (returns && shown) focusMounted(shown); // on screen already: only the keyboard
    if (shown && after) after(shown);
    return !!shown;
  };
}
