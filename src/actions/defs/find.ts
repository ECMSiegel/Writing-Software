import { defineAction } from "../core";
import type { AppContext } from "../context";
import { closeFind, findNext, findPrevious, getFind, openFind, replaceAll, replaceCurrent, setFind, showReplace } from "../../editor/find";

// Find and replace in the open section. Cmd+F, Cmd+G and Shift+Cmd+G are the Mac's usual keys;
// Shift+Cmd+F stays Focus mode and Cmd+K stays Find in project.
const open = (replace: boolean) => (ctx: AppContext) => {
  const editor = ctx.editor;
  if (!editor) return;
  const { from, to, empty } = editor.state.selection;
  const picked = empty ? "" : editor.state.doc.textBetween(from, to, " ");
  openFind(editor, picked && picked.length <= 200 && !picked.includes("\n") ? picked : undefined, replace);
};

defineAction({ id: "edit.find", label: "Find", menuLabel: "Find...", group: "Edit", where: "editor", order: 60,
  yieldsKey: true, defaultChord: { key: "f", meta: true },
  enabled: (ctx) => !!ctx.editor, run: open(false) });
defineAction({ id: "edit.findNext", label: "Find next", group: "Edit", where: "editor", order: 61,
  yieldsKey: true, defaultChord: { key: "g", meta: true },
  enabled: (ctx) => !!ctx.editor && getFind(ctx.editor).matches.length > 0,
  run: (ctx) => { if (ctx.editor) { if (!getFind(ctx.editor).open) openFind(ctx.editor); findNext(ctx.editor); } } });
defineAction({ id: "edit.findPrevious", label: "Find previous", group: "Edit", where: "editor", order: 62,
  yieldsKey: true, defaultChord: { key: "g", meta: true, shift: true },
  enabled: (ctx) => !!ctx.editor && getFind(ctx.editor).matches.length > 0,
  run: (ctx) => { if (ctx.editor) { if (!getFind(ctx.editor).open) openFind(ctx.editor); findPrevious(ctx.editor); } } });
defineAction({ id: "edit.replace", label: "Find and replace", menuLabel: "Find and replace...", group: "Edit", where: "editor", order: 63,
  yieldsKey: true, defaultChord: { key: "f", meta: true, alt: true },
  enabled: (ctx) => !!ctx.editor, run: open(true) });

// The find bar's own buttons. No default keys; the bar reads their labels from here.
type Editor = NonNullable<AppContext["editor"]>;
const isOpen = (e: Editor) => getFind(e).open;
// Replacing needs the replace row on screen (so the replacement text is visible) and a match.
const canReplace = (e: Editor) => { const f = getFind(e); return f.open && f.replace && f.matches.length > 0; };
const bar = (id: string, label: string, order: number, run: (editor: Editor) => void, can = isOpen, changesWriting = false) =>
  defineAction({ id, label, group: "Edit", where: "editor", order, changesWriting, enabled: (ctx) => !!ctx.editor && can(ctx.editor),
    run: (ctx) => { if (ctx.editor && can(ctx.editor)) run(ctx.editor); } });
bar("edit.findMatchCase", "Match case", 64, (e) => setFind(e, { caseSensitive: !getFind(e).caseSensitive }));
bar("edit.findWholeWord", "Whole word", 65, (e) => setFind(e, { wholeWord: !getFind(e).wholeWord }));
bar("edit.findShowReplace", "Replace", 66, (e) => showReplace(e, !getFind(e).replace));
bar("edit.replaceOne", "Replace one", 67, (e) => replaceCurrent(e, getFind(e).replacement), canReplace, true);
bar("edit.replaceAll", "Replace all", 68, (e) => { replaceAll(e, getFind(e).replacement); }, canReplace, true);
bar("edit.findClose", "Close find", 69, (e) => { closeFind(e); e.view.focus(); });
