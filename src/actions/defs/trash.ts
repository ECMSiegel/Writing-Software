import { defineAction } from "../core";

defineAction({
  id: "project.delete",
  label: "Move project to Trash",
  menuLabel: "Move to Trash",
  group: "File",
  where: "projects",
  target: "project",
  enabled: (ctx, target) => ctx.onProjects && !!target,
  run: async (ctx, target) => {
    if (target) await ctx.app.trashProject(target.id);
  },
});

defineAction({
  id: "projects.showTrash",
  label: "Show Trash",
  group: "Go",
  where: "projects",
  enabled: (ctx) => ctx.onProjects,
  run: () => {
    window.dispatchEvent(new Event("personal-word:open-trash"));
  },
});
