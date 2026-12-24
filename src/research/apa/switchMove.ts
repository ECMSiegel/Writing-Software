// AP-24: switching a project's citation style moves its in-text citations around the sentence punctuation.
// Chicago puts a note number after the punctuation ("matter.¹"); APA puts the citation before it ("matter (Okafor, 2019).").
// Switching to APA moves each in-text citation before its punctuation and records on its note what it did (`apaMove`);
// switching back to Chicago moves back exactly those that are still in place and clears the record. Pure: project in,
// project out. Loaded only when a project switches style (a dynamic import), and never imports the APA engine.
// In every doubtful case nothing moves.
import { getSchema } from "@tiptap/core";
import type { Node as ProseMirrorNode, Schema } from "@tiptap/pm/model";
import type { JSONContent } from "@tiptap/react";
import { textOf, type Annotation, type Entry, type Project } from "../../model";
import { documentExtensions } from "../../editor/extensions";
import { createCommentAnchor, resolveCommentAnchor } from "../../editor/commentAnchors";
import type { ApaMove, Footnote, ResearchData } from "../types";

type Marks = JSONContent["marks"];
type Unit = { ch: string; marks: Marks } | { node: JSONContent };
const PUNCTUATION = [".", ",", ";", ":"] as const;
const QUOTES = ['"', "”"] as const;
// A full stop that also ends one of these abbreviations (a whole word) or a single capital initial is left alone:
// moving it would break the abbreviation.
const ABBREVIATION = /(?:^|[^\p{L}\p{N}])(?:et al|etc|e\.g|i\.e|pp?|eds?|vol|no|u\.s)$/iu;
const INITIAL = /(?:^|[^\p{L}\p{N}])\p{Lu}$/u;
// "..." "…" ". . ." before the full stop: an ellipsis, left alone.
const ELLIPSIS = /[.…]\s?$/u;

const isChar = (u: Unit | undefined): u is { ch: string; marks: Marks } => !!u && "ch" in u;
const isMark = (u: Unit | undefined): u is { node: JSONContent } => !!u && "node" in u && u.node.type === "footnoteReference";
const isSpace = (u: Unit | undefined) => isChar(u) && /\s/u.test(u.ch);
const markId = (u: { node: JSONContent }) => String(u.node.attrs?.id ?? "");

function toUnits(children: JSONContent[]): Unit[] {
  const out: Unit[] = [];
  for (const child of children) {
    if (child.type === "text") for (const ch of child.text ?? "") out.push({ ch, marks: child.marks });
    else out.push({ node: child });
  }
  return out;
}

/** Text runs with the same marks are joined, as the editor stores them; no empty run is left. */
function fromUnits(units: Unit[]): JSONContent[] {
  const out: JSONContent[] = [];
  let key = "";
  for (const u of units) {
    if (!isChar(u)) { out.push(u.node); key = ""; continue; }
    const k = JSON.stringify(u.marks?.length ? u.marks : []);
    const last = out[out.length - 1];
    if (last?.type === "text" && key === k) last.text += u.ch;
    else out.push(u.marks?.length ? { type: "text", marks: u.marks, text: u.ch } : { type: "text", text: u.ch });
    key = k;
  }
  return out;
}

/** Every cluster: one or more marks with only spaces between them, as [first, last] unit indexes. */
function clusters(units: Unit[]): [number, number][] {
  const found: [number, number][] = [];
  for (let i = 0; i < units.length; i++) {
    if (!isMark(units[i])) continue;
    let end = i;
    for (let j = i + 1; j < units.length; j++) {
      if (isMark(units[j])) end = j;
      else if (!isSpace(units[j])) break;
    }
    found.push([i, end]);
    i = end;
  }
  return found;
}
const idsIn = (units: Unit[], [from, to]: [number, number]) =>
  units.slice(from, to + 1).filter(isMark).map(markId);

/** A note APA draws in the sentence: it cites a source that exists, has no words of its own, and is not narrative. */
function movable(note: Footnote | undefined, research: ResearchData): boolean {
  return !!note?.sourceId && !note.text.trim() && !note.narrative && research.sources.some((s) => s.id === note.sourceId);
}

/** How the switch to APA would move one cluster, or null when it stays. */
function planToApa(units: Unit[], [first]: [number, number]): { at: number; move: Omit<ApaMove, "marks"> } | null {
  let start = first;
  while (isChar(units[start - 1])) start--; // the text run before the marks, across formatting
  const last = units[first - 1];
  if (!isChar(last)) return null; // start of a block, or after a picture or a line break
  let at = first - 1;
  let quote: ApaMove["quote"];
  if ((QUOTES as readonly string[]).includes(last.ch)) {
    const mark = units[first - 2];
    if (!isChar(mark) || (mark.ch !== "." && mark.ch !== ",")) return null;
    quote = last.ch as ApaMove["quote"];
    at = first - 2;
  } else if (!(PUNCTUATION as readonly string[]).includes(last.ch)) return null; // ? ! … and plain words stay
  const punctuation = (units[at] as { ch: string }).ch as ApaMove["punctuation"];
  const head = units.slice(start, at).map((u) => (u as { ch: string }).ch).join("");
  if (!head) return null;
  if (punctuation === "." && (ELLIPSIS.test(head) || ABBREVIATION.test(head) || INITIAL.test(head))) return null;
  const before = quote ?? head[head.length - 1];
  const space = !/\s/u.test(before);
  return { at, move: { punctuation, ...(quote ? { quote } : {}), ...(space ? { space: true as const } : {}) } };
}

