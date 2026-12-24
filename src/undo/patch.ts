import { getSchema, type JSONContent } from "@tiptap/core";
import type { Fragment } from "@tiptap/pm/model";
import { createCommentAnchor, resolveCommentAnchor, stretchOf, touches, withCommentRevisions } from "../editor/commentAnchors";
import { forget, holdMemory, recall } from "../editor/commentMemory";
import { documentExtensions } from "../editor/extensions";
import { defaultPageLayout } from "../editor/formatting";
import { now, textOf, type Annotation, type CommentAnchor, type Entry, type Project } from "../model";
import { editorSettings } from "../research/documentSettingsDefaults";
import { removeFootnoteMarkers } from "../research/removeFootnote";

// What one step of undo changed, field by field (CONTRACTS K6.6), so that it can be taken back after later changes
// elsewhere. A path is the keys to a value, "/" between them; a record in a list is named by its id
// ("entries/<id>/title"). A field the lists below do not name is compared whole, so what a newer version adds survives.

export type Change =
  | { kind: "field"; path: string; before: unknown; after: unknown }
  /** A whole record of a list, added or removed. `words`: those of its section when the comment was removed. */
  | { kind: "record"; path: string; before: unknown; after: unknown; words?: unknown }
  /** The order of a list and what is in it, by id. */
  | { kind: "ids"; path: string; before: string[]; after: string[] };
export type Patch = { changes: Change[] };
export type Direction = "undo" | "redo";

type Fields = Record<string, unknown>;
type Item = Fields & { id: string };

const RECORDS = new Set(["entries", "annotations", "groups", "research/sources", "research/notes", "research/footnotes", "research/pdfs", "research/highlights"]);
/** Compared key by key; everything else is one value. */
const BY_KEY = new Set(["documentSettings", "pageLayout", "settings", "goals", "headerColours", "groupTitles", "research"]);
const IDS = new Set(["order", "sidebarOrder", "bottomOrder", "sidebarHidden"]);
/** Never part of a step: stamps, which are made again, and how the page is shown. */
const LEFT_OUT: Record<string, string[]> = {
  "": ["id", "createdAt", "revision", "updatedAt"],
  entries: ["text", "updatedAt", "contentRevision"],
  pageLayout: ["mode", "zoom"],
};

export const LATER_TYPING = "Later typing in this section is in the way.";
const REORDERED = "That list was reordered after this step.";
const CHANGED = "That item changed after this step.";

const schema = getSchema(documentExtensions());

const join = (path: string, key: string) => (path ? path + "/" : "") + encodeURIComponent(key);
const keysOf = (path: string) => path.split("/").map(decodeURIComponent);
const isAnchor = (path: string) => /^annotations\/[^/]+\/anchor$/.test(path);
const isContent = (path: string) => /^entries\/[^/]+\/content$/.test(path);
/** What follows the words of a section: a comment's place, and in a step that changes words also those it holds. */
const followsWords = ({ changes }: Patch, path: string) =>
  isAnchor(path) || (/^annotations\/[^/]+\/quote$/.test(path) && changes.some((c) => isContent(c.path)));
const idsOf = (list: unknown) => ((list ?? []) as (string | Item)[]).map((x) => (typeof x === "string" ? x : x.id));
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** Equal as JSON, whatever the order of the keys: the Mac's store gives them back in its own. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && a.length !== (b as unknown[]).length) return false;
  return Object.keys({ ...a, ...b }).every((key) => sameJson((a as Fields)[key], (b as Fields)[key]));
}
/** An anchor's stamp follows the section's revision and is made again. */
const sameAnchor = (a: unknown, b: unknown) =>
  sameJson(a && { ...a, entryRevision: 0 }, b && { ...b, entryRevision: 0 });

/** A record as the writer made it: no stamps, and for a comment no place and quote, which follow the typing. */
function written(path: string, record: unknown): unknown {
  if (!record) return record;
  const [list] = path.split("/");
  const rest = { ...(record as Fields) };
  for (const key of list === "annotations" ? ["anchor", "quote"] : LEFT_OUT[list] ?? []) delete rest[key];
  return rest;
}

