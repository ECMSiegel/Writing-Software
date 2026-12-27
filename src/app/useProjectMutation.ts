import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import { hintFor } from "../actions/registry";
import type { NoticeAction } from "../components/Notice";
import { dropUndo, postNotice } from "../components/noticeQueue";
import { applyArrival, requestArrival } from "../editor/arrival";
import { withCommentRevisions } from "../editor/commentAnchors";
import { followCaret, relativeLine } from "../editor/restorePlace";
import { now, type Entry, type Project } from "../model";
import { normalized } from "../organization/groups";
import type { SaveQueue } from "../save-queue";
import { editsHeld, isComposing, noteRefusedEdit, STILL_TYPING } from "./saveGate";
import type { Split } from "../split";
import { applyPatch, canApply, diffProject, LATER_TYPING, withPlaces, type Direction } from "../undo/patch";
import type { ChangeOptions } from "../undo/stack";
import { clearRedo, dropItem, findStep, markPort, marksToSteps, moveItem, newestEligible, onStepApplied, pushStep, setKnownRevision, setUndoProject, type Passage, type Step } from "../undo/timeline";
import { countForTrial, type KeptHistory, type useSectionScroll } from "./useSectionScroll";
import type { WriterBridge } from "./writerBridge";

// Every change to the open project goes through here: `apply` puts a project on screen and in the save
// queue, `mutate` makes the next revision (with its undo step), `performUndo` and `performRedo` take the newest step
// that can be done, and `notifyUndo` offers one step in a notice. `mutate` keeps one identity for the life of
// the app (an editor's ready callback captures it once), so every dependency must be a ref, a state setter or
// a function that only reads those.
type Deps = {
  current: MutableRefObject<Project | null>;
  queue: SaveQueue;
  setProject: Dispatch<SetStateAction<Project | null>>;
  setActive: Dispatch<SetStateAction<string>>;
  setSplit: Dispatch<SetStateAction<Split | null>>;
  setNotice: (text: string, action?: NoticeAction, opts?: { first?: boolean }) => void;
  remountEditors: () => void;
  sectionScrollRef: MutableRefObject<ReturnType<typeof useSectionScroll> | null>;
  keptHistory: MutableRefObject<KeptHistory | null>;
  splitRef: MutableRefObject<Split | null>;
  activeRef: MutableRefObject<string>;
  structuralSelect: MutableRefObject<boolean>;
  paneEditors: MutableRefObject<Record<string, Editor | null>>;
  pendingJump: MutableRefObject<{ id: string; entryId: string } | null>;
  pendingContentChange: WriterBridge["pendingContentChange"];
};

// Read off the hook, not written out: a declared `=> void` would accept a `mutate` that returns something.
export type Mutate = ReturnType<typeof useProjectMutation>["mutate"];