/** One block's inline content moved to APA; `flag` collects the record for each moved mark. */
function blockToApa(children: JSONContent[], ok: (id: string) => boolean, flag: Map<string, ApaMove>, counted: { moved: number }): JSONContent[] | null {
  let units = toUnits(children);
  let changed = false;
  for (const range of clusters(units).reverse()) {
    const ids = idsIn(units, range);
    if (!ids.every(ok)) continue;
    const plan = planToApa(units, range);
    if (!plan) continue;
    const [first, last] = range;
    const punct = units[plan.at];
    const next = [...units.slice(0, plan.at), ...units.slice(plan.at + 1, first)];
    if (plan.move.space) next.push({ ch: " ", marks: (next[next.length - 1] as { marks: Marks }).marks });
    next.push(...units.slice(first, last + 1), punct, ...units.slice(last + 1));
    units = next;
    changed = true;
    counted.moved++;
    for (const id of ids) flag.set(id, { ...plan.move, marks: ids.length });
  }
  return changed ? fromUnits(units) : null;
}

function sameMove(a: ApaMove | undefined, b: ApaMove | undefined): boolean {
  return !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
}
function validMove(m: ApaMove | undefined): m is ApaMove {
  return !!m && typeof m === "object" && (PUNCTUATION as readonly string[]).includes(m.punctuation) &&
    (m.quote === undefined || (QUOTES as readonly string[]).includes(m.quote)) &&
    (m.space === undefined || m.space === true) && Number.isInteger(m.marks) && m.marks > 0;
}

/** One block's inline content moved back to Chicago: only clusters whose every mark carries the same record and that still sit as the switch left them. */
function blockToChicago(children: JSONContent[], moveOf: (id: string) => ApaMove | undefined, counted: { moved: number }): JSONContent[] | null {
  let units = toUnits(children);
  let changed = false;
  for (const range of clusters(units).reverse()) {
    const [first, last] = range;
    const ids = idsIn(units, range);
    const move = moveOf(ids[0]);
    if (!validMove(move) || move.marks !== ids.length || !ids.every((id) => sameMove(moveOf(id), move))) continue;
    const punct = units[last + 1];
    if (!isChar(punct) || punct.ch !== move.punctuation) continue;
    // The space the switch added goes if it is still there; a hopped quote mark that is gone is a doubtful case (stays).
    const dropSpace = !!move.space && isSpace(units[first - 1]);
    let at = dropSpace ? first - 1 : first; // where the punctuation goes back
    if (move.quote) {
      if (!isChar(units[at - 1]) || (units[at - 1] as { ch: string }).ch !== move.quote) continue;
      at -= 1;
    }
    // Before the marks: the punctuation, then the quote mark it hopped (if any).
    units = [...units.slice(0, at), punct, ...units.slice(at, dropSpace ? first - 1 : first), ...units.slice(first, last + 1), ...units.slice(last + 2)];
    changed = true;
    counted.moved++;
  }
  return changed ? fromUnits(units) : null;
}

/** Walks a document; `visit` rewrites the inline content of a block that holds a citation mark. */
function walk(node: JSONContent, inQuote: boolean, visit: (children: JSONContent[], inQuote: boolean, code: boolean) => JSONContent[] | null): JSONContent {
  const content = node.content;
  if (!content?.length) return node;
  if (content.some((c) => c.type === "footnoteReference")) {
    const next = visit(content, inQuote, node.type === "codeBlock");
    return next ? { ...node, content: next } : node;
  }
  let changed = false;
  const quote = inQuote || node.type === "blockquote";
  const next = content.map((child) => {
    const out = walk(child, quote, visit);
    if (out !== child) changed = true;
    return out;
  });
  return changed ? { ...node, content: next } : node;
}

