// Find and replace across every section and fragment of a project. Pure functions: the
// sidebar and the replace dialog call them, and App.tsx saves the result through its usual
// project mutation. Footnote records, sources, notes and comments are never touched.
import type { JSONContent } from "@tiptap/react";
import { now, textOf, type Entry, type Project } from "../model";

/** Window event: the replace dialog opens; detail.query is the sidebar's find text. */
export const REPLACE_IN_PROJECT_EVENT = "personal-word:replace-in-project";

export type FindOptions = { caseSensitive: boolean; wholeWord: boolean };
export type ReplaceOptions = FindOptions & { titles?: boolean };
export type ProjectHit = { entryId: string; count: number; snippets: string[] };

/** Stands in for a non-text inline node (footnote reference, hard break, image) so no match runs across it. */
const LEAF = "￼";
const WORD = /[\p{L}\p{N}_]/u;
const INLINE = new Set(["text", "hardBreak", "footnoteReference", "image"]);

/** Start and end offsets of each match of `query` in `text`. Whole-word checks look at the letters beside a match. */
export function findRanges(text: string, query: string, opts: FindOptions): [number, number][] {
  if (!query || query.includes(LEAF)) return [];
  const needle = opts.caseSensitive ? query : query.toLowerCase();
  const haystack = opts.caseSensitive ? text : text.toLowerCase();
  if (haystack.length !== text.length) return []; // a case change that moves offsets: skip rather than mis-place
  const found: [number, number][] = [];
  let at = haystack.indexOf(needle);
  while (at !== -1) {
    const end = at + needle.length;
    const okStart = !opts.wholeWord || at === 0 || !WORD.test(text[at - 1]);
    const okEnd = !opts.wholeWord || end === text.length || !WORD.test(text[end]);
    if (okStart && okEnd) found.push([at, end]);
    at = haystack.indexOf(needle, end);
  }
  return found;
}

function replaceInText(text: string, query: string, replacement: string, opts: FindOptions): { text: string; count: number } {
  const ranges = findRanges(text, query, opts);
  let out = "";
  let pos = 0;
  for (const [from, to] of ranges) {
    out += text.slice(pos, from) + replacement;
    pos = to;
  }
  return { text: out + text.slice(pos), count: ranges.length };
}

/** Rewrites one run of inline nodes. A null replacement only counts. */
function rewriteRun(node: JSONContent, query: string, replacement: string | null, opts: FindOptions): { node: JSONContent; count: number } {
  const children = node.content ?? [];
  let text = "";
  const owner: number[] = [];
  children.forEach((child, index) => {
    const part = child.type === "text" ? child.text ?? "" : LEAF;
    for (let k = 0; k < part.length; k++) {
      text += part[k];
      owner.push(index);
    }
  });
  const ranges = findRanges(text, query, opts);
  if (replacement === null || ranges.length === 0) return { node, count: ranges.length };

  const out: JSONContent[] = [];
  const pushText = (value: string, marks: JSONContent["marks"]) => {
    const last = out[out.length - 1];
    if (last && last.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(marks ?? [])) {
      last.text += value;
    } else {
      out.push(marks ? { type: "text", text: value, marks } : { type: "text", text: value });
    }
  };
  let p = 0;
  let r = 0;
  while (p < text.length) {
    const [from, to] = ranges[r] ?? [-1, -1];
    if (p === from) {
      // The replacement keeps the marks of the first matched character.
      const first = children[owner[p]];
      if (replacement !== "") pushText(replacement, first.marks);
      p = to;
      r++;
      continue;
    }
    const child = children[owner[p]];
    if (child.type === "text") pushText(text[p], child.marks);
    else out.push(child);
    p++;
  }
  return { node: { ...node, content: out }, count: ranges.length };
}

/** A block whose children are all inline: its text runs are rewritten together. */
function isTextblock(node: JSONContent): boolean {
  return (node.content ?? []).every((child) => INLINE.has(child.type ?? ""));
}

function walk(node: JSONContent, query: string, replacement: string | null, opts: FindOptions): { node: JSONContent; count: number } {
  if (!node.content) return { node, count: 0 };
  if (isTextblock(node)) return rewriteRun(node, query, replacement, opts);
  let count = 0;
  let changed = false;
  const content = node.content.map((child) => {
    const result = walk(child, query, replacement, opts);
    count += result.count;
    if (result.node !== child) changed = true;
    return result.node;
  });
  return { node: changed ? { ...node, content } : node, count };
}

/** Replaces every match in a document. A null replacement only counts. The same node comes back when nothing changes. */
export function replaceInContent(content: JSONContent, query: string, replacement: string | null, opts: FindOptions): { content: JSONContent; count: number } {
  const result = walk(content, query, replacement, opts);
  return { content: result.node, count: result.count };
}

/** Sections and fragments that contain the query, with their match counts and a few snippets of context. */
export function findInProject(project: Project, query: string, opts: FindOptions): ProjectHit[] {
  const hits: ProjectHit[] = [];
  for (const entry of project.entries) {
    const count = replaceInContent(entry.content, query, null, opts).count;
    if (count === 0) continue;
    const text = textOf(entry.content).replace(/\s+/g, " ");
    const snippets = findRanges(text, query, opts).slice(0, 3).map(([from, to]) =>
      text.slice(Math.max(0, from - 30), from).trimStart() + text.slice(from, to) + text.slice(to, to + 30).trimEnd());
    hits.push({ entryId: entry.id, count, snippets });
  }
  return hits;
}

function replaceEntry(entry: Entry, query: string, replacement: string, opts: ReplaceOptions): { entry: Entry; replaced: number } {
  const body = replaceInContent(entry.content, query, replacement, opts);
  const title = opts.titles ? replaceInText(entry.title, query, replacement, opts) : { text: entry.title, count: 0 };
  const replaced = body.count + title.count;
  if (replaced === 0) return { entry, replaced: 0 };
  const next: Entry = { ...entry, title: title.text, updatedAt: now() };
  if (body.count > 0) {
    // The stored plain-text copy and the revision move with the document, as in an ordinary edit.
    next.content = body.content;
    next.text = textOf(body.content);
    next.contentRevision = (entry.contentRevision ?? 0) + 1;
  }
  return { entry: next, replaced };
}

/** Replaces every match in every section and fragment (and in titles when `titles` is set). Returns the project and how many matches changed. */
export function replaceInProject(project: Project, query: string, replacement: string, opts: ReplaceOptions): { project: Project; replaced: number } {
  if (!query) return { project, replaced: 0 };
  let replaced = 0;
  const entries = project.entries.map((entry) => {
    const result = replaceEntry(entry, query, replacement, opts);
    replaced += result.replaced;
    return result.entry;
  });
  if (replaced === 0) return { project, replaced: 0 };
  return { project: { ...project, entries }, replaced };
}
