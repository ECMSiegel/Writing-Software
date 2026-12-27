import { defineAction } from "../core";

defineAction({
  id: "project.delete",
  label: "Move project to Recently deleted",
  menuLabel: "Move to Recently deleted",
  group: "File",
  where: "projects",
  target: "project",
  menuBar: false,
  enabled: (ctx, target) => ctx.onProjects && !!target,
  run: async (ctx, target) => {
    if (target) await ctx.app.trashProject(target.id);
  },
});

defineAction({
  id: "projects.showTrash",
  label: "Show Recently deleted",
  group: "Go",
  where: "projects",
  enabled: (ctx) => ctx.onProjects,
  run: () => {
    window.dispatchEvent(new Event("personal-word:open-trash"));
  },
});