let schema: Schema | undefined;
/** Where each letter of a page stands. The switch moves only punctuation, quote marks and spaces, so every other letter keeps its number. */
function letterPlaces(doc: ProseMirrorNode): number[] {
  const at: number[] = [];
  doc.descendants((node, pos) => { for (let i = 0; i < (node.text?.length ?? 0); i++) if (!/[\s.,;:"”]/u.test(node.text![i])) at.push(pos + i); });
  return at;
}

/** A changed entry keeps its comments: each attached one stands from the same letter to the same letter as before, never searched for. */
function reanchor({ annotations, entries }: Project, changed: Map<string, Entry>): Annotation[] | undefined {
  if (!annotations?.length || !changed.size) return annotations;
  const pages = new Map<string, { doc: ProseMirrorNode; next: ProseMirrorNode; was: number[]; now: number[] }>();
  let touched = false;
  const next = annotations.map((a) => {
    const entry = changed.get(a.entryId);
    if (!entry || a.anchor?.status !== "attached") return a;
    try {
      schema ??= getSchema(documentExtensions());
      if (!pages.has(a.entryId)) {
        const [doc, next] = [entries.find((e) => e.id === a.entryId)!, entry].map((e) => schema!.nodeFromJSON(e.content));
        pages.set(a.entryId, { doc, next, was: letterPlaces(doc), now: letterPlaces(next) });
      }
      const page = pages.get(a.entryId)!;
      const at = resolveCommentAnchor(a, page.doc);
      const [first, end] = at ? [page.was.findIndex((x) => x >= at.from), page.was.filter((x) => x < at.to).length] : [0, 0];
      if (first < 0 || end <= first || page.was.length !== page.now.length) return a; // the project mutation boundary detaches it
      let [from, to] = [page.now[first], page.now[end - 1] + 1];
      // Then the full stops, quote marks and spaces at its edges, as far as they still stand there.
      const same = (was: number, now: number) => page.doc.textBetween(was, was + 1, "\n", "\0") === page.next.textBetween(now, now + 1, "\n", "\0");
      for (let was = page.was[first]; was > at!.from && same(was - 1, from - 1); was--) from--;
      for (let was = page.was[end - 1] + 1; was < at!.to && same(was, to); was++) to++;
      const anchor = createCommentAnchor(page.next, from, to, entry.contentRevision ?? 0);
      if (!anchor) return a;
      touched = true;
      return { ...a, quote: page.next.textBetween(from, to, "\n"), anchor };
    } catch {
      return a;
    }
  });
  return touched ? next : annotations;
}

const withAnnotations = (project: Project, changed: Map<string, Entry>) =>
  project.annotations ? { annotations: reanchor(project, changed) } : {};

function withEntries(project: Project, rewrite: (content: JSONContent) => JSONContent): { entries: Entry[]; changed: Map<string, Entry> } {
  const changed = new Map<string, Entry>();
  const entries = project.entries.map((e) => {
    const content = rewrite(e.content);
    if (content === e.content) return e;
    const next: Entry = { ...e, content, text: textOf(content), contentRevision: (e.contentRevision ?? 0) + 1 };
    changed.set(e.id, next);
    return next;
  });
  return { entries, changed };
}

function stripMoves(footnotes: Footnote[]): Footnote[] {
  return footnotes.some((n) => n.apaMove !== undefined)
    ? footnotes.map((n) => {
        if (n.apaMove === undefined) return n;
        const { apaMove: _cleared, ...rest } = n;
        return rest;
      })
    : footnotes;
}

/**
 * The project's text and notes as they should be in `to`'s style. It does not set the style itself (the setting does).
 * `moved` counts the citations (clusters) whose punctuation moved; 0 means the text is untouched.
 */
export function switchMove(project: Project, to: "chicago" | "apa"): { project: Project; moved: number } {
  const research = project.research;
  if (!research) return { project, moved: 0 };
  const notes = new Map(research.footnotes.map((n) => [n.id, n]));
  if (to === "apa") {
    const uses = new Map<string, number>();
    const count = (node: JSONContent) => {
      if (node.type === "footnoteReference") uses.set(String(node.attrs?.id ?? ""), (uses.get(String(node.attrs?.id ?? "")) ?? 0) + 1);
      node.content?.forEach(count);
    };
    project.entries.forEach((e) => count(e.content));
    const ok = (id: string) => uses.get(id) === 1 && movable(notes.get(id), research);
    const flag = new Map<string, ApaMove>();
    const counted = { moved: 0 };
    const { entries, changed } = withEntries(project, (content) =>
      walk(content, false, (children, inQuote, code) => (inQuote || code ? null : blockToApa(children, ok, flag, counted))));
    // A record left over from an earlier switch means nothing under Chicago: only this switch's records are kept.
    const stripped = stripMoves(research.footnotes);
    const footnotes = flag.size ? stripped.map((n) => (flag.has(n.id) ? { ...n, apaMove: flag.get(n.id)! } : n)) : stripped;
    if (!changed.size && footnotes === research.footnotes) return { project, moved: 0 };
    return { project: { ...project, entries, ...withAnnotations(project, changed), research: { ...research, footnotes } }, moved: counted.moved };
  }
  const counted = { moved: 0 };
  const { entries, changed } = withEntries(project, (content) =>
    walk(content, false, (children) => blockToChicago(children, (id) => notes.get(id)?.apaMove, counted)));
  const footnotes = stripMoves(research.footnotes);
  if (!changed.size && footnotes === research.footnotes) return { project, moved: 0 };
  return { project: { ...project, entries, ...withAnnotations(project, changed), research: { ...research, footnotes } }, moved: counted.moved };
}