/** A project that stores no page layout is drawn with this one; a stored layout must be whole. */
const withLayout = (p: Project): Project => ({
  ...p,
  pageLayout: p.pageLayout ?? { ...defaultPageLayout, margin: editorSettings(p.documentSettings).marginInches * 96 },
});

export function diffProject(before: Project, after: Project): Patch {
  const changes: Change[] = [];
  const byKey = (path: string, kind: string, was: Fields, is: Fields) => {
    for (const key of Object.keys({ ...was, ...is })) {
      const [b, a, at] = [was[key], is[key], join(path, key)];
      if (b === a || LEFT_OUT[kind]?.includes(key)) continue;
      if (RECORDS.has(at)) records(at, (b ?? []) as Item[], (a ?? []) as Item[]);
      else if (BY_KEY.has(at)) byKey(at, at, (b ?? {}) as Fields, (a ?? {}) as Fields);
      else if (IDS.has(at)) ids(at, b, a);
      else if (!(isAnchor(at) ? sameAnchor : sameJson)(b, a)) changes.push({ kind: "field", path: at, before: b, after: a });
    }
  };
  const ids = (path: string, b: unknown, a: unknown) => {
    const [was, is] = [idsOf(b), idsOf(a)];
    if (!sameIds(was, is)) changes.push({ kind: "ids", path, before: was, after: is });
  };
  const records = (path: string, was: Item[], is: Item[]) => {
    ids(path, was, is);
    const [old, kept] = [new Map(was.map((r) => [r.id, r])), new Set(is.map((r) => r.id))];
    for (const record of is) {
      const prior = old.get(record.id);
      if (!prior) changes.push({ kind: "record", path: join(path, record.id), before: undefined, after: record });
      else if (prior !== record) byKey(join(path, record.id), path, prior, record);
    }
    for (const record of was)
      if (!kept.has(record.id)) changes.push({ kind: "record", path: join(path, record.id), before: record, after: undefined,
        ...(path === "annotations" && { words: before.entries.find((e) => e.id === record.entryId)?.content }) });
  };
  const layout = !before.pageLayout !== !after.pageLayout;
  byKey("", "", layout ? withLayout(before) : before, layout ? withLayout(after) : after);
  // A comment that stayed where it was in a section with other words is named too: one made since can then be told from it.
  const named = new Set(changes.map((c) => c.path));
  for (const a of after.annotations ?? []) {
    const old = before.annotations?.find((b) => b.id === a.id);
    if (!old?.anchor || !named.has(join(join("entries", a.entryId), "content"))) continue;
    // With its words: they can have changed by the time the step is taken back or put back.
    for (const key of ["anchor", "quote"] as const) {
      const at = join(join("annotations", a.id), key);
      if (!named.has(at)) changes.push({ kind: "field", path: at, before: old[key], after: a[key] });
    }
  }
  return { changes };
}

const read = (project: Project, keys: string[]): unknown =>
  keys.reduce<unknown>((at, key) => Array.isArray(at) ? at.find((r) => r.id === key) : (at as Fields | undefined)?.[key], project);

/** `node` with the value put at `keys`; undefined takes it out. */
function write(node: unknown, keys: string[], value: unknown, path = ""): unknown {
  const [key, ...rest] = keys;
  const at = join(path, key);
  const child = read(node as Project, [key]);
  const next = rest.length ? write(child ?? (RECORDS.has(at) ? [] : {}), rest, value, at) : value;
  if (Array.isArray(node))
    return next === undefined ? node.filter((r) => r.id !== key) : child ? node.map((r) => (r.id === key ? next : r)) : [...node, next];
  const { [key]: _old, ...others } = node as Fields;
  return next === undefined ? others : { ...(node as Fields), [key]: next };
}

