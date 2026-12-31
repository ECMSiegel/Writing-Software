import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { Project } from "../model";
import type { SaveQueue } from "../save-queue";
import { forgetProjectText } from "../research/pdf/documentText";
import { dropTimeline, setUndoProject } from "../undo/timeline";
import type { Destination } from "./destinations";

type LeaveProjectDeps = {
  queue: SaveQueue;
  current: MutableRefObject<Project | null>;
  saveAll: () => Promise<void>;
  refreshLibrary: () => Promise<void>;
  run: (action: () => Promise<void>) => Promise<void>;
  setTabs: Dispatch<SetStateAction<{ id: string; title: string }[]>>;
  setProject: Dispatch<SetStateAction<Project | null>>;
  resetPanels: (to: Destination) => void;
};

/** Leaving the project on screen for the Projects page, and closing a project's tab. */
export function makeLeaveProject({
  queue, current, saveAll, refreshLibrary, run, setTabs, setProject, resetPanels,
}: LeaveProjectDeps): { goLibrary(): void; closeTab(id: string): void } {
  /** Reads the list for the Projects page, then leaves the project on screen. */
  const listAndLeave = async (leave: () => void) => {
    await queue.flush(); // typed while the readable copies were written
    const before = current.current?.revision;
    await refreshLibrary();
    await queue.safeToLeave(current.current?.id); // typed while the list was read (F6)
    const typed = current.current?.revision !== before;
    leave();
    if (typed) await refreshLibrary(); // that list was too early for those words
  };
  const goLibrary = () =>
    void run(async () => {
      await saveAll();
      await listAndLeave(() => {
        setUndoProject(null);
        current.current = null;
        setProject(null);
        resetPanels("manuscript");
      });
    });
  const closeTab = (id: string) =>
    void run(async () => {
      await queue.flush();
      const leave = () => {
        setTabs((t) => t.filter((x) => x.id !== id));
        dropTimeline(id);
        forgetProjectText(id);
        if (current.current?.id === id) {
          setUndoProject(null);
          current.current = null;
          setProject(null);
        }
      };
      if (current.current?.id === id) return listAndLeave(leave);
      await queue.safeToLeave(id);
      leave();
    });
  return { goLibrary, closeTab };
}
