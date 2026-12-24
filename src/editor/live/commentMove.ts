// Cutting words and pasting them elsewhere moves their comment (CONTRACTS K7.5). The cut leaves a ticket in memory; the
// paste that holds exactly the cut words takes the comments along, in the paste's own step of undo (K6.9).
import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { isHistoryTransaction } from "@tiptap/pm/history";
import { Plugin, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { Annotation, Project } from "../../model";
import { resolveCommentAnchor } from "../commentAnchors";
import { forget, recall } from "../commentMemory";
import { lostByCut, moveComments, type CutComment } from "../commentMove";
import { written } from "../commentReattach";
import { rideWith } from "../projectRider";
import type { Span } from "../commentMapping";
import type { LivePart } from "./index";
import { isPasteTransaction } from "./paste";

/** `offset`: where the comment's words start in `words`, the cut words. `used`: a paste has taken them along. */
type Ticket = { projectId: string; words: string; comments: (CutComment & { offset: number })[]; used?: boolean };
// One for all editors: words are cut in one section and pasted in another. In memory only.
let ticket: Ticket | null = null;
/** Comments this session has moved: what memory holds of one may still be of its old place in the same section. */
const moved = new Set<string>();

/**
 * Before a change to the words of a moved comment: a memory of its old place would stand in the way of one of its new
 * place, and Undo could not bring back the letters deleted there (K7.2). Until then it is kept: Undo of the cut needs it.
 */
function forgetOldPlace({ id: projectId, annotations }: Project, entryId: string, tr: Transaction): void {
  for (const a of annotations ?? []) {
    const memory = moved.has(a.id) && a.entryId === entryId ? recall(projectId, entryId, a.id) : undefined;
    const at = memory && resolveCommentAnchor(a, tr.before);
    if (!at || (memory!.quote !== a.quote && memory!.at >= at.from - a.quote.length && memory!.at <= at.to)) continue;
    const now = tr.doc.textBetween(tr.mapping.map(at.from, 1), Math.max(tr.mapping.map(at.from, 1), tr.mapping.map(at.to, -1)), "\n");
    if (now !== tr.before.textBetween(at.from, at.to, "\n")) forget(projectId, entryId, a.id);
  }
}

/** The words of these ranges, read the same way when they are cut and when they are pasted. */
const wordsIn = (doc: ProseMirrorNode, ranges: Span[]) => ranges.map((r) => doc.textBetween(r.from, r.to, "\n")).join("\n");

/** The first position of `range` by which `length` characters of its words have gone by. */
function after(doc: ProseMirrorNode, range: Span, length: number): number {
  let { from: low, to: high } = range;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (doc.textBetween(range.from, middle, "\n").length >= length) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** What a cut of the selection takes along; null when no comment is wholly inside it. */
function ticketFor({ doc, selection }: EditorState, annotations: Annotation[], projectId: string, entryId: string): Ticket | null {
  // A selection of table cells has a range for each of them.
  const ranges = selection.ranges.map((r) => ({ from: r.$from.pos, to: r.$to.pos })).sort((a, b) => a.from - b.from);
  const words = wordsIn(doc, ranges);
  const comments = annotations.flatMap((a) => {
    const at = a.entryId === entryId ? resolveCommentAnchor(a, doc) : null;
    const first = at ? ranges.findIndex((r) => at.from >= r.from && at.from < r.to) : -1;
    if (!at || first < 0 || !ranges.some((r) => at.to > r.from && at.to <= r.to)) return [];
    const offset = (first ? wordsIn(doc, ranges.slice(0, first)).length + 1 : 0) + doc.textBetween(ranges[first].from, at.from, "\n").length;
    return words.slice(offset, offset + a.quote.length) === a.quote ? [{ id: a.id, entryId, quote: a.quote, prefix: a.anchor!.prefix, suffix: a.anchor!.suffix, offset }] : [];
  });
  return comments.length ? { projectId, words, comments } : null;
}

export const part: LivePart = {
  order: 0,
  build: (ports) =>
    Extension.create({
      name: "commentMove",
      addProseMirrorPlugins() {
        const project = () => ports().actionCtxRef?.current?.project;

        return [new Plugin({
          view(view) {
            if (ticket && ticket.projectId !== project()?.id) ticket = null;
            // Any other cut or copy, in a field too, takes the ticket's place on the clipboard. Heard before the editor.
            const replaced = () => { ticket = null; };
            const page = view.dom.ownerDocument;
            for (const type of ["cut", "copy"]) page.addEventListener(type, replaced, true);
            return { destroy: () => { for (const type of ["cut", "copy"]) page.removeEventListener(type, replaced, true); } };
          },
          props: {
            handleDOMEvents: {
              copy() {
                ticket = null;
                return false;
              },
              cut(view) {
                const open = project(), entry = ports().itemRef?.current;
                ticket = open && entry ? ticketFor(view.state, open.annotations ?? [], open.id, entry.id) : null;
                return false;
              },
            },
          },
          // D4 has marked the paste by now, and the history has not taken it in yet. Never refuses.
          filterTransaction(tr) {
            const open = project(), entry = ports().itemRef?.current;
            if (!tr.docChanged || !open || !entry) return true;
            if (!isHistoryTransaction(tr)) forgetOldPlace(open, entry.id, tr);
            const cut = ticket;
            if (!cut || !isPasteTransaction(tr) || cut.projectId !== open.id) return true;
            const spans = written(tr);
            if (!spans.length) return true;
            const pasted = { from: spans[0].from, to: spans[spans.length - 1].to };
            if (wordsIn(tr.doc, [pasted]) !== cut.words) return true;
            // Once used, it takes along only what an Undo of that paste has lost again.
            const going = cut.used ? cut.comments.filter((c) => open.annotations?.some((a) => lostByCut(a, c))) : cut.comments;
            if (!going.length) return true;
            cut.used = true;
            const moves = going.map(({ offset, ...c }) =>
              ({ ...c, from: after(tr.doc, pasted, offset + 1) - 1, to: after(tr.doc, pasted, offset + c.quote.length) }));
            moves.forEach((m) => moved.add(m.id));
            rideWith(tr, {
              label: "Paste",
              amend: (p, at) => moveComments(p, entry.id, moves.map((m) => ({ ...m, from: at(m.from), to: at(m.to) })), tr.doc.type.schema),
            });
            return true;
          },
        })];
      },
    }),
};