/** The project with the parts a stored project must have whole, when the patch writes in one it lacks. */
function ready(p: Project, patch: Patch): Project {
  const writes = (key: string) => patch.changes.some((c) => c.path.startsWith(key + "/"));
  const project = !p.pageLayout && writes("pageLayout") ? withLayout(p) : p;
  return !p.research && writes("research") ? { ...project, research: { sources: [], notes: [], footnotes: [] } } : project;
}

/** The same words and marks, though one is written without the attributes an editor adds. */
const sameWords = (a: unknown, b: unknown) => schema.nodeFromJSON(a).eq(schema.nodeFromJSON(b));

/**
 * Something made since hangs on this record (a comment on the words of a section, a citation of a source, a section
 * under a header, a mark of a note): it would be lost with it. A comment without its words loses nothing more. `own`:
 * the ids of all the step changed.
 */
function usedSince(p: Project, own: Set<string>, id: string, note: boolean): boolean {
  return [
    ...(p.annotations ?? []).filter((a) => a.anchor?.status === "attached").map((a) => [a.id, a.entryId]),
    ...[...(p.research?.notes ?? []), ...(p.research?.footnotes ?? [])].map((n) => [n.id, n.sourceId]),
    ...p.entries.map((e) => [e.id, note && removeFootnoteMarkers(e.content, id) !== e.content ? id : e.group]),
  ].some(([user, on]) => on === id && !own.has(user!));
}

/** The words, and where each thing that is not words stands. */
function places(words: Fragment): string {
  const nodes: string[] = [];
  words.descendants((node, pos) => void (node.isText || nodes.push(`${node.type.name}${pos}`)));
  return nodes.join() + words.textBetween(0, words.size, "\n", "\0");
}

/**
 * How far a place in a section moves when its words go from `was` to `is`. Null: the words there change, or it cannot
 * be told which of two equal passages it is in.
 */
function shiftOf({ from, to }: Pick<CommentAnchor, "from" | "to">, was: unknown, is: unknown): number | null {
  const [old, next] = [was, is].map((content) => schema.nodeFromJSON(content).content);
  const start = old.findDiffStart(next);
  // Only marks or attributes differ ("Make them match"): nothing moved.
  if (start === null || (old.size === next.size && places(old) === places(next))) return 0;
  const { unsure } = stretchOf(old, next)!;
  // Only the end differs: all before it stands where it stood.
  if (unsure && start === Math.min(old.size, next.size) && !old.lastChild!.eq(next.lastChild!)) return to <= start ? 0 : null;
  // Words that got shorter by one of two equal lines: either could be the one that went.
  if (touches({ from, to }, unsure)) return null;
  const end = old.findDiffEnd(next)!;
  const [stays, follows] = [to <= start, from >= end.a];
  return stays === follows ? null : stays ? 0 : end.b - end.a;
}

/** The notes whose marks stand in these words. */
const notesIn = (words: JSONContent | undefined): string[] =>
  words ? [...(words.type === "footnoteReference" ? [words.attrs?.id as string] : []), ...(words.content ?? []).flatMap(notesIn)] : [];

