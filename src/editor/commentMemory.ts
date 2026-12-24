import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Mapping, StepMap } from "@tiptap/pm/transform";
import type { Annotation, CommentAnchor } from "../model";
import { mapAt, type PutBack, type Span } from "./commentMapping";
import { onTimelineDropped } from "../undo/timeline";

/** One deletion at a remembered spot: what it took before the spot, in all, and of the neighbours after it. */
type Gone = { before: number; size: number; right: number };

/**
 * K7.2: a comment as it was before its first letter went, so it can cover all of its words again when they come back
 * at their spot. In memory only, never saved. `at` is where its first letter stood, carried through every change.
 */
export type Remembered = {
  id: string; projectId: string; entryId: string; anchor: CommentAnchor; quote: string; at: number;
  /**
   * Text that has yet to come back at the spot, in the order it does: what was deleted right before it since (`behind`),
   * right after it once the words were all gone (`ahead`; below zero: new text), and last what went before the first
   * letter in the very change that took it (`offset`).
   */
  behind?: number; ahead?: number; offset?: number;
  /** Each deletion at the spot since, the last one last. */
  gone?: Gone[];
  /** What changes at the spot also deleted past the comment's own length. */
  beyond?: number;
  /** The text at the spot put in since, neighbours that came back left out: besides what is left of them, only this can be the comment's words. */
  fresh?: Span;
  /** The longest the section can get by undoing all that was seen since the first letter went: longer, and more came back. */
  size?: number;
};

const LIMIT = 200;
// `revision`: the section's content revision `at` is right for. A project undo puts older text back without a mapping,
// so a spot of any other revision is not carried on (K7.3). Absent after a move on purpose, until the next change.
const held = new Map<string, { memory: Remembered; revision?: number }>();
// A duplicated project keeps its comments' ids, so the id alone is never a key.
const keyOf = (projectId: string, entryId: string, id: string) => JSON.stringify([projectId, entryId, id]);

let listening = false;
function keep(memory: Remembered, revision?: number) {
  // The memory ends when the project's tab closes. Asked for here and not at the top of the file: the history imports
  // this file's importers, and would not be there yet.
  if (!listening) listening = !!onTimelineDropped(forgetProject);
  held.set(keyOf(memory.projectId, memory.entryId, memory.id), { memory, revision });
  while (held.size > LIMIT) held.delete(held.keys().next().value!);
}

/**
 * Keeps `before`, the comment as it was before this change; `at` is its spot after it (of the section's `revision`),
 * `from`: see `owed`. The first one kept stays.
 */
export function remember(projectId: string, before: Annotation, at: number, revision = before.anchor!.entryRevision + 1, from?: ReturnType<typeof owed>, size?: number): void {
  const { id, entryId, anchor, quote } = before;
  if (!anchor || held.has(keyOf(projectId, entryId, id))) return;
  keep({ id, projectId, entryId, anchor, quote, at, ...set({ size, ...from, beyond: Math.max(0, (from?.beyond ?? 0) - places(quote)) }) }, revision);
}

/** How the longest a section can get changes: by what is put in, and by what Undo takes away again. */
export function longer(mapping: Mapping | StepMap, undone: boolean): number {
  let by = 0;
  for (const map of stepMaps(mapping)) map.forEach((from, to, start, end) => void (by += undone ? from - to : end - start));
  return by;
}

/** Whether `part` is `whole` with nothing but letters taken out. */
export function isLeftOf(part: string, whole: string): boolean {
  let i = 0;
  for (let j = 0; i < part.length && j < whole.length; j++) if (part[i] === whole[j]) i++;
  return i === part.length;
}

/** The places words take, at most: a paragraph break takes more than the one in `quote`. */
export const places = (quote: string): number => quote.length + 8 * (quote.split("\n").length - 1);

/** Only what says something is kept. */
const set = (counts: Partial<Remembered>) => Object.fromEntries(Object.entries(counts).filter(([, value]) => value));

const stepMaps = (mapping: Mapping | StepMap): readonly StepMap[] => ("maps" in mapping ? mapping.maps : [mapping]);

