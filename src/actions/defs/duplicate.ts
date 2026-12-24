import { collectAssetIds } from "../../assets/assets";
import { storage } from "../../storage";
import {
  duplicateEntry,
  duplicateProjectWithAssets,
} from "../../organization/duplicate";
import { placeCopy } from "../../library/libraryStore";
import { defineAction } from "../core";

for (const [id, targetKind, label] of [
  ["section.duplicate", "section", "Duplicate section"],
  ["fragment.duplicate", "fragment", "Duplicate fragment"],
] as const) {
  defineAction({
    id,
    label,
    menuLabel: "Duplicate",
    group: "Edit",
    where: "editor",
    changesWriting: true,
    target: targetKind,
    enabled: (ctx, target) =>
      !!target &&
      !!ctx.project?.entries.some((entry) => entry.id === target.id),
    run: (ctx, target) => {
      if (
        !target ||
        !ctx.project?.entries.some((entry) => entry.id === target.id)
      )
        return;
      ctx.mutate((project) => duplicateEntry(project, target.id), {
        label,
        undo: true,
      });
    },
  });
}

defineAction({
  id: "project.duplicate",
  label: "Duplicate project",
  menuLabel: "Duplicate",
  group: "File",
  where: "projects",
  target: "project",
  enabled: (ctx, target) => ctx.onProjects && !!target,
  run: async (ctx, target) => {
    if (!target) return;
    try {
      const source = await storage.load(target.id);
      const assets = await Promise.all(
        [...collectAssetIds(source)].map((id) =>
          storage.readAsset(source.id, id),
        ),
      );
      const { project: copy, missing } = await duplicateProjectWithAssets(
        source,
        assets,
        storage,
      );
      // Owner decision 18: the copy goes in the original's folder, after it, with its column
      // values. The copy already exists; a library that cannot be read is never written over.
      const placed = await placeCopy(storage, source.id, copy.id);
      await ctx.refreshLibrary();
      if (!placed)
        ctx.notify(
          "Duplicated -- the folders could not be read, so the copy is at the top level.",
        );
      if (missing.length)
        ctx.notify(
          `Duplicated -- these attachments were already missing from the original and are missing from the copy: ${missing.join(", ")}.`,
        );
    } catch (error) {
      ctx.notify(
        error instanceof Error
          ? error.message
          : "Could not duplicate this project.",
      );
    }
  },
});
