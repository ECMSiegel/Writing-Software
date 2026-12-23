import type { RefObject } from "react";
import type { Project } from "../model";
import { recoveredProject } from "../organization/duplicate";
import { createProjectArchive, readProjectArchive } from "../projectArchive";
import type { SaveQueue } from "../save-queue";
import { storage } from "../storage";

type CarryFileDeps = {
  queue: SaveQueue;
  current: RefObject<Project | null>;
  project: Project | null;
  download(name: string, data: string, type: string): void;
  enter(project: Project, pending: boolean): void;
};

export function makeCarryFile({ queue, current, project, download, enter }: CarryFileDeps) {
  const exportCompleteProject = async () => {
    await queue.flush();
    const p = current.current ?? project;
    if (!p) return;
    const archive = await createProjectArchive(p, (id) => {
      const source = p.research?.sources.find((item) => item.snapshot?.assetId === id);
      return source
        ? storage.readPageCopy(p.id, source.id, id)
        : storage.readAsset(p.id, id);
    });
    download(p.title + ".json", archive, "application/json");
  };
  const importProject = async (file: File) => {
    const text = await file.text();
    const { project: p, assets } = await readProjectArchive(text);
    await queue.flush();
    const imported: Project = recoveredProject(p);
    await storage.createProjectWithAssets(imported, assets);
    queue.open(imported.id, imported);
    enter(imported, false);
  };
  return { exportCompleteProject, importProject };
}
