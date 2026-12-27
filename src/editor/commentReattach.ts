import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { Annotation, CommentAnchor } from "../model";
import { createCommentAnchor, matchAt, matchingRanges, PASSED } from "./commentAnchors";
import type { Span } from "./commentMapping";
import { forget, places, recall } from "./commentMemory";

// K7.2: a comment comes back to all of its words, only at its own spot, only with the same text before and after.

type Words = { quote: string; prefix: string; suffix: string };

/**
 * The words at `span`, begun and ended so that the text before and after is `prefix` and `suffix`: a number or a break at
 * their edge can be the comment's own too, and is not in its quote. Where neither way fits, the edge of the letters stays.
 */
function edged(doc: ProseMirrorNode, span: Span, revision: number, prefix: string, suffix: string): CommentAnchor | null {
  let { from, to } = span;
  const passed = (at: number) => at >= 0 && PASSED.has(doc.nodeAt(at)?.type.name ?? "");
  const on = (from: number, to: number) => createCommentAnchor(doc, from, to, revision);
  while (passed(from - 1) && on(from, span.to)?.prefix !== prefix) from -= 1;
  while (passed(to) && on(span.from, to)?.suffix !== suffix) to += 1;
  if (on(from, span.to)?.prefix !== prefix) from = span.from;
  if (on(span.from, to)?.suffix !== suffix) to = span.to;
  return on(from, to);
}

/** `a` on the words at `span`, if they are exactly `words` with the same text before and after; else null. */
function cover(a: Annotation, doc: ProseMirrorNode, span: Span | null, revision: number, { quote, prefix, suffix }: Words): Annotation | null {
  const anchor = span && edged(doc, span, revision, prefix, suffix);
  return anchor && anchor.prefix === prefix && anchor.suffix === suffix && doc.textBetween(anchor.from, anchor.to, "\n") === quote
    ? { ...a, quote, anchor }
    : null;
}

/** A lost comment whose own words stand at its spot again; null when they do not. The section is never searched. */
export function reattachAt(a: Annotation, doc: ProseMirrorNode, entryRevision: number): Annotation | null {
  const { anchor, quote } = a;
  if (!anchor?.lost) return null;
  return cover(a, doc, matchAt(doc, anchor.from, quote), entryRevision, { quote, prefix: anchor.prefix, suffix: anchor.suffix });
}

/** The remembered whole comment at its remembered spot (that spot only): back, and forgotten; else null and kept. */
export function restoreFromMemory(projectId: string, a: Annotation, doc: ProseMirrorNode, entryRevision: number): Annotation | null {
  const memory = recall(projectId, a.entryId, a.id);
  const { anchor } = a;
  if (!memory || !anchor) return null;
  const words = matchAt(doc, memory.at, memory.quote);
  // Only a comment still at its spot: lost, or on a part of these words. One attached elsewhere by hand stays there.
  if (!words || (!anchor.lost && !(anchor.status === "attached" && anchor.from >= words.from && anchor.to <= words.to))) return null;
  const whole = anchor.from === words.from && anchor.to === words.to && a.quote === memory.quote && !anchor.lost;
  const back = whole ? null : cover(a, doc, words, entryRevision, { quote: memory.quote, prefix: memory.anchor.prefix, suffix: memory.anchor.suffix });
  if (whole || back) forget(projectId, a.entryId, a.id);
  return back;
}

/** Where a change wrote, in the new document and in order, ranges that touch joined. From and to the same: it only deleted. */
export function written({ mapping }: Transaction): Span[] {
  const spans: Span[] = [];
  mapping.maps.forEach((map, i) => {
    const later = mapping.slice(i + 1);
    map.forEach((_from, _to, start, end) => {
      const from = later.map(start, 1);
      spans.push({ from, to: Math.max(from, later.map(end, -1)) });
    });
  });
  const joined: Span[] = [];
  for (const span of spans.sort((a, b) => a.from - b.from)) {
    const last = joined[joined.length - 1];
    if (last && span.from <= last.to) last.to = Math.max(last.to, span.to);
    else joined.push(span);
  }
  return joined;
}

/** Whether every letter of `span` is in one of `parts`: a space or a paragraph's edge between them may be neither. */
function madeOf(doc: ProseMirrorNode, span: Span, parts: Span[]): boolean {
  const bare = (from: number, to: number) => from >= to || !doc.textBetween(from, to, "\n").trim();
  let at = span.from;
  for (const part of parts.sort((a, b) => a.from - b.from)) {
    if (part.to <= at || part.from >= span.to) continue;
    if (!bare(at, part.from)) return false;
    at = part.to;
  }
  return bare(at, span.to);
}

