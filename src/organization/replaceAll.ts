// Find and replace across every section and fragment of a project. Pure functions: the
// sidebar and the replace dialog call them, and App.tsx saves the result through its usual
// project mutation. Footnote text the writer typed is searched and replaced; the citation built from a
// source is never stored in it. Synopses, a fragment's origin context and the quoted words of comments change too
// (never a comment's own text); sources and notes are never touched.
import { getSchema } from "@tiptap/core";
import type { Node as ProseMirrorNode, Schema } from "@tiptap/pm/model";
import { StepMap } from "@tiptap/pm/transform";
import type { JSONContent } from "@tiptap/react";
import { now, textOf, type Annotation, type Entry, type Project } from "../model";
import { documentExtensions } from "../editor/extensions";
import { createCommentAnchor, resolveCommentAnchor } from "../editor/commentAnchors";
import { findMatches, type FindMatch } from "../editor/find";
import { footnoteLocations } from "../derived/footnoteLocations";
import { LEAF, WORD, findTextRanges, type FindOptions } from "./findCore";

/** Window event: the replace dialog opens; detail.query is the sidebar's find text. */
export const REPLACE_IN_PROJECT_EVENT = "personal-word:replace-in-project";

export type { FindOptions };
export type ReplaceOptions = FindOptions & { titles?: boolean };
export type ProjectHit = { entryId: string; count: number; snippets: string[] };
export type FootnoteHit = { footnoteId: string; entryId: string; count: number; snippet: string };

/** Something a reader can see. */
const SEEN = /[^\s\p{Cc}\p{Cf}]/u;

const INLINE = new Set(["text", "hardBreak", "footnoteReference", "image"]);

