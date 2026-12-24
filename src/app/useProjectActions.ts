import type { RefObject } from "react";
import { requestArrival } from "../editor/arrival";
import { previewWriting } from "../import/docxImport";
import { fileProject, parseLibrary } from "../library/folders";
import { now, validateProject, type Entry, type Project } from "../model";
import { commentsForDisplay, forRestore } from "../organization/healComments";
import { mergeMissingResearch } from "../organization/operations";
import { applyRestorePatch, type RestorePatch } from "../organization/revisionDiff";
import { sameStored, type SaveQueue } from "../save-queue";
import { applyNewProjectDefaults, newProjectTemplateId, startsFromBlank } from "../settings/defs/defaults";
import { storage } from "../storage";
import { repairForRestore } from "../tableRepair";
import { writingTemplates, type WritingTemplate } from "../templates";
import { buildProjectFromTemplate } from "../templates/buildProject";
import { clearRedo } from "../undo/timeline";
import type { Destination } from "./destinations";
import type { ImportDialogsProps } from "./ImportDialogs";
import type { NameDialog } from "./ProjectDialogs";
import { rememberLastProject } from "./sessionState";
import type { Mutate } from "./useProjectMutation";
import type { KeptHistory } from "./useSectionScroll";

type ProjectActionDeps = Pick<ImportDialogsProps, "run" | "importPreview" | "setImportPreview"> & {
  queue: SaveQueue;
  current: RefObject<Project | null>;
  enter(project: Project, pending: boolean): void;
  apply(project: Project): void;
  mutate: Mutate;
  keptHistory: RefObject<KeptHistory | null>;
  remountEditors(): void;
  openEntry(id: string): void;
  preview: Project | null;
  previewName: string;
  setPreview(value: null): void;
  setVersions(value: null): void;
  setSplit(value: null): void;
  setActive(id: string): void;
  setDestination(to: Destination): void;
  resetPanels(to: Destination): void;
  setNotice(text: string): void;
  setError(message: string): void;
  setQuery(query: string): void;
  setNameDialog(dialog: NameDialog): void;
  customTemplates: WritingTemplate[];
  startSession(project: Project): void;
  importAbort: RefObject<AbortController | null>;
  setImportBusy(value: ImportDialogsProps["importBusy"]): void;
};

// Compares complete JSON state without relying on Rust/JavaScript key order.
const signature = (value: unknown) => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item);

/**
 * Whether a safety copy holds what is on screen. The copy is as stored, the screen as shown (tasks as comments, anchors
 * healed), so both are compared converted (K7.6), and as the store reads back: it writes a missing field as null.
 */
export const sameShown = (copy: Project, shown: Project) => sameStored(commentsForDisplay(copy), commentsForDisplay(shown));

const KEPT_CHANGING = "The project kept changing while the safety snapshot was taken. Nothing was restored.";

type SafetyDeps = {
  flush(): Promise<unknown>;
  live(): Project | null;
  snapshot(id: string, name: string): Promise<string>;
  version(id: string, key: string): Promise<Project>;
};
/**
 * Takes a safety snapshot of the open project and reads it back. Answers with the project it holds: the writing that
 * is about to be replaced. If the project moved on meanwhile, it is taken again (never restore over writing the
 * snapshot lacks).
 */
export async function takeSafetySnapshot({ flush, live, snapshot, version }: SafetyDeps, name: string): Promise<Project> {
  const id = live()?.id;
  const same = () => {
    const open = live();
    if (!open || open.id !== id) throw new Error("This version belongs to another project. Nothing was restored.");
    return open;
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    await flush();
    const seen = same();
    const key = await snapshot(seen.id, name);
    const copy = await version(seen.id, key);
    if (same().revision !== seen.revision) continue;
    if (!sameShown(copy, seen))
      throw new Error("The safety snapshot did not match the current writing. Nothing was restored.");
    return seen;
  }
  throw new Error(KEPT_CHANGING);
}

