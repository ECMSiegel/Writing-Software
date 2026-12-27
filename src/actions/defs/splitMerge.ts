import { groupOf } from "../../organization/groups";
import { mergeEntries, splitEntry } from "../../organization/splitMerge";
import { whyOf } from "../../save-queue";
import { defineAction } from "../core";
import type { AppContext } from "../context";

const sectionFor = (ctx: AppContext, id?: string) =>
  ctx.project?.entries.find((item) => item.id === (id ?? ctx.activeEntryId) && item.kind === "section");

defineAction({
  id: "section.split",
  label: "Split section at cursor",
  group: "Edit",
  where: "editor",
  changesWriting: true,
  target: "section",
  enabled: (ctx, target) => {
    const id = target?.id ?? ctx.activeEntryId ?? undefined;
    if (!ctx.editor || !sectionFor(ctx, id) || (target && target.id !== ctx.activeEntryId)) return false;
    const { from, empty } = ctx.editor.state.selection;
    return empty && from > 0 && from < ctx.editor.state.doc.content.size;
  },
  run: async (ctx, target) => {
    const project = ctx.project;
    const id = target?.id ?? ctx.activeEntryId;
    if (!project || !id || ctx.editor?.state.selection.from === undefined || !sectionFor(ctx, id)) return;
    try {
      const startedActive = ctx.activeEntryId;
      await ctx.snapshot("Before splitting a section");
      // The snapshot is a wait: refuse if another section has become active, since the cursor is then theirs.
      if (ctx.activeEntryId !== startedActive) {
        ctx.notify("The cursor moved to another section. Nothing was split; try again.");
        return;
      }
      // Take the cursor from where it is now, and refuse if the writing moved on.
      const position = ctx.editor?.state.selection.from;
      if (position === undefined) return;
      let nextId = "";
      ctx.mutate((current) => {
        if (current.entries.find((item) => item.id === id)?.contentRevision !== project.entries.find((item) => item.id === id)?.contentRevision)
          throw new Error("The section changed while it was being saved. Nothing was split; try again.");
        const next = splitEntry(current, id, position, "New section");
        nextId = next.order[next.order.indexOf(id) + 1] ?? "";
        return next;
      }, { label: "Split section", undo: true, discrete: true });
      if (nextId) ctx.select(nextId);
    } catch (error) {
      ctx.notify(whyOf("Nothing was split", error));
    }
  },
});

defineAction({
  id: "section.mergeNext",
  label: "Merge with next section",
  group: "Edit",
  where: "editor",
  changesWriting: true,
  target: "section",
  enabled: (ctx, target) => {
    const project = ctx.project;
    const id = target?.id ?? ctx.activeEntryId;
    const first = sectionFor(ctx, id ?? undefined);
    if (!project || !id || !first) return false;
    const index = project.order.indexOf(id);
    const next = project.entries.find((item) => item.id === project.order[index + 1]);
    return !!next && next.kind === "section" && groupOf(project, first) === groupOf(project, next);
  },
  run: async (ctx, target) => {
    const project = ctx.project;
    const id = target?.id ?? ctx.activeEntryId;
    if (!project || !id) return;
    const index = project.order.indexOf(id);
    const nextId = project.order[index + 1];
    if (!nextId) return;
    try {
      const startedActive = ctx.activeEntryId;
      await ctx.snapshot("Before merging sections");
      if (ctx.activeEntryId !== startedActive) {
        ctx.notify("The cursor moved to another section. Nothing was merged; try again.");
        return;
      }
      ctx.mutate((current) => mergeEntries(current, id, nextId), {
        label: "Merge sections",
        undo: true,
        discrete: true,
      });
      ctx.select(id);
    } catch (error) {
      ctx.notify(whyOf("Nothing was merged", error));
    }
  },
});