export function useProjectMutation({
  current, queue, setProject, setActive, setSplit, setNotice,
  remountEditors, sectionScrollRef, keptHistory, splitRef, activeRef, structuralSelect, paneEditors,
  pendingJump, pendingContentChange,
}: Deps) {
  /** The last change drew the open editors again. */
  const drawnAgain = useRef(false);
  const apply = useCallback(
    (p: Project) => {
      if (editsHeld()) {
        noteRefusedEdit();
        return;
      }
      if (current.current?.id !== p.id) {
        pendingJump.current = null;
        pendingContentChange.current = null;
        setSplit(null);
        setUndoProject(p.id);
      }
      setKnownRevision(p);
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
      undo?: ChangeOptions,
    ): number | null => {
      if (editsHeld()) {
        noteRefusedEdit();
        return null;
      }
      const p = current.current;
      // The id of the undo step this change made, or folded into.
      let step: number | null = null;
      if (p) {
        if (edit?.transaction.docChanged && !isHistoryTransaction(edit.transaction)) clearRedo(p.id); // typing ends Redo
        // HS9: every edit keeps project.order grouped by sidebar section order (no-op without custom sections).
        // Worked out before the undo entry is pushed, so a change that throws leaves no entry behind.
        // An undo restore is taken as it is: comments come back exactly as they were (MY11d).
        countForTrial("mutate");
        const changed = normalized(change(p));
        const next = { ...(undo?.restore ? changed : withCommentRevisions(p, changed, edit)), revision: p.revision + 1, updatedAt: now() };
        if (undo?.undo)
          step = pushStep({
            label: undo.label ?? "Change",
            before: undo.from ?? p,
            afterProject: next,
            // When one editor transaction also changes project metadata (for
            // example deleting an empty footnote marker and its record), that
            // single user action belongs to the project undo entry.
            at: Math.max(Date.now(), (edit?.transaction.time ?? 0) + 1),
            discrete: undo.discrete ?? !undo.label,
            group: undo.group,
            place: undo.place,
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
          let stale = shown.filter((id) => {
            const before = p.entries.find((e) => e.id === id);
            if (!before) return false;
            const after = next.entries.find((e) => e.id === id);
            if (!after) return !mode || id === activeRef.current || panes.includes(id);
            return after.content !== before.content && JSON.stringify(after.content) !== JSON.stringify(before.content);
          });
          if (stale.length && undo?.keepEditors) stale = markPort()?.syncContent(stale, next) ?? stale;
          if (stale.length) {
            if (undo?.restore) {
              keepCaret(next);
              marksToSteps(p.id, ({ editorId }) => !!markPort()?.onScreen(editorId));
            }
            drawnAgain.current = true;
            remountEditors();
          }
        }
      }
      return step;
    },
    [apply],
  );
  /** The section being written in. The button that was pressed may have the keyboard. */
  function writtenIn(): [string, Editor] | [] {
    const live = Object.entries(paneEditors.current).filter((e): e is [string, Editor] => !!e[1] && !e[1].isDestroyed);
    return live.find(([, e]) => e.view.hasFocus()) ?? live.find(([key]) => key === activeRef.current) ?? [];
  }
  /** ... about to be drawn again with the words of `next`: the caret stays in its words. */
  function keepCaret(next: Project) {
    const [id, editor] = writtenIn();
    const entry = next.entries.find((e) => e.id === id);
    if (!editor || !entry) return;
    const pos = caretAfter(editor, entry);
    requestArrival({ projectId: next.id, entryId: entry.id, from: "undo", select: { from: pos, to: pos }, focus: takesKeyboard() });
  }
  const takesKeyboard = () => !document.activeElement?.matches("input, textarea");
  /** The section was changed in the editor on screen: the writer goes to its caret, with the keyboard. */
  const comeBack = (entryId: string, editor: Editor, from: "undo" | "jump") =>
    void applyArrival(editor, { projectId: current.current!.id, entryId, from, focus: takesKeyboard() });
  /**
   * Move to Fragments: after undo the passage is selected again, after redo the caret stands where the cut left it.
   * False: it is not on screen, and the writer is not taken there.
   */
  function backTo({ entryId, from, to, caret }: Passage, dir: Direction): boolean {
    const projectId = current.current!.id;
    // The page on screen is gone (the fragment's own, undone from there): on to the section of the passage.
    const gone = !current.current!.entries.some((e) => e.id === activeRef.current);
    const editor = paneEditors.current[entryId];
    if (!gone && (!editor || editor.isDestroyed)) return false;
    if (gone) setActive(entryId);
    const arrival = { projectId, entryId, from: "undo" as const, select: dir === "undo" ? { from, to } : { from: caret, to: caret } };
    // An editor about to be drawn (again) takes it when it is there.
    if (gone || drawnAgain.current) requestArrival({ ...arrival, focus: true });
    else {
      // The view is not moved: the text above the passage is what it was, so the passage is where it was. Only one off
      // screen is brought into view, but not in Scroll through sections, where an undo leaves the view (SC-10): there it is
      // not selected either, or the next letter would replace words the writer does not see.
      const slot = editor!.view.dom.closest(".section-slot");
      const line = (pos: number) => relativeLine(editor!, slot!.closest<HTMLElement>(".writer-scroll")!, pos) ?? -1;
      if (slot && (line(arrival.select.from) >= 1 || line(arrival.select.to) <= 0)) return false;
      applyArrival(editor!, { ...arrival, focus: takesKeyboard() }, { only: "caret" });
      if (!slot) followCaret(editor!);
    }
    return true;
  }
  /** Why the step cannot be done now; null when all of it can. Nothing is changed by asking (K6.7). */
  const whyNot = (step: Step, dir: Direction): string | null => {
    const can = canApply(current.current!, step.patch, dir);
    if (!can.ok) return can.why;
    return step.events?.some((e) => !markPort()?.canStep(e.editorId, dir)) ? LATER_TYPING : null;
  };
  /** Why a press did nothing: said at once, before any notice that is up. */
  const answer = (text: string) => setNotice(text, undefined, { first: true });
  const refuse = (step: Step, why: string, dir: Direction, more = false) =>
    answer(`Could not ${dir} “${step.label}”. ${why}` + (!more ? "" : dir === "undo"
      ? ` Press ${hintFor("edit.undo")} again to undo the change before it.`
      : ` Press ${hintFor("redo")} again to redo the next one.`));
  const applyStep = (step: Step, dir: Direction) => {
    const before = current.current!;
    drawnAgain.current = false;
    // The editors' own share first; what they put back is then already there for the patch. An editor that is gone, or
    // has nothing left of it, has no share in the step from now on.
    const events = step.events?.filter(({ editorId }) => markPort()?.[dir](editorId, true));
    mutate((p) => {
      const next = applyPatch(p, step.patch, dir);
      const [was, is] = [p, next].map(({ entries }) => new Map(entries.map((e) => [e.id, e.content])));
      // An editor goes with its section; one kept off the page also when the step gives the section other words without it.
      marksToSteps(p.id, ({ sectionId, editorId }) => !is.has(sectionId) || (is.get(sectionId) !== was.get(sectionId) &&
        !markPort()?.onScreen(editorId) && !events?.some((e) => e.editorId === editorId)));
      return next;
    }, undefined, { restore: true, undo: false, keepEditors: true });
    moveItem(before.id, { ...step, patch: withPlaces(step.patch, before, dir), events: events?.length ? events : undefined }, dir);
    const was = new Map(before.entries.map((e) => [e.id, e.content]));
    const changed = current.current!.entries.filter((e) => was.has(e.id) && was.get(e.id) !== e.content).map((e) => e.id);
    const [id, editor] = writtenIn();
    const atPassage = !!step.place && backTo(step.place, dir);
    if (!atPassage && id && editor && changed.length && !drawnAgain.current && (changed.includes(id) || !editor.view.hasFocus())) comeBack(id, editor, "undo");
    sectionScrollRef.current?.afterUndo(current.current);
    // An undo can remove the section that was open (undoing a split): move to one that still exists.
    setActive((a) => current.current?.entries.some((e) => e.id === a) ? a : (current.current?.order[0] ?? ""));
  };
  /** One press: the newest change that can be taken, or the reason why the newest cannot. False: there is nothing. */
  const perform = (dir: Direction): boolean => {
    // While edits are held the project takes no change: the press is counted as refused, and nothing else happens.
    if (editsHeld()) return noteRefusedEdit(), true;
    // Nor in the middle of a composed letter: the browser would put it back into the changed text.
    if (isComposing()) return answer(STILL_TYPING), true;
    const id = current.current?.id;
    for (let next; id && (next = newestEligible(id, dir, (step) => whyNot(step, dir))); ) {
      const { item, why, more } = next;
      if (item.kind === "step") {
        if (why === null) applyStep(item, dir);
        else refuse(item, why, dir, more);
        return true;
      }
      const before = current.current!;
      if (!markPort()![dir](item.editorId)) {
        dropItem(id, item); // the editor no longer has that change
        continue;
      }
      moveItem(id, { ...item, patch: dir === "undo" ? diffProject(current.current!, before) : item.patch }, dir);
      const editor = paneEditors.current[item.sectionId];
      // With the keyboard in it, the editor has scrolled to its caret itself.
      if (editor && !editor.isDestroyed && !editor.view.hasFocus()) comeBack(item.sectionId, editor, "jump");
      return true;
    }
    return false;
  };
  const performUndo = (): boolean => perform("undo");
  const performRedo = (): boolean => perform("redo");
  /** Takes back exactly this step, wherever it stands in the history of the open project. */
  const undoStep = (projectId: string, stepId: number): boolean => {
    const found = current.current?.id === projectId ? findStep(projectId, stepId) : null;
    if (!found) return false;
    if (editsHeld()) return noteRefusedEdit(), false;
    if (isComposing()) return answer(STILL_TYPING), false; // as in `perform`
    const why = found.waits ? LATER_TYPING : whyNot(found.step, "undo");
    if (why === null) applyStep(found.step, "undo");
    else refuse(found.step, why, "undo");
    return why === null;
  };
  // The notice goes when its step is undone or a newer step is made. For a newer step it goes a moment later, so
  // that step's own notice (`notifyUndo`, next) takes its place and no waiting notice gets in between.
  useEffect(() => onStepApplied(({ kind, stepId }) => {
    const drop = () => dropUndo((u) => u.scope === "library" || (kind === "undo" ? u.stepId !== stepId : u.stepId >= stepId));
    if (kind === "push") queueMicrotask(drop);
    else if (kind === "undo") drop();
  }), []);
  const notifyUndo = (text: string, stepId?: number | null) => {
    const sentence = text.replace(/\.$/, "") + ".";
    const projectId = current.current?.id;
    if (!projectId || stepId == null) return setNotice(sentence);
    const run = () => void undoStep(projectId, stepId);
    postNotice({ text: sentence, action: { label: "Undo", run }, undoFor: { scope: projectId, stepId } });
  };
  return { apply, mutate, performUndo, performRedo, undoStep, notifyUndo };
}

/** Where the caret of `editor` stands once the section holds the words of `entry`: moved by what changed before it. */
function caretAfter({ state }: Editor, entry: Entry): number {
  const { from } = state.selection;
  const next = state.schema.nodeFromJSON(entry.content).content;
  const start = state.doc.content.findDiffStart(next);
  const end = state.doc.content.findDiffEnd(next);
  if (start === null || !end || from <= start) return from;
  return from >= end.a ? from + end.b - end.a : start;
}