/** Start and end offsets of each match of `query` in `text`; the same rule as the Find bar. */
export const findRanges = findTextRanges;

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
  const text = children.map((child) => (child.type === "text" ? child.text ?? "" : LEAF)).join("");
  const ranges = findRanges(text, query, opts);
  if (replacement === null || ranges.length === 0) return { node, count: ranges.length };

  const out: JSONContent[] = [];
  let end = 0; // of this child in `text`
  let pos = 0; // copied up to here: a match can reach into the next child
  let r = 0;
  for (const child of children) {
    if (child.type !== "text") {
      out.push(child);
      pos = ++end;
      continue;
    }
    end += child.text?.length ?? 0;
    let value = "";
    // The replacement keeps the marks of the first matched character.
    for (; r < ranges.length && ranges[r][0] < end; r++) {
      value += text.slice(pos, ranges[r][0]) + replacement;
      pos = ranges[r][1];
    }
    value += text.slice(pos, end);
    pos = Math.max(pos, end);
    if (!value) continue;
    const last = out[out.length - 1];
    if (last?.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(child.marks ?? [])) last.text += value;
    else out.push(child.marks ? { type: "text", text: value, marks: child.marks } : { type: "text", text: value });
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

const isWord = (ch: string | undefined) => ch !== undefined && WORD.test(ch);

/**
 * A short piece of `text` around the match [from, to) (UTF-16 offsets): up to `reach` characters each side,
 * moved in to a whole word when the cut falls inside one (never past the match), trimmed, and marked with an
 * ellipsis on each side where text was left out. Browser stand-in (src/native/search.ts) and Rust (search.rs) follow the same rule.
 */
export function makeSnippet(text: string, from: number, to: number, reach: number): string {
  const chars = Array.from(text);
  let start = 0;
  let end = chars.length;
  let at = 0;
  for (let i = 0; i < chars.length; i++) {
    if (at === from) start = i;
    at += chars[i].length;
    if (at === to) end = i + 1;
  }
  let left = Math.max(0, start - reach);
  let right = Math.min(chars.length, end + reach);
  if (left > 0 && isWord(chars[left - 1]) && isWord(chars[left])) {
    while (left < start && isWord(chars[left])) left++;
    while (left < start && !isWord(chars[left])) left++;
  }
  if (right < chars.length && isWord(chars[right - 1]) && isWord(chars[right])) {
    while (right > end && isWord(chars[right - 1])) right--;
    while (right > end && !isWord(chars[right - 1])) right--;
  }
  const cutLeft = left > 0;
  const cutRight = right < chars.length;
  return (cutLeft ? "…" : "") + chars.slice(left, right).join("").trim() + (cutRight ? "…" : "");
}

/** Every text block of a document, as the text `rewriteRun` matches in (non-text inline nodes are LEAF). */
function blockTexts(node: JSONContent, out: string[]) {
  if (!node.content) return;
  if (!isTextblock(node)) {
    node.content.forEach((child) => blockTexts(child, out));
    return;
  }
  out.push(node.content.map((child) => (child.type === "text" ? child.text ?? "" : LEAF)).join(""));
}

/** Sections and fragments that contain the query, with their match counts and a few snippets of context. */
export function findInProject(project: Project, query: string, opts: FindOptions): ProjectHit[] {
  const hits: ProjectHit[] = [];
  for (const entry of project.entries) {
    const blocks: string[] = [];
    blockTexts(entry.content, blocks);
    let count = 0;
    const snippets: string[] = [];
    for (const block of blocks) {
      const ranges = findRanges(block, query, opts);
      count += ranges.length;
      const shown = block.replace(/[\s￼]/g, " ");
      for (const [from, to] of ranges) {
        if (snippets.length < 3) snippets.push(makeSnippet(shown, from, to, 30));
      }
    }
    if (count === 0) continue;
    hits.push({ entryId: entry.id, count, snippets });
  }
  return hits;
}

/** Footnotes whose typed text holds the query, in the order of the footnote records. A footnote no section or fragment references is not listed. */
export function findFootnotesInProject(project: Project, query: string, opts: FindOptions): FootnoteHit[] {
  const hits: FootnoteHit[] = [];
  const where = footnoteLocations(project);
  for (const note of project.research?.footnotes ?? []) {
    const place = where.get(note.id);
    if (!place) continue;
    const ranges = findRanges(note.text, query, opts);
    if (ranges.length === 0) continue;
    const shown = note.text.replace(/\s/g, " ");
    hits.push({ footnoteId: note.id, entryId: place.entryId, count: ranges.length, snippet: makeSnippet(shown, ranges[0][0], ranges[0][1], 30) });
  }
  return hits;
}

function replaceEntry(entry: Entry, query: string, replacement: string, opts: ReplaceOptions): { entry: Entry; replaced: number; hidden: number } {
  const body = replaceInContent(entry.content, query, replacement, opts);
  let title = opts.titles ? replaceInText(entry.title, query, replacement, opts) : { text: entry.title, count: 0 };
  // A project with an empty title is never saved: a title that would be left with nothing to see stays, uncounted.
  if (!SEEN.test(title.text)) title = { text: entry.title, count: 0 };
  // Texts the writer does not see on the page: the synopsis and a fragment's origin context.
  const synopsis = entry.synopsis ? replaceInText(entry.synopsis, query, replacement, opts) : { text: "", count: 0 };
  const origin = entry.origin?.context ? replaceInText(entry.origin.context, query, replacement, opts) : { text: "", count: 0 };
  const hidden = synopsis.count + origin.count;
  const replaced = body.count + title.count + hidden;
  if (replaced === 0) return { entry, replaced: 0, hidden: 0 };
  const next: Entry = { ...entry, title: title.text, updatedAt: now() };
  if (synopsis.count > 0) next.synopsis = synopsis.text;
  if (origin.count > 0 && entry.origin) next.origin = { ...entry.origin, context: origin.text };
  if (body.count > 0) {
    // The stored plain-text copy and the revision move with the document, as in an ordinary edit.
    next.content = body.content;
    next.text = textOf(body.content);
    next.contentRevision = (entry.contentRevision ?? 0) + 1;
  }
  return { entry: next, replaced, hidden };
}

let schema: Schema | undefined;

/**
 * The quote of a comment with the query replaced. Whole word looks at the quote with its stored neighbours
 * (anchor prefix and suffix) and rewrites only matches that lie wholly inside the quote; with no anchor it leaves the quote.
 */
function replaceInQuote(a: Annotation, query: string, replacement: string, opts: FindOptions): { quote: string; count: number } {
  if (!a.quote) return { quote: a.quote, count: 0 };
  if (!opts.wholeWord) {
    const out = replaceInText(a.quote, query, replacement, opts);
    return { quote: out.text, count: out.count };
  }
  if (!a.anchor) return { quote: a.quote, count: 0 };
  const lo = a.anchor.prefix.length;
  const hi = lo + a.quote.length;
  const text = a.anchor.prefix + a.quote + a.anchor.suffix;
  let quote = "";
  let pos = lo;
  let count = 0;
  for (const [from, to] of findRanges(text, query, opts)) {
    if (from < lo || to > hi) continue;
    quote += text.slice(pos, from) + replacement;
    pos = to;
    count++;
  }
  return { quote: quote + text.slice(pos, hi), count };
}

/** A section's page before and after the replace, the places replaced in it, and the map from the one to the other. */
type ReplacedPage = { doc: ProseMirrorNode; next: ProseMirrorNode; hits: FindMatch[]; map: StepMap; revision: number };

/** Null when the page reads as before, or when the places found do not add up to the new page. */
function replacedPage(was: Entry | undefined, after: Entry | undefined, query: string, replacement: string, opts: FindOptions): ReplacedPage | null {
  if (!was || !after || was.content === after.content) return null;
  try {
    schema ??= getSchema(documentExtensions());
    const [doc, next] = [schema.nodeFromJSON(was.content), schema.nodeFromJSON(after.content)];
    if (doc.eq(next)) return null; // "cat" for "cat": the section keeps its revision, so its comments keep theirs
    const hits = findMatches(doc, query, opts.caseSensitive, opts.wholeWord);
    const map = new StepMap(hits.flatMap(({ from, to }) => [from, to - from, replacement.length]));
    return map.map(doc.content.size) === next.content.size ? { doc, next, hits, map, revision: after.contentRevision ?? 0 } : null;
  } catch {
    return null;
  }
}

/**
 * An attached comment goes along with its place on the page and is never searched for: a match wholly inside it is
 * rewritten in it, one across its end is left out. Null when nothing of it is left or its place is not trusted.
 */
function followPage(a: Annotation, { doc, next, hits, map, revision }: ReplacedPage): { annotation: Annotation; count: number } | null {
  const at = a.anchor!.entryRevision === revision - 1 ? resolveCommentAnchor(a, doc) : null;
  if (!at) return null;
  const [from, to] = [map.map(at.from, 1), map.map(at.to, -1)];
  const quote = to > from ? next.textBetween(from, to, "\n") : "";
  const anchor = /\S/.test(quote) ? createCommentAnchor(next, from, to, revision) : null;
  return anchor && { annotation: { ...a, quote, anchor }, count: hits.filter((hit) => hit.from >= at.from && hit.to <= at.to).length };
}

/**
 * The comments after the replace. One that is attached follows its page (above), or is left to the usual rule at the
 * project mutation boundary, which detaches it; of any other the quoted words are rewritten. Comment text is never touched.
 */
function replaceInAnnotations(before: Project, entries: Entry[], query: string, replacement: string, opts: FindOptions): { annotations: Annotation[] | undefined; replaced: number } {
  const list = before.annotations;
  if (!list?.length) return { annotations: list, replaced: 0 };
  let replaced = 0;
  const pages = new Map<string, ReplacedPage | null>();
  const pageOf = (id: string) => {
    if (!pages.has(id)) pages.set(id, replacedPage(before.entries.find((e) => e.id === id), entries.find((e) => e.id === id), query, replacement, opts));
    return pages.get(id)!;
  };
  const next = list.map((a) => {
    if (a.anchor?.lost) return a; // C1: it waits for exactly its own words to come back, so they are never rewritten
    if (a.anchor?.status === "attached") {
      const page = pageOf(a.entryId);
      const followed = page && followPage(a, page);
      if (!followed) return a;
      replaced += followed.count;
      return followed.annotation;
    }
    const out = replaceInQuote(a, query, replacement, opts);
    if (out.count === 0) return a;
    replaced += out.count;
    return { ...a, quote: out.quote };
  });
  return { annotations: next.some((a, i) => a !== list[i]) ? next : list, replaced };
}

/**
 * Replaces every match in every section and fragment (and in titles when `titles` is set), and in synopses, fragment origin
 * contexts and the quoted words of comments. Returns the project and how many matches changed; `hidden` is the part of
 * that count in synopses, origin contexts and comment quotes, which the writer does not see on the page.
 */
export function replaceInProject(project: Project, query: string, replacement: string, opts: ReplaceOptions): { project: Project; replaced: number; hidden: number } {
  if (!query) return { project, replaced: 0, hidden: 0 };
  let replaced = 0;
  let hidden = 0;
  const entries = project.entries.map((entry) => {
    const result = replaceEntry(entry, query, replacement, opts);
    replaced += result.replaced;
    hidden += result.hidden;
    return result.entry;
  });
  const quotes = replaceInAnnotations(project, entries, query, replacement, opts);
  replaced += quotes.replaced;
  hidden += quotes.replaced;
  // Referenced footnotes: the typed text only. A note with a source and no text has nothing to match.
  const where = footnoteLocations(project);
  const data = project.research;
  let research = data;
  if (data) {
    let changed = false;
    const footnotes = data.footnotes.map((note) => {
      if (!where.has(note.id)) return note;
      const result = replaceInText(note.text, query, replacement, opts);
      if (result.count === 0) return note;
      changed = true;
      replaced += result.count;
      return { ...note, text: result.text };
    });
    if (changed) research = { ...data, footnotes };
  }
  if (replaced === 0) return { project, replaced: 0, hidden: 0 };
  const next: Project = { ...project, entries };
  if (research !== data) next.research = research;
  if (quotes.annotations !== project.annotations) next.annotations = quotes.annotations;
  return { project: next, replaced, hidden };
}

/**
 * What the counts of `replaceInProject` depend on in a replacement: null for anything a reader can see that is not itself a
 * match, as all of those give the same counts. With nothing to see, a title or a comment can be left empty; a match put
 * back as it was changes no page, so its comments are not counted.
 */
export function countedWith(query: string, replacement: string, opts: FindOptions): string | null {
  const found = findRanges(replacement, query, opts).some(([from, to]) => from === 0 && to === replacement.length);
  return found || !SEEN.test(replacement) ? replacement : null;
}
