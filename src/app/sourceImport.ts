import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { canonical } from "../carry/fingerprint";
import { validateProject, type Project } from "../model";
import type { SourceFieldUpdate } from "../research/CslImportPreview";
import type { CslImportResult } from "../research/cslImport";
import { mergeSourceFields, validateSourceMergeUpdates } from "../research/sourceMerge";
import { emptyResearch } from "../research/types";
import { applyZoteroOutcome } from "../research/zoteroApply";
import type { SaveQueue } from "../save-queue";
import { storage } from "../storage";
import type { PendingSourceImport } from "./ImportDialogs";
import { sameShown } from "./useProjectActions";
import type { Mutate } from "./useProjectMutation";

type SourceImportDeps = {
  queue: SaveQueue;
  current: MutableRefObject<Project | null>;
  cslImportPreview: PendingSourceImport | null;
  setCslImportPreview: Dispatch<SetStateAction<PendingSourceImport | null>>;
  mutate: Mutate;
  setNotice: (text: string) => void;
};

/** Applies the reviewed source import: the chosen new sources and the chosen field updates. */
export function makeSourceImport({
  queue, current, cslImportPreview, setCslImportPreview, mutate, setNotice,
}: SourceImportDeps): (selectedSources: CslImportResult["sources"], updates: SourceFieldUpdate[]) => Promise<void> {
  return async (selectedSources: CslImportResult["sources"], updates: SourceFieldUpdate[]) => {
    const before = current.current;
    const result = cslImportPreview;
    if (!before || !result || result.projectId !== before.id)
      throw new Error("The project changed. Review this source import again.");
    const zoteroMarks = result.zotero && result.zotero.mode !== "unchanged"
      ? result.zotero.removedSourceIds.length + result.zotero.backSourceIds.length : 0;
    if (!selectedSources.length && !updates.length && !zoteroMarks) return;
    if (selectedSources.some((source) => !result.sources.includes(source)))
      throw new Error("Choose only sources from this import preview.");
    const original = canonical(before);
    const unchanged = () => {
      if (!current.current || canonical(current.current) !== original)
        throw new Error("The project changed. Review this source import again.");
    };
    const research = before.research ?? emptyResearch();
    validateSourceMergeUpdates(research.sources, updates);
    const replacements = new Map<string, ReturnType<typeof mergeSourceFields>>();
    for (const update of updates) {
      const candidate = result.sources[update.candidateIndex];
      const source = research.sources.find((source) => source.id === update.existingSourceId);
      const shown = result.existingSources.find((source) => source.id === update.existingSourceId);
      const exact = result.review.exactDuplicates.find((row) => row.candidateIndex === update.candidateIndex);
      const possible = result.review.possibleMatches.find((row) => row.candidateIndex === update.candidateIndex);
      const allowed = exact?.existingSourceIds ?? possible?.matches.map((row) => row.existingSourceId) ?? [];
      if (!candidate || !source || !shown || !allowed.includes(source.id) || canonical(source) !== canonical(shown))
        throw new Error("A source changed or no longer matches this preview. Review the import again.");
      replacements.set(source.id, mergeSourceFields(source, candidate, update.fields));
    }
    const merged = { ...research, sources: [
      ...research.sources.map((source) => replacements.get(source.id) ?? source),
      ...selectedSources.map((source) => ({ ...source, id: crypto.randomUUID() })),
    ] };
    const nextResearch = result.zotero ? applyZoteroOutcome(merged, result.zotero) : merged;
    validateProject({ ...before, research: nextResearch });
    await queue.flush();
    unchanged();
    if (updates.length || zoteroMarks) {
      const safetyId = await storage.snapshot(before.id, "Before updating research sources");
      const safety = await storage.version(before.id, safetyId, false);
      validateProject(safety);
      if (!sameShown(safety, before))
        throw new Error("The safety snapshot did not match the current writing. No sources were updated.");
      unchanged();
    }
    mutate((project) => { unchanged(); return { ...project, research: nextResearch }; }, undefined, { undo: true, label: "Import sources", discrete: true });
    // Once applied, close the review even if persistence fails: retrying the
    // save queue must not apply the source additions a second time.
    setCslImportPreview(null);
    await queue.flush();
    setNotice(updates.length || zoteroMarks ? "Source choices applied with a checked safety snapshot." : "Selected sources added.");
  };
}
