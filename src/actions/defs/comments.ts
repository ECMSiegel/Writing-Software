// The comment view's commands (C13): the menu, the palette, the toolbar button and a writer's own keys run these.
import { commentCount, resolvedCount, walkOrder } from "../../comments/commentOrder";
import { commentSpansFor } from "../../comments/commentSpans";
import { askFocus, getCommentView, selectComment, setCommentView, setEdit, setShowResolved } from "../../comments/commentViewStore";
import type { Annotation, Project } from "../../model";
import type { AppContext } from "../context";
import { defineAction } from "../core";

// What a screen reader is told when a command changes what is chosen. Never drawn, and made before anything is
// written in it, or nothing is heard. One for the window: two panes would say it twice.
const line = typeof document !== "undefined" && document.body ? document.createElement("p") : null; // no body: a test's stand-in
if (line) {
  line.className = "visually-hidden";
  line.setAttribute("aria-live", "polite");
  // First in the page, not last: in WebKit a triple click on a PDF's last line selects on to whatever ends the page.
  document.body.prepend(line);
}
let timer = 0;
/** Emptied first, so that the same words are read again, and once more when they have been read: nothing stays behind. */
const say = (text: string) => {
  clearTimeout(timer);
  if (!line) return;
  line.textContent = "";
  if (text) timer = window.setTimeout(() => {
    line.textContent = text;
    timer = window.setTimeout(say, 5000, "");
  }, 50);
};

/** Its words are on a page: `goToComment` puts the caret into them. */
const onWords = (p: Project, c: Annotation) =>
  !!c.quote && (!c.anchor || (c.anchor.status === "attached" && !c.anchor.lost)) && p.entries.some((e) => e.id === c.entryId);

const walk = (ctx: AppContext) => (ctx.project ? walkOrder(ctx.project, getCommentView().showResolved) : []);

function step(ctx: AppContext, by: 1 | -1) {
  const all = walk(ctx);
  const at = all.findIndex((c) => c.id === getCommentView().selectedId);
  const next = at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length;
  const comment = all[next];
  setCommentView(true);
  ctx.app.goToComment(comment.id, true); // the line below says it
  // With no words to take the caret, its card (or its row of the deleted sections' card) takes the keyboard.
  askFocus(onWords(ctx.project!, comment) ? null : comment.id);
  say(`Comment ${next + 1} of ${all.length}: ${comment.text}`);
}

/** The comment whose words hold the caret or the selection; of those that overlap, the shortest. */
function atCaret({ project, editor, activeEntryId }: AppContext): string | undefined {
  const entry = project?.entries.find((e) => e.id === activeEntryId);
  if (!entry || !editor || editor.isDestroyed) return;
  const { from, to } = editor.state.selection;
  const hidden = getCommentView().showResolved ? [] : project!.annotations?.filter((a) => a.resolved).map((a) => a.id) ?? [];
  return commentSpansFor(project!.annotations, entry.id, editor.state.doc, entry.contentRevision ?? 0)
    .filter((s) => s.state === "attached" && s.from <= from && to <= s.to && !hidden.includes(s.id))
    .sort((a, b) => a.to - a.from - (b.to - b.from))[0]?.id;
}

defineAction({ id: "toggleCommentView", label: "Comment view", group: "View", where: "app", order: 32,
  defaultChord: { key: "m", meta: true, alt: true, shift: true },
  enabled: (ctx) => !!ctx.project, checked: () => getCommentView().on,
  run: (ctx) => {
    const on = !getCommentView().on;
    setCommentView(on);
    askFocus(null);
    const n = commentCount(ctx.project!);
    say(on ? `Comment view on, ${n} ${n === 1 ? "comment" : "comments"}` : "");
  } });
defineAction({ id: "toggleShowResolved", label: "Show resolved", group: "View", where: "app", order: 33,
  enabled: (ctx) => !!ctx.project && resolvedCount(ctx.project) > 0, checked: () => getCommentView().showResolved,
  run: () => setShowResolved(!getCommentView().showResolved) });
defineAction({ id: "nextComment", label: "Next comment", group: "Go", where: "app", order: 30, menuBar: false,
  enabled: (ctx) => walk(ctx).length > 0, run: (ctx) => step(ctx, 1) });
defineAction({ id: "previousComment", label: "Previous comment", group: "Go", where: "app", order: 31, menuBar: false,
  enabled: (ctx) => walk(ctx).length > 0, run: (ctx) => step(ctx, -1) });
defineAction({ id: "editComment", label: "Edit comment", group: "Edit", where: "app", order: 39, // before "Comment on selection", which its name also finds
  menuBar: false,
  enabled: (ctx) => !!atCaret(ctx),
  run: (ctx) => {
    const id = atCaret(ctx)!;
    setCommentView(true);
    if (!(id in getCommentView().edits)) setEdit(id, null);
    selectComment(id);
    askFocus(id);
  } });