/** Whether every part of the step can be taken back (or put back) now. Nothing is changed. */
export function canApply(current: Project, patch: Patch, dir: Direction): { ok: true } | { ok: false; why: string } {
  const [from, to] = dir === "undo" ? (["after", "before"] as const) : (["before", "after"] as const);
  const p = ready(current, patch);
  const no = (why: string) => ({ ok: false as const, why });
  const own = new Set(patch.changes.flatMap((c) => keysOf(c.path)));
  /** The words would bring back the mark of a note that has been deleted since. */
  const lacksNote = (is: unknown, then: unknown) => {
    const [there, notes] = [new Set(notesIn(is as JSONContent)), new Set(p.research?.footnotes.map((n) => n.id))];
    return notesIn(then as JSONContent).some((id) => !there.has(id) && !notes.has(id) && !own.has(id));
  };
  for (const change of patch.changes) {
    if (followsWords(patch, change.path)) continue; // never a reason to refuse: `rebuildStamps` checks it against the words
    const keys = keysOf(change.path);
    const is = read(p, keys);
    if (change.kind === "ids") {
      const [now, then] = [idsOf(is), change[from]];
      const [held, known] = [new Set(now), new Set(then)];
      if (!sameIds(now.filter((id) => known.has(id)), then.filter((id) => held.has(id)))) return no(REORDERED);
    } else if (change.kind === "record") {
      if (!sameJson(written(change.path, is), written(change.path, change[from]))) return no(CHANGED);
      if (change[to] === undefined && usedSince(p, own, keys.at(-1)!, keys[1] === "footnotes")) return no(CHANGED);
      if (keys[0] === "entries" && lacksNote(undefined, (change[to] as Entry | undefined)?.content)) return no(CHANGED);
    } else {
      // A field of a record that was deleted since has nothing to go into.
      const record = keys.slice(0, keys[0] === "research" ? 3 : 2);
      if (record.length < keys.length && RECORDS.has(record.slice(0, -1).join("/")) && !read(p, record)) return no(CHANGED);
      const words = isContent(change.path);
      if (!sameJson(is, change[from]) && !(words && sameWords(is, change[from]))) return no(words ? LATER_TYPING : CHANGED);
      if (words && lacksNote(is, change[to])) return no(CHANGED);
      // A comment made since goes along with its words, or the step waits.
      if (words && p.annotations?.some((a) => a.entryId === keys[1] && a.anchor?.status === "attached" && !own.has(a.id) &&
        shiftOf(a.anchor, is, change[to]) === null)) return no(CHANGED);
    }
  }
  return { ok: true };
}

/**
 * A list's ids after a step: the order of `to`, without what a later change removed. An id only the list knows was
 * added later and keeps its place after the id before it.
 */
function mergedIds(now: string[], from: string[], to: string[]): string[] {
  const [held, known, next] = [new Set(now), new Set(from), new Set(to)];
  const result = [...next].filter((id) => !known.has(id) || held.has(id));
  let previous: string | undefined;
  for (const id of now) {
    if (!known.has(id) && !next.has(id)) result.splice(previous === undefined ? 0 : result.indexOf(previous) + 1, 0, id);
    else if (!next.has(id)) continue;
    previous = id;
  }
  return result;
}

/** The project with the step taken back or put back. Ask `canApply` first. */
export function applyPatch(current: Project, patch: Patch, dir: Direction): Project {
  const [from, to] = dir === "undo" ? (["after", "before"] as const) : (["before", "after"] as const);
  let p = ready(current, patch);
  const put = (path: string, value: unknown) => { p = write(p, keysOf(path), value) as Project; };
  for (const change of patch.changes) {
    if (change.kind === "ids") continue;
    const keys = keysOf(change.path);
    // A comment deleted since has no place to put back; an editor's own undo may have put the text back already.
    if (followsWords(patch, change.path) ? read(p, keys.slice(0, 2)) : !sameJson(read(p, keys), change[to])) put(change.path, change[to]);
  }
  for (const change of patch.changes) {
    if (change.kind !== "ids") continue;
    const list = (read(p, keysOf(change.path)) ?? []) as (string | Item)[];
    const ids = mergedIds(idsOf(list), change[from], change[to]);
    if (!RECORDS.has(change.path)) put(change.path, ids);
    else put(change.path, ids.flatMap((id) => (list as Item[]).filter((r) => r.id === id)));
  }
  return rebuildStamps(current, p, new Map(patch.changes.map((c) => [keysOf(c.path)[1], c.kind === "record" ? c.words : undefined])));
}

/**
 * Makes again what follows the words: an entry's text and dates, every revision, and each comment's hold on them.
 * `words`: by comment, the words its place was in, when they are not those of `applied`.
 */