/**
 * One step, for a spot: how much it deletes before the spot and after it, and what it puts in there, `size` long at
 * `start`. Null: it does not reach the spot. `between`: the spot is between two paragraphs, and the start of the words
 * of the second one is beside it too.
 */
function atSpot(map: StepMap, at: number, between = false): { before: number; after: number; start: number; size: number } | null {
  let hit: ReturnType<typeof atSpot> = null;
  map.forEach((from, to, start, end) => void (hit ??= from <= at + (between ? 1 : 0) && at <= to ? { before: Math.max(0, at - from), after: to - Math.max(at, from), start, size: end - start } : null));
  return hit;
}

/** `fresh` and `more` as one, when they touch or cross; else `fresh`, or `more` when there is none or it is at the spot. */
function joined(fresh: Span | undefined, more: Span, atItsSpot: boolean): Span | undefined {
  if (more.to <= more.from) return fresh;
  if (fresh && more.from <= fresh.to && more.to >= fresh.from) return { from: Math.min(fresh.from, more.from), to: Math.max(fresh.to, more.to) };
  return atItsSpot || !fresh ? more : fresh;
}

/**
 * Where the comment at `at`, losing letters, stands in the text its change deletes: `offset` is what of that lies before
 * its first letter, so its words are looked for that far on when the text comes back. What the change typed there
 * instead is `fresh`, and counts below zero in `ahead`.
 */
export function owed(at: number, mapping: Mapping | StepMap): { offset: number; ahead: number; beyond: number; fresh?: Span } {
  let offset = 0, ahead = 0, beyond = 0;
  let fresh: Span | undefined;
  for (const map of stepMaps(mapping)) {
    fresh &&= { from: map.map(fresh.from, 1), to: map.map(fresh.to, -1) };
    const hit = atSpot(map, at);
    if (hit) {
      offset += hit.before;
      beyond += hit.after;
      ahead -= hit.size;
      fresh = joined(fresh, { from: hit.start, to: hit.start + hit.size }, true);
    }
    at = map.map(at, -1);
  }
  return { offset, ahead, beyond, fresh };
}

/**
 * One change carries a remembered spot. What it deletes next to the spot is counted, and what it puts in there pays
 * that back first: an equal sentence that was deleted beside the comment's and comes back is never taken for it.
 * More put in there than was ever seen to leave holds text deleted before the count began: nothing in it is taken.
 */
function carried(memory: Remembered, mapping: Mapping | StepMap, lost: boolean, back?: readonly PutBack[], docs?: readonly ProseMirrorNode[], undone = false): Remembered {
  const { behind: _b, ahead: _a, offset: _o, beyond: _y, fresh: _f, gone: _g, ...rest } = memory;
  let { at, behind = 0, ahead = 0, offset = 0, beyond = 0, fresh, gone = [] } = memory;
  const moved = mapAt(at, mapping, back);
  if (moved !== mapAt(at, mapping)) [at, fresh] = [moved, undefined]; // along with its paragraph: the neighbours came too
  else for (const [i, map] of stepMaps(mapping).entries()) {
    fresh &&= { from: map.map(fresh.from, 1), to: map.map(fresh.to, -1) };
    const page = docs?.[i];
    const between = lost && !!page && at <= page.content.size && !page.resolve(at).parent.inlineContent;
    const hit = atSpot(map, at, between);
    if (!hit) {
      at = map.map(at, -1);
      // Put in further along the words (the letters after those still there), or on from what is fresh already.
      map.forEach((_from, _to, start, end) => {
        if (fresh || (start >= at && start < at + memory.quote.length + 8)) fresh = joined(fresh, { from: start, to: end }, false);
      });
      continue;
    }
    const { start, size } = hit;
    behind += hit.before;
    if (lost) ahead += hit.after;
    else beyond += Math.max(0, hit.after - places(memory.quote));
    const more = size > Math.max(0, behind) + Math.max(0, ahead) + offset + beyond + places(memory.quote);
    // The neighbour deleted before the spot comes back first, then the one after it, and only then the comment's own.
    // Undo brings back the last deletion first, or a few made in one go: when that is what came back, no guess is needed.
    let known: Gone | undefined;
    if (undone && size) {
      let n = gone.length;
      known = { before: 0, size: 0, right: 0 };
      while (n && known.size < size) {
        const last = gone[--n];
        known = { before: known.before + last.before, size: known.size + last.size, right: known.right + last.right };
      }
      if (known.size !== size) [known, n] = [undefined, 0];
      gone = gone.slice(0, n);
    } else if (!undone && hit.before + hit.after) gone = [...gone, { before: hit.before, size: hit.before + hit.after, right: lost ? Math.max(0, Math.min(hit.after, ahead)) : 0 }];
    const left = known?.before ?? Math.min(size, Math.max(0, behind));
    const right = known?.right ?? Math.min(size - left, Math.max(0, ahead));
    const own = start > at || known ? 0 : Math.min(size - left - right, offset); // in the second paragraph: nothing went before the first letter there
    behind -= left;
    offset -= own;
    if (lost) ahead -= size - left;
    if (start <= at) at = start + left + own;
    fresh = more ? undefined : joined(fresh, { from: start + left, to: start + size - right }, true);
  }
  return { ...rest, at, ...(gone.length ? { gone } : {}), ...set({ behind, ahead, offset, beyond, fresh: fresh && fresh.to > fresh.from ? fresh : undefined }) };
}

