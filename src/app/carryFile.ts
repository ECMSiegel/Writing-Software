import type { RefObject } from "react";
import { writeCameIn } from "../carry/lastCopy";
import { lackedWords, saveCompleteCopy } from "../carry/saveCopy";
import type { Project } from "../model";
import { recoveredProject } from "../organization/duplicate";
import { readProjectArchive } from "../projectArchive";
import type { SaveQueue } from "../save-queue";
import { storage } from "../storage";
import { saveEverything } from "./saveGate";

type CarryFileDeps = {
  queue: SaveQueue;
  current: RefObject<Project | null>;
  project: Project | null;
  setNotice(text: string): void;
  enter(project: Project, pending: boolean): void;
};

export function makeCarryFile({ queue, current, project, setNotice, enter }: CarryFileDeps) {
  const exportCompleteProject = async () => {
    const p = current.current ?? project;
    if (!p) return;
    const everything = await saveEverything();
    if (!everything.saved)
      return setNotice(
        "Your latest changes are not saved yet, so the file would miss them: " + everything.message +
          // A tab not opened yet with writing left from before only saves once it is opened.
          (everything.unsaved.includes(p.id) ? "" : " Open that project's tab, then try again."),
      );
    try {
      const { result, missing } = await saveCompleteCopy({ id: p.id, title: p.title, record: true });
      if (result.outcome === "cancelled") return;
      if (result.outcome === "failed") throw result.message;
      setNotice((result.outcome === "saved" ? `Saved to ${result.path}.` : "A copy was handed to your browser.") + lackedWords(missing));
    } catch (e) {
      setNotice("A copy could not be made: " + (e instanceof Error ? e.message : String(e)));
    }
  };
  const importProject = async (file: File) => {
    const text = await file.text();
    const { project: p, assets } = await readProjectArchive(text);
    await queue.flush();
    const imported: Project = recoveredProject(p);
    await storage.createProjectWithAssets(imported, assets);
    writeCameIn(imported.id, imported.revision);
    await queue.safeToLeave(current.current?.id); // a project opened and typed in while the file was read
    queue.open(imported.id, imported);
    enter(imported, false);
  };
  return { exportCompleteProject, importProject };
}
