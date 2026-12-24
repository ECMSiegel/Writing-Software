import { contentsOf } from "../../organization/contents";
import { defineAction } from "../core";

defineAction({ id: "findInProject", label: "Find in project", group: "Go", where: "app", order: 10,
  defaultChord: { key: "k", meta: true },
  enabled: (ctx) => !!ctx.project, run: (ctx) => ctx.app.findInProject() });
// The palette lists every other action; it does not list itself.
defineAction({ id: "commandPalette", label: "Command palette", group: "Go", where: "app", order: 20,
  defaultChord: { key: "p", meta: true, shift: true }, run: (ctx) => ctx.app.togglePalette() });

const destinations: [string, string][] = [
  ["research", "Research"],
  ["comments", "Comments"],
  ["history", "Snapshots & history"],
  ["read", "Read"],
];
// Before Research, as its row is above the others. A hidden row's command still opens the page.
defineAction({ id: "go:contents", label: "Go to Contents", group: "Go", where: "app", order: 99,
  enabled: (ctx) => !!ctx.project && contentsOf(ctx.project).length > 0, run: (ctx) => ctx.go("contents") });
destinations.forEach(([id, label], i) =>
  defineAction({ id: "go:" + id, label: "Go to " + label, group: "Go", where: "app", order: 100 + i,
    enabled: (ctx) => !!ctx.project, run: (ctx) => ctx.go(id) }));
defineAction({ id: "go:bibliography", label: "Go to Bibliography", group: "Go", where: "app", order: 110,
  enabled: (ctx) => !!ctx.project && ctx.canGo("bibliography"), run: (ctx) => ctx.go("bibliography") });
defineAction({ id: "openSettings", label: "Go to Settings", appMenuLabel: "Settings...", group: "Go", where: "app", order: 120,
  defaultChord: { key: ",", meta: true }, fixedChord: true, listFixed: true,
  run: (ctx) => ctx.openSettings() });
