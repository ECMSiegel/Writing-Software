import { defineAction } from "../core";

defineAction({ id: "save", label: "Save", group: "File", where: "app", order: 10,
  defaultChord: { key: "s", meta: true }, run: (ctx) => ctx.app.save() });
defineAction({ id: "snapshot", label: "Take snapshot", group: "File", where: "app", order: 20,
  defaultChord: { key: "s", meta: true, shift: true },
  enabled: (ctx) => !!ctx.project, run: (ctx) => ctx.app.askSnapshot() });
defineAction({ id: "exportDocument", label: "Export", menuLabel: "Export...", group: "File", where: "app", order: 30,
  defaultChord: { key: "e", meta: true, shift: true },
  enabled: (ctx) => !!ctx.project, run: (ctx) => ctx.app.openExport() });
defineAction({ id: "newSection", label: "New section", group: "File", where: "app", order: 40,
  defaultChord: { key: "n", meta: true, shift: true },
  enabled: (ctx) => !!ctx.project, run: (ctx) => ctx.app.newSection() });
defineAction({ id: "newFragment", label: "New fragment", group: "File", where: "app", order: 50,
  enabled: (ctx) => !!ctx.project, run: (ctx) => ctx.app.newFragment() });
defineAction({ id: "addHeader", label: "Add header", group: "File", where: "app", order: 60,
  enabled: (ctx) => !!ctx.project, run: (ctx) => ctx.app.addHeader() });