/** Carries every spot of a section through a change of it. `nextRevision`: the section's revision after the change; `back`: see `putBack`; `lost`: the comments that had none of their words left before it. */
export function carryMemory(projectId: string, entryId: string, mapping: Mapping | StepMap, nextRevision?: number, back?: readonly PutBack[], lost?: ReadonlySet<string>, docs?: readonly ProseMirrorNode[], undone = false): void {
  const by = longer(mapping, undone);
  for (const [key, { memory, revision }] of held) {
    if (memory.projectId !== projectId || memory.entryId !== entryId) continue;
    if (nextRevision !== undefined && revision !== undefined && revision !== nextRevision - 1) held.delete(key);
    else {
      const next = carried(memory, mapping, !!lost?.has(memory.id), back, docs, undone);
      held.set(key, { memory: next.size === undefined ? next : { ...next, size: next.size + by }, revision: nextRevision });
    }
  }
}

/**
 * For a change with no mapping (a project undo or redo), which lets a section's memory go: holds it, and answers with
 * the way to put it back, each spot moved by `shift` (null: it cannot be told, so it stays forgotten).
 */
export function holdMemory(projectId: string, entryId: string): (shift: (at: number, id: string) => number | null, revision: number) => void {
  const mine = [...held.values()].map((h) => h.memory).filter((m) => m.projectId === projectId && m.entryId === entryId);
  return (shift, revision) => {
    for (const memory of mine) {
      const by = shift(memory.at, memory.id);
      const { fresh: _f, size: _s, ...kept } = memory; // where text was put in, and how long the section can get, is known no more
      if (by !== null) keep({ ...kept, at: memory.at + by }, revision);
    }
  };
}

export const hasRoom = (): boolean => held.size < LIMIT;

export function recall(projectId: string, entryId: string, id: string): Remembered | undefined {
  return held.get(keyOf(projectId, entryId, id))?.memory;
}

export function forget(projectId: string, entryId: string, id: string): void {
  held.delete(keyOf(projectId, entryId, id));
}

function forgetWhere(gone: (memory: Remembered) => boolean) {
  for (const [key, { memory }] of held) if (gone(memory)) held.delete(key);
}

export function forgetEntry(projectId: string, entryId: string): void {
  forgetWhere((m) => m.projectId === projectId && m.entryId === entryId);
}

export function forgetProject(projectId: string): void {
  forgetWhere((m) => m.projectId === projectId);
}

/** A comment moved on purpose takes its memory to its new section and spot. */
export function moveMemory(projectId: string, id: string, fromEntryId: string, toEntryId: string, at: number): void {
  const memory = recall(projectId, fromEntryId, id);
  if (!memory) return;
  forget(projectId, fromEntryId, id);
  const { anchor, quote } = memory; // the counts and places are those of the old section
  keep({ id, projectId, entryId: toEntryId, anchor, quote, at });
}
