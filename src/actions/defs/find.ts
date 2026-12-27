import { defineAction } from "../core";
import type { AppContext } from "../context";
import { closeFind, findNext, findPrevious, getFind, openFind, replaceAll, replaceCurrent, setFind, showReplace } from "../../editor/find";

type Editor = NonNullable<AppContext["editor"]>;

// Find and replace in the open section. Cmd+F, Cmd+G and Shift+Cmd+G are the Mac's usual keys;
// Shift+Cmd+F stays Focus mode and Cmd+K stays Find in project.
const open = (replace: boolean) => (ctx: AppContext) => {
  const editor = ctx.editor;
  if (!editor) return;
  const { from, to, empty } = editor.state.selection;
  const picked = empty ? "" : editor.state.doc.textBetween(from, to, " ");
  openFind(editor, picked && picked.length <= 200 && !picked.includes("\n") ? picked : undefined, replace);
};

/** With the bar closed the hits are not kept up to date: any word looked for before can be looked for again. */
const canStep = (ctx: AppContext) => {
  const find = ctx.editor && getFind(ctx.editor);
  return !!find && (find.matches.length > 0 || (!find.open && !!find.query));
};
const step = (go: (editor: Editor) => void, next: boolean) => ({ editor }: AppContext) => {
  if (!editor) return;
  const { open, current } = getFind(editor);
  if (!open) openFind(editor);
  if (current < 0) setFind(editor, {}); // no hit to step on from: the first one after the caret, or the one before that
  if (current >= 0 || !next) go(editor);
};

defineAction({ id: "edit.find", label: "Find", menuLabel: "Find...", group: "Edit", where: "editor", order: 60,
  yieldsKey: true, defaultChord: { key: "f", meta: true },
  enabled: (ctx) => !!ctx.editor, run: open(false) });
defineAction({ id: "edit.findNext", label: "Find next", group: "Edit", where: "editor", order: 61,
  yieldsKey: true, defaultChord: { key: "g", meta: true },
  enabled: canStep, run: step(findNext, true) });
defineAction({ id: "edit.findPrevious", label: "Find previous", group: "Edit", where: "editor", order: 62,
  yieldsKey: true, defaultChord: { key: "g", meta: true, shift: true },
  enabled: canStep, run: step(findPrevious, false) });
defineAction({ id: "edit.replace", label: "Find and replace", menuLabel: "Find and replace...", group: "Edit", where: "editor", order: 63,
  yieldsKey: true, defaultChord: { key: "f", meta: true, alt: true },
  enabled: (ctx) => !!ctx.editor, run: open(true) });

// The find bar's own buttons. No default keys; the bar reads their labels from here. They stay off the menu bar
// (owner, 2026-12-02, decision 33).
const isOpen = (e: Editor) => getFind(e).open;
// Replacing needs the replace row on screen (so the replacement text is visible) and a match.
const canReplace = (e: Editor) => { const f = getFind(e); return f.open && f.replace && f.matches.length > 0; };
const bar = (id: string, label: string, order: number, run: (editor: Editor) => void, can = isOpen, changesWriting = false) =>
  defineAction({ id, label, group: "Edit", where: "editor", order, changesWriting, menuBar: false, enabled: (ctx) => !!ctx.editor && can(ctx.editor),
    run: (ctx) => { if (ctx.editor && can(ctx.editor)) run(ctx.editor); } });
bar("edit.findMatchCase", "Match case", 64, (e) => setFind(e, { caseSensitive: !getFind(e).caseSensitive }));
bar("edit.findWholeWord", "Whole word", 65, (e) => setFind(e, { wholeWord: !getFind(e).wholeWord }));
bar("edit.findShowReplace", "Replace", 66, (e) => showReplace(e, !getFind(e).replace));
bar("edit.replaceOne", "Replace one", 67, (e) => replaceCurrent(e, getFind(e).replacement), canReplace, true);
bar("edit.replaceAll", "Replace all", 68, (e) => { replaceAll(e, getFind(e).replacement); }, canReplace, true);
bar("edit.findClose", "Close find", 69, (e) => { closeFind(e); e.view.focus(); });
