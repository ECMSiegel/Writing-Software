import { defineAction } from "../core";
import type { AppContext } from "../context";
import { COLOUR_NAMES, COLOURS } from "../../editor/colours";

// Alignment, text colour and highlight: the same commands the toolbar buttons run.
const ALIGNS = [
  { id: "alignLeft", label: "Align left", value: null, shown: "left" },
  { id: "alignCenter", label: "Align centre", value: "center", shown: "center" },
  { id: "alignRight", label: "Align right", value: "right", shown: "right" },
  { id: "alignJustify", label: "Justify", value: "justify", shown: "justify" },
] as const;

/** The paragraph's alignment as the toolbar shows it (left when none is set). */
const currentAlign = (ctx: AppContext) => {
  const editor = ctx.editor;
  if (!editor) return "left";
  const node = editor.isActive("heading") ? "heading" : "paragraph";
  return (editor.getAttributes(node).textAlign as string | null) ?? "left";
};
const textFormat = (ctx: AppContext) => ctx.editor?.getAttributes("textFormat") ?? {};

ALIGNS.forEach((a, i) =>
  defineAction({
    id: `format.${a.id}`,
    label: a.label,
    group: "Format",
    where: "editor",
    changesWriting: true,
    hideFromShortcuts: true,
    order: 200 + i * 10,
    enabled: (ctx) => !!ctx.editor,
    checked: (ctx) => currentAlign(ctx) === a.shown,
    run: (ctx) => {
      ctx.editor
        ?.chain()
        .focus()
        .updateAttributes("paragraph", { textAlign: a.value })
        .updateAttributes("heading", { textAlign: a.value })
        .run();
    },
  }),
);

COLOUR_NAMES.forEach((name, i) => {
  defineAction({
    id: `format.colour.${name}`,
    label: `Text colour ${COLOURS[name].label.toLowerCase()}`,
    group: "Format",
    where: "editor",
    changesWriting: true,
    hideFromShortcuts: true,
    order: 300 + i * 10,
    enabled: (ctx) => !!ctx.editor,
    checked: (ctx) => textFormat(ctx).color === name,
    run: (ctx) => {
      ctx.editor?.chain().focus().setMark("textFormat", { color: name }).run();
    },
  });
  // Highlight toggles: choosing the colour already on the text takes it off.
  defineAction({
    id: `format.highlight.${name}`,
    label: `Highlight ${COLOURS[name].label.toLowerCase()}`,
    group: "Format",
    where: "editor",
    changesWriting: true,
    hideFromShortcuts: true,
    order: 400 + i * 10,
    enabled: (ctx) => !!ctx.editor,
    checked: (ctx) => textFormat(ctx).highlight === name,
    run: (ctx) => {
      ctx.editor
        ?.chain()
        .focus()
        .setMark("textFormat", { highlight: textFormat(ctx).highlight === name ? null : name })
        .run();
    },
  });
});

defineAction({
  id: "format.clearColour",
  label: "Clear text colour",
  group: "Format",
  where: "editor",
  changesWriting: true,
  hideFromShortcuts: true,
  order: 500,
  enabled: (ctx) => !!ctx.editor,
  run: (ctx) => {
    ctx.editor?.chain().focus().setMark("textFormat", { color: null }).run();
  },
});

defineAction({
  id: "format.clearHighlight",
  label: "Clear highlight",
  group: "Format",
  where: "editor",
  changesWriting: true,
  hideFromShortcuts: true,
  order: 510,
  enabled: (ctx) => !!ctx.editor,
  run: (ctx) => {
    ctx.editor?.chain().focus().setMark("textFormat", { highlight: null }).run();
  },
});
