import { defineAction } from "../core";

defineAction({ id: "findInProject", label: "Find in project", group: "Go", where: "app", order: 10,
  defaultChord: { key: "k", meta: true },
  enabled: (ctx) => !!ctx.project, run: (ctx) => ctx.app.findInProject() });
// The palette lists every other action; it does not list itself.
defineAction({ id: "commandPalette", label: "Command palette", group: "Go", where: "app", order: 20,
  defaultChord: { key: "p", meta: true, shift: true }, run: (ctx) => ctx.app.togglePalette() });

const hiddenRow = (id: string) => (ctx: { project: { sidebarHidden?: string[] } | null }) =>
  !!ctx.project && !(ctx.project.sidebarHidden ?? []).includes(id);
const destinations: [string, string][] = [
  ["research", "Research"],
  ["comments", "Comments"],
  ["history", "Snapshots & history"],
  ["read", "Read"],
];
destinations.forEach(([id, label], i) =>
  defineAction({ id: "go:" + id, label: "Go to " + label, group: "Go", where: "app", order: 100 + i,
    enabled: hiddenRow(id), run: (ctx) => ctx.go(id) }));
defineAction({ id: "go:bibliography", label: "Go to Bibliography", group: "Go", where: "app", order: 110,
  enabled: (ctx) => hiddenRow("bibliography")(ctx) && ctx.canGo("bibliography"), run: (ctx) => ctx.go("bibliography") });
defineAction({ id: "openSettings", label: "Go to Settings", appMenuLabel: "Settings...", group: "Go", where: "app", order: 120,
  defaultChord: { key: ",", meta: true }, fixedChord: true, listFixed: true,
  run: (ctx) => ctx.openSettings() });
