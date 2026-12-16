import { defineAction } from "../core";

defineAction({ id: "focusMode", label: "Focus mode", group: "View", where: "editor", order: 10,
  defaultChord: { key: "f", meta: true, shift: true },
  enabled: (ctx) => !!ctx.writer, checked: (ctx) => !!ctx.writer?.isFocusMode(), run: (ctx) => ctx.writer?.focusMode() });
defineAction({ id: "focusToolbar", label: "Go to formatting bar", group: "View", where: "editor", order: 20,
  defaultChord: { key: "t", meta: true, alt: true },
  enabled: (ctx) => !!ctx.writer, run: (ctx) => ctx.writer?.focusToolbar() });
defineAction({ id: "view.pageView", label: "Page view", group: "View", where: "editor", order: 25,
  enabled: (ctx) => !!ctx.writer, checked: (ctx) => !!ctx.writer?.isPageView(), run: (ctx) => ctx.writer?.togglePageView() });
defineAction({ id: "toggleSidebar", label: "Toggle sidebar", group: "View", where: "app", order: 30,
  defaultChord: { key: "\\", meta: true },
  enabled: (ctx) => !!ctx.project, run: (ctx) => ctx.app.toggleSidebar() });
defineAction({ id: "toggleAppearance", label: "Switch light or dark", group: "View", where: "app", order: 40,
  defaultChord: { key: "l", meta: true, shift: true }, run: (ctx) => ctx.app.toggleAppearance() });
defineAction({ id: "zoomIn", label: "Zoom in", group: "View", where: "editor", order: 50,
  yieldsKey: true, defaultChord: { key: "=", meta: true },
  enabled: (ctx) => !!ctx.writer, run: (ctx) => ctx.writer?.zoomStep(1) });
defineAction({ id: "zoomOut", label: "Zoom out", group: "View", where: "editor", order: 60,
  yieldsKey: true, defaultChord: { key: "-", meta: true },
  enabled: (ctx) => !!ctx.writer, run: (ctx) => ctx.writer?.zoomStep(-1) });
