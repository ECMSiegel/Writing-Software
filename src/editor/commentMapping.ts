import type { Fragment, Slice } from "@tiptap/pm/model";
import { ReplaceAroundStep, ReplaceStep, type Mapping, type StepMap, type Transform } from "@tiptap/pm/transform";

export type Span = { from: number; to: number };

/** The step maps of a mapping, in order; a single step map is a mapping of one. */
export function stepMaps(mapping: Mapping | StepMap): readonly StepMap[] {
  if (!("maps" in mapping)) return [mapping];
  const { maps, from, to } = mapping;
  return from === 0 && to === maps.length ? maps : maps.slice(from, to);
}

/** Text that step `taken` takes out, `from` to `to` before it, and step `put`, the same or a later one, puts in again at `at`. */
export type PutBack = Span & { taken: number; put: number; at: number };
type Run = { letters: string; step: number; at: number; content: Fragment; whole: boolean };

/** The text of each paragraph, or part of one, that a slice holds, with its place when the slice stands at `at`. */
function runsOf({ content, openStart, openEnd }: Slice, at: number, step: number): Run[] {
  const runs: Run[] = [];
  const add = (content: Fragment, at: number, whole: boolean) => {
    const letters = content.textBetween(0, content.size, "\n");
    if (letters) runs.push({ letters, step, at, content, whole });
  };
  if (content.firstChild?.isInline) add(content, at, false);
  else content.descendants((node, pos) => {
    if (!node.isTextblock) return;
    add(node.content, at - openStart + pos + 1, pos >= openStart && pos + node.nodeSize <= content.size - openEnd);
    return false;
  });
  return runs;
}

/**
 * The paragraphs a change takes out and puts back unchanged. The editor's own keys join a paragraph to a list or a quote
 * that way, and so do Merge cells, Delete row under a merged cell, and undoing any of them; a step map sees only the
 * deletion. Taken once and put once in the whole change, or it cannot be told whose text it is. And moved, not replaced:
 * either one step that joins it to a quote, or parts it from one, and touches no other words; or a step that takes it
 * whole and a later one that puts it whole, unless both put cells in the place of cells: that is a paste.
 */
export function putBack({ steps, docs, doc }: Transform): PutBack[] {
  const taken: Run[][] = [];
  const put: Run[][] = [];
  steps.forEach((step, i) => {
    const replaced = step instanceof ReplaceStep;
    taken.push(replaced && step.to > step.from ? runsOf(docs[i].slice(step.from, step.to), step.from, i) : []);
    // Text put in around what stays is only counted: its place is not read from the step.
    const around = step instanceof ReplaceAroundStep ? runsOf(step.slice, step.from, i).map((run) => ({ ...run, whole: false })) : [];
    put.push(replaced ? runsOf(step.slice, step.from, i) : around);
  });
  if (!taken.some((runs) => runs.length)) return [];
  const once = (all: Run[][]) => {
    const found = new Map<string, Run | null>();
    for (const run of all.flat()) found.set(run.letters, found.has(run.letters) ? null : run);
    return found;
  };
  const cells = ({ content }: Slice) => !!content.firstChild?.type.spec.tableRole;
  const moved = (was: Run, now: Run) => {
    if (!(steps[now.step] instanceof ReplaceStep)) return false;
    const [out, back] = [steps[was.step] as ReplaceStep, steps[now.step] as ReplaceStep];
    if (was.step === now.step) {
      // Into a quote's last line, or out of it: from inside the quote to the very end of the paragraph. A selection typed
      // or pasted over ends inside a paragraph, never there.
      const { openStart, openEnd } = was.whole ? docs[was.step].slice(out.from, out.to) : out.slice;
      return was.whole !== now.whole && taken[was.step].length === 1 && put[was.step].length === 1 && openStart > 1 && !openEnd;
    }
    // Whole: with its own edges, or, dragged from the start of one line to the start of the next, once more all of a paragraph.
    const whole = (run: Run, page: typeof doc) => {
      const $at = page.resolve(run.at);
      return run.whole || ($at.parent.isTextblock && !$at.parentOffset && $at.parent.content.eq(run.content));
    };
    if (was.step > now.step || !whole(was, docs[was.step]) || !whole(now, docs[now.step + 1] ?? doc)) return false;
    return !put[was.step].length && !taken[now.step].length && !(cells(out.slice) && cells(back.slice));
  };
  const later = once(put);
  const back: PutBack[] = [];
  for (const [letters, was] of once(taken)) {
    const now = later.get(letters);
    if (was && now && was.content.eq(now.content) && moved(was, now))
      back.push({ taken: was.step, from: was.at, to: was.at + was.content.size, put: now.step, at: now.at });
  }
  return back;
}

function carry(at: number, maps: readonly StepMap[], back: readonly PutBack[], start = 0): number {
  for (let i = start; i < maps.length; i++) {
    const along = back.find((b) => b.taken === i && at >= b.from && at <= b.to);
    if (along) [at, i] = [along.at + at - along.from, along.put];
    else at = maps[i].map(at, -1);
  }
  return at;
}

/** A spot carried through a change, along with text that is put back when `back` is given. Words typed at the spot go after it. */
export function mapAt(at: number, mapping: Mapping | StepMap, back: readonly PutBack[] = []): number {
  return carry(at, stepMaps(mapping), back);
}

/** What one step leaves of the given pieces: a deleted or replaced part goes, the text put in belongs to no piece. */
function surviving(pieces: Span[], map: StepMap): Span[] {
  const left: Span[] = [];
  for (const piece of pieces) {
    let start = piece.from;
    let shift = 0;
    map.forEach((oldStart, oldEnd, newStart, newEnd) => {
      if (oldStart >= piece.to) return;
      if (oldStart > start) left.push({ from: start + newStart - oldStart, to: newStart });
      start = Math.max(start, oldEnd);
      shift = newEnd - oldEnd;
    });
    if (piece.to > start) left.push({ from: start + shift, to: piece.to + shift });
  }
  return left;
}

/**
 * The parts of a span that no step of the change deleted, in order; with `back`, also those put back unchanged. None
 * left: `at` is the spot where the last of them stood, carried through every later step (K7.1).
 */
export function mapPieces(span: Span, mapping: Mapping | StepMap, back: readonly PutBack[] = []): Span[] | { lost: true; at: number } {
  const maps = stepMaps(mapping);
  let pieces: Span[] = [span];
  let last = { at: span.from, step: 0 };
  const away: (Span & { put: number })[] = [];
  maps.forEach((map, i) => {
    if (pieces.length) last = { at: pieces[0].from, step: i };
    for (const b of back) {
      if (b.taken !== i) continue;
      for (const piece of pieces) {
        const from = Math.max(piece.from, b.from), to = Math.min(piece.to, b.to);
        if (to > from) away.push({ from: b.at + from - b.from, to: b.at + to - b.from, put: b.put });
      }
    }
    pieces = surviving(pieces, map);
    for (const { from, to, put } of away) if (put === i) pieces.push({ from, to });
  });
  if (!pieces.length) return { lost: true, at: carry(last.at, maps, back, last.step) };
  return back.length ? pieces.sort((a, b) => a.from - b.from) : pieces;
}

/**
 * A span carried through a change: from its first surviving letter to its last, so text put in at an edge, or in place
 * of an edge, stays outside and text put in between stays inside. Nothing left of it: lost, with its spot.
 */
export function mapSpan(span: Span, mapping: Mapping | StepMap): Span | { lost: true; at: number } {
  const left = mapPieces(span, mapping);
  return "lost" in left ? left : { from: left[0].from, to: left[left.length - 1].to };
}
