import { NodeSelection } from "@tiptap/pm/state";
import { defineAction } from "../core";

defineAction({ id: "imageAlt", label: "Edit alt text...", group: "Insert", where: "editor", order: 15,
  changesWriting: true,
  enabled: (ctx) => {
    const sel = ctx.editor?.state.selection;
    return !!ctx.writer && sel instanceof NodeSelection && sel.node.type.name === "image";
  },
  run: (ctx) => ctx.writer?.editImageAlt() });