export function rebuildStamps(before: Project, applied: Project, words?: Map<string, unknown>): Project {
  const was = new Map(before.entries.map((e) => [e.id, e]));
  // That function lets a changed section's remembered comments go, as after any change with no editor behind it (K7.2).
  // Here the words are known: each spot moves by what changed before it.
  const remembered = applied.entries.flatMap((e) => {
    const old = was.get(e.id);
    return old && old.content !== e.content ? [{ id: e.id, was: old.content, put: holdMemory(before.id, e.id) }] : [];
  });
  const next = withCommentRevisions(before, {
    ...applied,
    entries: applied.entries.map((e) => {
      const old = was.get(e.id);
      return !old || old === e ? e : { ...e, text: old.content === e.content ? e.text : textOf(e.content), updatedAt: now() };
    }),
  });
  for (const { id, was, put } of remembered) {
    const now = next.entries.find((e) => e.id === id)!;
    put((at, comment) => {
      const by = shiftOf({ from: at, to: at }, was, now.content);
      const [old, a] = [before, applied].map((p) => p.annotations?.find((a) => a.id === comment));
      if (by !== null || !a?.anchor || a === old) return by;
      // Text put back right at the spot, with the comment the step puts back in it: the spot is where that comment starts.
      if (a.entryId === id) return a.anchor.status === "attached" ? a.anchor.from - at : null;
      // Put on again, the step takes the comment out with its words: the spot is where they stood, for the next Undo.
      return old?.entryId === id ? schema.nodeFromJSON(was).content.findDiffStart(schema.nodeFromJSON(now.content).content)! - at : null;
    }, now.contentRevision ?? 0);
  }
  if (!applied.annotations) return next;
  // Without a transaction that function lets go of every comment of a changed section. Here the words are exactly those
  // of before, so a place the patch put back is right again: stamped, then checked against them. A comment the patch
  // does not name stays with its words.
  const comments = new Map(before.annotations?.map((a) => [a.id, a]));
  const entries = new Map(next.entries.map((e) => [e.id, e]));
  return {
    ...next,
    annotations: applied.annotations.map((a, i) => {
      const [e, old] = [entries.get(a.entryId), was.get(a.entryId)];
      if (a.anchor && e && a !== comments.get(a.id)) {
        const back = held(a, e, words?.get(a.id));
        // Lost again where it was before its words were pasted in this section: what is remembered of another spot is not of this one.
        if (back.anchor!.lost && e.content !== old?.content && recall(before.id, e.id, a.id)?.at !== back.anchor!.from) forget(before.id, e.id, a.id);
        return back;
      }
      // An old comment without a place is looked for by its words, all over the section: it stays so while those stay.
      const by = e && old && e.content !== old.content ? shiftOf(a.anchor ?? { from: 0, to: Infinity }, old.content, e.content) : null;
      if (by === null) return next.annotations![i];
      if (!a.anchor) return a;
      const [from, to, stamp] = [a.anchor.from + by, a.anchor.to + by, e!.contentRevision ?? 0];
      const anchor = a.anchor.status === "attached"
        ? createCommentAnchor(schema.nodeFromJSON(e!.content), from, to, stamp) : { ...a.anchor, from, to, entryRevision: stamp };
      return anchor ? { ...a, anchor } : next.annotations![i];
    }),
  };
}

/**
 * The comment at its own place, or lost there when that place does not hold its words: never moved (K7), but by what
 * was written before its place since its section held `words`.
 */
function held(a: Annotation, e: Entry, words?: unknown): Annotation {
  const doc = schema.nodeFromJSON(e.content);
  const by = words ? shiftOf(a.anchor!, words, e.content) : null;
  const old = { ...a.anchor!, from: a.anchor!.from + (by ?? 0), to: a.anchor!.to + (by ?? 0), entryRevision: e.contentRevision ?? 0 };
  // The text beside its words can be new too.
  const anchor = by !== null && old.status === "attached" ? createCommentAnchor(doc, old.from, old.to, old.entryRevision) ?? old : old;
  const placed = { ...a, anchor };
  if (anchor.status !== "attached") return placed;
  if (resolveCommentAnchor(placed, doc)) return placed;
  const at = Math.min(anchor.from, doc.content.size);
  return { ...a, anchor: { ...anchor, from: at, to: at, status: "detached", lost: true } };
}
