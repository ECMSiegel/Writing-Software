import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { Project } from "../model";
import { wordsOf, type SaveQueue } from "../save-queue";
import { storage } from "../storage";
import type { NoticeAction } from "../components/Notice";
import { trashInOrder } from "../actions/trashOrder";
import { projectSelectionLabels } from "../actions/defs/projectSelection";
import { setAsideProject } from "../native/trash";
import { dropTimeline, setUndoProject } from "../undo/timeline";
import { forgetProjectText } from "../research/pdf/documentText";
import { trashUndo } from "./trashUndo";
import { trashedJournal, trashedNotice } from "./recoveryChoices";
import { markSetAside } from "./setAside";
import { forgetLastProject } from "./sessionState";
import type { Destination } from "./destinations";

type ProjectTrashDeps = {
  queue: SaveQueue;
  current: MutableRefObject<Project | null>;
  tabsRef: MutableRefObject<{ id: string; title: string }[]>;
  saveAll: () => Promise<void>;
  refreshLibrary: () => Promise<void>;
  setTabs: Dispatch<SetStateAction<{ id: string; title: string }[]>>;
  setProject: Dispatch<SetStateAction<Project | null>>;
  resetPanels: (to: Destination) => void;
  setNotice: (text: string, action?: NoticeAction) => void;
  setError: (text: string) => void;
};

/** Moving one project, or a selection of them, to Recently deleted. */
export function makeProjectTrash({
  queue, current, tabsRef, saveAll, refreshLibrary, setTabs, setProject, resetPanels, setNotice, setError,
}: ProjectTrashDeps): { trashProject(id: string): Promise<void>; trashProjects(ids: string[]): Promise<void> } {
  // One Trash path: save first, snapshot, set aside with its date, and only then tidy up.
  // Returns whether the deletion date was saved. Shared by one project and a selection (MY58b).
  // `copies` gathers where a journal the project left behind is now kept, for the notice.
  const setAsideOne = (id: string, copies: string[]) => {
    const leftover = trashedJournal(); // E4: a journal left behind is kept before anything is set aside
    return trashInOrder(id, {
      flush: async () => {
        if (current.current?.id === id) return saveAll();
        await queue.flush();
        // Its readable copies may still be waiting to be written, and nothing writes them once it is set aside. The
        // project itself is saved, and putting it back writes them anew: a copy that fails does not stop this.
        await storage.flushMirrors(id).catch(() => {});
      },
      snapshot: async (pid, name) => {
        await storage.snapshot(pid, name);
        await leftover.keep(pid);
      },
      setAside: setAsideProject,
      afterSetAside: () => {
        const copy = leftover.clear();
        if (copy) copies.push(copy);
        forgetLastProject(id);
        if (tabsRef.current.some((t) => t.id === id)) markSetAside(id);
        setTabs((tabs) => tabs.filter((t) => t.id !== id));
        dropTimeline(id);
        forgetProjectText(id);
        if (current.current?.id === id) {
          setUndoProject(null);
          current.current = null;
          setProject(null);
          resetPanels("manuscript");
        }
      },
    });
  };
  const trashProject = async (id: string) => {
    setError("");
    try {
      const copies: string[] = [];
      const dated = await setAsideOne(id, copies);
      // The project has moved: a list that cannot be read now must not take the notice and its Undo (as for several).
      await refreshLibrary().catch((e) => setError(wordsOf(e)));
      const said = dated ? "Moved to Recently deleted" : "Moved to Recently deleted, but the deletion date could not be saved.";
      setNotice(trashedNotice(said, copies), trashUndo([id], refreshLibrary, setError));
    } catch (e) {
      setError(wordsOf(e));
    }
  };
  // A selection: one notice and one Undo that restores every project set aside before any failure.
  const trashProjects = async (ids: string[]) => {
    setError("");
    const done: string[] = [];
    const copies: string[] = [];
    let undated = false;
    let failure = "";
    for (const id of ids) {
      try {
        if (!(await setAsideOne(id, copies))) undated = true;
        done.push(id);
      } catch (e) {
        failure = wordsOf(e);
        break;
      }
    }
    try {
      await refreshLibrary();
    } catch (e) {
      failure ||= wordsOf(e);
    }
    if (done.length) {
      const said = undated ? projectSelectionLabels.trashedUndated(done.length) : projectSelectionLabels.trashed(done.length);
      setNotice(trashedNotice(said, copies), trashUndo(done, refreshLibrary, setError));
    }
    if (failure) setError(failure);
  };
  return { trashProject, trashProjects };
}
