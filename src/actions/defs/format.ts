import { closeHistory } from "@tiptap/pm/history";
import { defineAction } from "../core";
import type { AppContext } from "../context";

type Chain = ReturnType<NonNullable<AppContext["editor"]>["chain"]>;
// Starts its own undo step, so one Undo does not also take back typing done a moment before (MY46b).
const ownUndoStep = (c: Chain) => c.command(({ tr }) => { closeHistory(tr); return true; });
const format = (id: string, label: string, order: number, run: (c: Chain) => void,
  extra: { defaultChord?: { key: string; meta?: boolean; shift?: boolean; alt?: boolean }; checked?: (ctx: AppContext) => boolean } = {}) =>
  defineAction({ id, label, group: "Format", where: "editor", order,
    changesWriting: true,
    defaultChord: extra.defaultChord, checked: extra.checked,
    enabled: (ctx) => !!ctx.editor, run: (ctx) => { if (ctx.editor) run(ctx.editor.chain().focus()); } });
const active = (name: string, attrs?: Record<string, unknown>) => (ctx: AppContext) => !!ctx.editor?.isActive(name, attrs);

format("bold", "Bold", 10, (c) => c.toggleBold().run(), { defaultChord: { key: "b", meta: true }, checked: active("bold") });
format("italic", "Italic", 20, (c) => c.toggleItalic().run(), { defaultChord: { key: "i", meta: true }, checked: active("italic") });
format("underline", "Underline", 30, (c) => c.toggleUnderline().run(), { defaultChord: { key: "u", meta: true }, checked: active("underline") });
// Strikethrough has the key Docs uses, Shift+Cmd+X (the library's own Shift+Cmd+S is off: editor/extensions.ts).
format("strikethrough", "Strikethrough", 40, (c) => c.toggleStrike().run(), { defaultChord: { key: "x", meta: true, shift: true }, checked: active("strike") });
format("superscript", "Raised text", 45, (c) => c.toggleSuperscript().run(), { checked: active("superscript") });
format("subscript", "Lowered text", 46, (c) => c.toggleSubscript().run(), { checked: active("subscript") });
format("bulletList", "Bullet list", 50, (c) => c.toggleBulletList().run(), { defaultChord: { key: "8", meta: true, shift: true }, checked: active("bulletList") });
format("orderedList", "Numbered list", 60, (c) => c.toggleOrderedList().run(), { defaultChord: { key: "7", meta: true, shift: true }, checked: active("orderedList") });
format("blockquote", "Block quote", 70, (c) => ownUndoStep(c).toggleBlockquote().run(), { defaultChord: { key: "b", meta: true, shift: true }, checked: active("blockquote") });
format("normalText", "Normal text", 80, (c) => c.setParagraph().run(), { defaultChord: { key: "0", meta: true, alt: true } });
format("heading1", "Heading 1", 90, (c) => ownUndoStep(c).toggleHeading({ level: 1 }).run(), { defaultChord: { key: "1", meta: true, alt: true }, checked: active("heading", { level: 1 }) });
format("heading2", "Heading 2", 100, (c) => ownUndoStep(c).toggleHeading({ level: 2 }).run(), { defaultChord: { key: "2", meta: true, alt: true }, checked: active("heading", { level: 2 }) });