export function useProjectActions({
  queue, current, run, enter, apply, mutate, keptHistory, remountEditors, openEntry,
  preview, previewName, setPreview, setVersions, setSplit, setActive,
  setDestination, resetPanels, setNotice, setError, setQuery, setNameDialog,
  customTemplates, startSession, importAbort, importPreview, setImportBusy, setImportPreview,
}: ProjectActionDeps) {
  /** Both restores: one step of undo. A refused one (edits are held) must not say it was done: the version stays open. */
  const replace = (change: (project: Project) => Project) => {
    const held = current.current;
    const step = mutate(change, undefined, { label: "Restore version", undo: true, discrete: true });
    if (current.current === held) throw new Error("Your writing was being saved. Nothing was restored; try again.");
    // A version that reads like the project is no step: a Redo from before it must not change what was just restored.
    if (step === null) clearRedo(held!.id);
  };

  const restoreVersion = (target: Project | null = preview, targetName = previewName) =>
    void run(async () => {
      if (!target || !current.current) return;
      if (target.id !== current.current.id) throw new Error("This version belongs to another project. Nothing was restored.");
      const version = commentsForDisplay(target); // converted before the restore's comment boundary sees it (K7.6)
      const fix = repairForRestore(version, targetName); // OW-5: a table that does not fit comes back repaired
      const seen = await takeSafetySnapshot({
        flush: () => queue.flush(),
        live: () => current.current,
        snapshot: (id, name) => storage.snapshot(id, name),
        version: (id, key) => storage.version(id, key, false),
      }, "Before restoring " + targetName);
      replace((p) => {
        if (p.id !== seen.id || p.revision !== seen.revision) throw new Error(KEPT_CHANGING);
        return { ...forRestore(fix?.project ?? version, p), id: p.id };
      });
      keptHistory.current?.restored();
      // Remount now, before the save: an editor still showing the old text must not write over the
      // restore, and a failed save must not leave that editor mounted.
      remountEditors();
      setSplit(null); // a whole-project restore can remove pane entries: close the split
      setActive(target.order[0] ?? "");
      setDestination("manuscript");
      setPreview(null);
      setVersions(null);
      await queue.flush();
      setNotice(
        "Version restored. Your previous writing is kept in a safety snapshot." + (fix ? " " + fix.notice : ""),
      );
    });

  const create = (templateId = newProjectTemplateId() ?? "blank", folderId?: string) =>
    setNameDialog({
      title: "A new writing project",
      label: "Project title",
      value: "",
      confirm: { label: "Create", busy: "Creating…" },
      action: async (title) => {
        await queue.flush();
        const template =
          [...writingTemplates, ...customTemplates].find(
            (t) => t.id === templateId,
          ) ?? writingTemplates[0];
        const p = buildProjectFromTemplate(title, template);
        resetPanels("manuscript");
        setVersions(null);
        setPreview(null);
        setQuery("");
        requestArrival({ projectId: p.id, entryId: p.order[0], from: "open", focus: true });
        startSession(p);
        apply(applyNewProjectDefaults(p));
        setActive(p.order[0]);
        rememberLastProject(p.id);
        await queue.flush();
        // FB4 "New project here": file it in the folder. A library that cannot be read is
        // never written over, and a failure here never undoes the new project.
        if (folderId)
          try {
            const library = parseLibrary(await storage.readLibrary());
            await storage.writeLibrary(fileProject(library, p.id, folderId));
          } catch {
            setError("Folders could not be saved.");
          }
      },
    });

  const importWriting = async (file: File) => {
    // Mid-parse cancellation (Gate B F1 / T032): the preview may take a while
    // for large DOCX/HTML files, so show a cancellable "Importing writing"
    // dialog and pass an AbortSignal into previewWriting.
    const controller = new AbortController();
    importAbort.current?.abort();
    importAbort.current = controller;
    setImportBusy({ filename: file.name });
    try {
      const buffer = await file.arrayBuffer();
      if (controller.signal.aborted) return;
      const draft = await previewWriting(buffer, file.name, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setImportPreview(draft);
    } catch (e) {
      // A cancelled import is not an error: leave no dialog and no project.
      if (controller.signal.aborted || (e as { name?: string })?.name === "AbortError") return;
      throw e;
    } finally {
      if (importAbort.current === controller) importAbort.current = null;
      setImportBusy(null);
    }
  };
  const cancelImport = () => {
    importAbort.current?.abort();
    importAbort.current = null;
    setImportBusy(null);
  };
  const confirmImport = async (title: string) => {
    if (!importPreview) return;
    const imported = startsFromBlank({ ...importPreview.project, title });
    if (!imported.pageLayout)
      imported.pageLayout = {
        mode: "pages",
        paper: "letter",
        margin: (imported.documentSettings?.marginInches ?? 1) * 96,
        zoom: 100,
      };
    await queue.flush();
    const assets = ("assets" in importPreview && Array.isArray(importPreview.assets)) ? importPreview.assets : [];
    await storage.createProjectWithAssets(imported, assets);
    queue.open(imported.id, imported);
    enter(imported, false);
    setImportPreview(null);
  };

  const restoreEntry = (old: Entry, patch?: RestorePatch) =>
    void run(async () => {
      const before = current.current;
      const historical = preview;
      if (!before || !historical || historical.id !== before.id || !historical.entries.some((e) => e.id === old.id))
        throw new Error("Open a snapshot of this project before restoring a passage.");
      const original = signature(before);
      const unchanged = () => {
        if (!current.current || signature(current.current) !== original)
          throw new Error("The project changed. Compare it again before restoring.");
      };
      const restoredAsIs = (p: Project): Project => {
        const research = mergeMissingResearch(p.research, historical.research);
        if (patch) return applyRestorePatch({ ...p, research }, patch);
        const live = p.entries.find((e) => e.id === old.id);
        const replacement = { ...structuredClone(old), updatedAt: now() };
        return { ...p,
          entries: live ? p.entries.map((e) => e.id === old.id ? replacement : e) : [...p.entries, replacement],
          order: !live && old.kind === "section" ? [...p.order, old.id] : p.order,
          research,
        };
      };
      // OW-5: a table that does not fit comes back repaired, as on opening.
      const fix = repairForRestore(restoredAsIs(before), previewName);
      const restored = (p: Project) => {
        const next = restoredAsIs(p);
        return (fix && repairForRestore(next, previewName)?.project) || next;
      };
      // Invalid/stale patches fail before creating a safety copy or changing prose.
      validateProject(restored(before));
      await queue.flush();
      unchanged();
      const safetyId = await storage.snapshot(before.id, "Before restoring passage");
      const safety = await storage.version(before.id, safetyId, false);
      validateProject(safety);
      if (!sameShown(safety, before))
        throw new Error("The safety snapshot did not match the current writing. Nothing was restored.");
      unchanged();
      replace((p) => {
        unchanged();
        const next = restored(p);
        validateProject(next);
        return next;
      });
      // Remount before the save so no editor with the old text stays mounted while it runs.
      remountEditors();
      openEntry(old.id);
      setDestination(old.kind === "fragment" ? "fragment-editor" : "manuscript");
      setVersions(null);
      setPreview(null);
      await queue.flush();
      setNotice("Restored with a checked safety snapshot." + (fix ? " " + fix.notice : ""));
    });

  return { create, restoreVersion, restoreEntry, importWriting, cancelImport, confirmImport };
}