/** Whether `was` is `now` with one stretch left out, after which it goes on as `on`. */
function lessOne(was: string, now: string, on: string): boolean {
  if (was === now || was === on) return true;
  for (let k = 1; k < was.length && was[k - 1] === now[k - 1]; k++) if (on.startsWith(was.slice(k))) return true;
  return false;
}
const reversed = (text: string) => [...text].reverse().join("");

/**
 * Undo brought back more than was seen to go since the comment's first letter went: Backspace or Delete was held from
 * beside the words into them, and it is all one undo. The text around them was noted when that beside them had gone, so
 * on one side it is what stands there now without a stretch of what came back; on the other it is the same.
 */
function backWithMore(a: Annotation, doc: ProseMirrorNode, revision: number, { quote, prefix, suffix }: Words, put: Span[], own: Span[]): Annotation | null {
  const found = matchingRanges(doc, quote).filter((s) =>
    own.every((o) => o.from >= s.from && o.to <= s.to) && put.some((w) => w.from < s.to && w.to > s.from) && madeOf(doc, s, [...put, ...own]));
  if (found.length !== 1) return null;
  const [s] = found;
  const over = put.filter((w) => w.from <= s.to && w.to >= s.from);
  const near = edged(doc, s, revision, prefix, suffix);
  const far = createCommentAnchor(doc, Math.min(s.from, over[0].from), Math.max(s.to, over[over.length - 1].to), revision);
  if (!near || !far) return null;
  const same = (near.prefix === prefix && lessOne(suffix, near.suffix, far.suffix)) ||
    (near.suffix === suffix && lessOne(reversed(prefix), reversed(near.prefix), reversed(far.prefix)));
  return same ? { ...a, quote, anchor: near } : null;
}

/**
 * After a change: a comment with a remembered whole covers all of it again, if its words stand at its spot again and
 * are its own: what is left of them and text put in since. An equal sentence that has only come to stand there is not.
 */
export function comeBack(projectId: string, a: Annotation, doc: ProseMirrorNode, revision: number, changes: () => Span[], undone = false): Annotation {
  const memory = recall(projectId, a.entryId, a.id);
  const anchor = a.anchor!;
  if (anchor.lost ? anchor.entryRevision !== revision : !memory || anchor.status !== "attached") return a;
  // With no memory (one too many to hold, or lost before this session) the lost comment itself says what and where.
  const { at, quote, fresh, anchor: around } = memory ?? { at: anchor.from, quote: a.quote, fresh: undefined, anchor };
  const put = changes();
  // Only a change at the spot or beside it (a context's length) can have completed the words.
  const reach = at + places({ quote, anchor: around });
  if (!put.some((w) => w.from <= reach + 48 && w.to >= at - 48)) return a;
  const meets = (w: Span, span: Span) => w.to > w.from && w.from < span.to && w.to > span.from;
  // Whole paragraphs went: the spot is between two, and a paste writes from inside the first, one place further on.
  const between = anchor.lost && at <= doc.content.size && !doc.resolve(at).parent.inlineContent;
  if (memory) {
    const own = anchor.lost ? [] : [{ from: anchor.from, to: anchor.to }];
    const words = fresh && fresh.from < reach && fresh.to > at ? matchAt(doc, at, quote) : null;
    const back = words && madeOf(doc, words, [fresh!, ...own]) ? restoreFromMemory(projectId, a, doc, revision) : null;
    const more = !back && undone && memory.size !== undefined && doc.content.size > memory.size
      ? backWithMore(a, doc, revision, { quote, prefix: around.prefix, suffix: around.suffix }, put, own) : null;
    if (more) forget(projectId, a.entryId, a.id);
    if (back || more || !between) return back ?? more ?? a;
  } else {
    const span = put.some((w) => w.from < reach && w.to > at) ? matchAt(doc, at, quote) : null;
    const here = span && put.some((w) => meets(w, span)) ? reattachAt(a, doc, revision) : null;
    if (here) return here;
  }
  // More than the words was deleted and has come back over the spot: found with its text before and after, once, in it.
  const over = put.find((w) => w.from <= (between ? at + 1 : at) && at <= w.to);
  if (!over || over.to - over.from < quote.length) return a;
  const words = { quote, prefix: around.prefix, suffix: around.suffix };
  const found = matchingRanges(doc, quote).flatMap((s) => {
    // With a memory the count stays in charge: a neighbour that came back to be paid off is not in `fresh`.
    const put = s.from >= over.from && s.to <= over.to && (!memory || (!!fresh && s.from >= fresh.from && s.to <= fresh.to));
    const back = put ? cover(a, doc, s, revision, words) : null;
    return back ? [back] : [];
  });
  if (found.length !== 1) return a;
  forget(projectId, a.entryId, a.id);
  return found[0];
}
