import type { JSONContent } from "@tiptap/react";
import type { MarkdownIt, Token } from "markdown-it";
import type { Footnote } from "../research/types";

/**
 * Markdown footnote import.
 *
 * Two steps are exposed so the importer controls its own Markdown conversion:
 * prepareMarkdownNotes() removes definitions and swaps each reference for a
 * placeholder, then finish(document) turns placeholders into footnoteReference nodes.
 */
export type MarkdownNotesResult = { document: JSONContent; footnotes: Footnote[]; warnings: string[] };
export type PreparedMarkdownNotes = { markdown: string; finish: (document: JSONContent) => MarkdownNotesResult };

const DEFINITION = /^ {0,3}\[\^([A-Za-z0-9_-]+)\]:[ \t]*(.*)$/;
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const LIST_ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const NOTES_HEADING = /^ {0,3}#{1,6}[ \t]+Notes[ \t]*#*[ \t]*$/i;
const INDENT = /^(?: {4}|\t)/;
const REFERENCE = /\[\^([A-Za-z0-9_-]+)\]/g;
/** A line that starts with a note's name, in a quote or a list too: Markdown would take it for the address of a link. */
const NAMED = /^[\s>*+\-\d.)]*\[\^[^\]]*\](?=:)/;

type BodyLine = { text: string; code: boolean; removed: boolean };
type Definition = { label: string; line: number; text: string; referenced: boolean };

export const unescapeMarkdown = (value: string) => value.replace(/\\([!-/:-@[-`{-~])/g, "$1");

function oddBackslashesBefore(text: string, at: number) {
  let count = 0;
  while (at - count - 1 >= 0 && text[at - count - 1] === "\\") count++;
  return count % 2 === 1;
}

/** Character ranges of inline code spans inside one paragraph. */
function inlineCodeSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  const runs = [...text.matchAll(/`+/g)].map((m) => ({ at: m.index!, len: m[0].length }));
  for (let i = 0; i < runs.length; i++) {
    // Of a run after a backslash the first sign is a word; the others may still open a span.
    const escaped = oddBackslashesBefore(text, runs[i].at) ? 1 : 0;
    const open = { at: runs[i].at + escaped, len: runs[i].len - escaped };
    const closeAt = open.len ? runs.findIndex((run, j) => j > i && run.len === open.len) : -1;
    if (closeAt < 0) continue;
    spans.push([open.at, runs[closeAt].at + runs[closeAt].len]);
    i = closeAt;
  }
  return spans;
}

/**
 * The sign that stands for a note while Markdown is read: rare punctuation the text does not hold. It must count as
 * punctuation, as the brackets it stands for do: beside a letter, "*I will not go.*" would not close.
 */
function pickSentinel(text: string) {
  for (let code = 0x2e00; code <= 0xffff; code++) {
    const char = String.fromCharCode(code);
    if (/\p{P}/u.test(char) && !text.includes(char)) return char;
  }
  throw new Error("This Markdown uses every punctuation mark there is; footnotes cannot be imported.");
}

/** Pass 1: split into code lines, definitions (removed) and ordinary lines. */
function splitNotes(lines: string[], isCode: boolean[]) {
  const warnings: string[] = [];
  const body: BodyLine[] = [];
  const definitions = new Map<string, Definition>();
  const duplicates: Definition[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isCode[i]) {
      body.push({ text: line, code: true, removed: false });
      continue;
    }
    const def = DEFINITION.exec(line);
    if (def) {
      const raw: string[] = [];
      let paragraph: string[] = def[2].trim() ? [def[2].trim()] : [];
      let afterBlank = false;
      let j = i + 1;
      for (; j < lines.length; j++) {
        const next = lines[j];
        if (!next.trim()) {
          let k = j + 1;
          while (k < lines.length && !lines[k].trim()) k++;
          if (k < lines.length && INDENT.test(lines[k])) { afterBlank = true; j = k - 1; continue; }
          break;
        }
        if (INDENT.test(next)) {
          const content = next.replace(INDENT, "").trim();
          if (afterBlank) { if (paragraph.length) raw.push(paragraph.join(" ")); paragraph = []; afterBlank = false; }
          paragraph.push(content);
        } else if (!afterBlank && !DEFINITION.test(next) && !FENCE_OPEN.test(next) && !HEADING.test(next) && !LIST_ITEM.test(next) && !/^ {0,3}>/.test(next)) {
          paragraph.push(next.trim());
        } else break;
      }
      if (paragraph.length) raw.push(paragraph.join(" "));
      const entry: Definition = { label: def[1], line: i, text: raw.map(unescapeMarkdown).join("\n\n"), referenced: false };
      if (definitions.has(entry.label)) {
        duplicates.push(entry);
        warnings.push(`Note [^${entry.label}] is defined more than once; the first definition was used and the later one was kept as text.`);
      } else definitions.set(entry.label, entry);
      for (let r = i; r < j; r++) body.push({ text: "", code: false, removed: true });
      i = j - 1;
      continue;
    }
    body.push({ text: line, code: false, removed: false });
  }
  return { warnings, body, definitions, duplicates };
}

/** `reader` is the one that will read the result: it says which lines are code. */
export function prepareMarkdownNotes(source: string, reader: MarkdownIt): PreparedMarkdownNotes {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const sentinel = pickSentinel(source);
  // Two signs that finish() takes out again keep a line that starts with a note's name words.
  const asWords = (line: string) => line.replace(NAMED, `$&${sentinel}${sentinel}`);
  const codeAmong = (kept: number[]) => {
    const code: boolean[] = Array(lines.length).fill(false);
    const tokens: Token[] = [];
    reader.block.parse(kept.map((i) => asWords(lines[i])).join("\n"), reader, {}, tokens);
    for (const { type, map } of tokens) if (map && (type === "fence" || type === "code_block")) for (let i = map[0]; i < map[1]; i++) code[kept[i]] = true;
    return code;
  };

  // The notes' own lines are taken out, and the lines around them may read differently then: from the first that does,
  // the file is split again. A file that never settles only leaves notes as text.
  let isCode = codeAmong(lines.map((_, i) => i));
  let split = splitNotes(lines, isCode);
  for (let turn = 0; turn < 20; turn++) {
    const { body } = split;
    const after = codeAmong(lines.flatMap((_, i) => (body[i].removed ? [] : [i])));
    const differs = body.findIndex((line, i) => !line.removed && after[i] !== isCode[i]);
    if (differs < 0) break;
    // A line that was taken out is asked about in its place, with only the notes above that point gone.
    const inPlace = codeAmong(lines.flatMap((_, i) => (i < differs && body[i].removed ? [] : [i])));
    isCode = after.map((code, i) => (body[i].removed ? inPlace[i] : code));
    split = splitNotes(lines, isCode);
  }
  const { warnings, body, definitions, duplicates } = split;

  // Pass 2: replace references in ordinary paragraphs, skipping inline code and escapes.
  const placeholder = new RegExp(`${sentinel}(\\d+)${sentinel}`, "g");
  const footnotes: Footnote[] = [];
  const noteLabels: string[] = [];
  const undefinedLabels = new Set<string>();
  let start = 0;
  const flush = (end: number) => {
    if (end > start) {
      const text = body.slice(start, end).map((l) => l.text).join("\n");
      const spans = inlineCodeSpans(text);
      const replaced = text.replace(REFERENCE, (match, label: string, at: number) => {
        if (oddBackslashesBefore(text, at) || spans.some(([from, to]) => at >= from && at < to)) return match;
        const definition = definitions.get(label);
        if (!definition) { undefinedLabels.add(label); return match; }
        definition.referenced = true;
        let index = noteLabels.indexOf(label);
        if (index < 0) { index = noteLabels.length; noteLabels.push(label); footnotes.push({ id: crypto.randomUUID(), text: definition.text }); }
        return `${sentinel}${index}${sentinel}`;
      });
      replaced.split("\n").forEach((text, i) => { body[start + i].text = text; });
    }
    start = end + 1;
  };
  body.forEach((line, i) => { if (line.code || line.removed || !line.text.trim()) flush(i); });
  flush(body.length);
  for (const label of undefinedLabels) warnings.push(`Note reference [^${label}] has no definition and was kept as text.`);

  // An exported "Notes" heading that held only definitions would be left empty.
  body.forEach((line, i) => {
    if (line.code || line.removed || !NOTES_HEADING.test(line.text)) return;
    let removedAny = false;
    for (let j = i + 1; j < body.length; j++) {
      const next = body[j];
      if (!next.code && !next.removed && HEADING.test(next.text)) break;
      if (next.removed) removedAny = true;
      else if (next.code || next.text.trim()) return;
    }
    if (removedAny) { line.removed = true; line.text = ""; }
  });

  for (const line of body) if (!line.removed) line.text = asWords(line.text);

  // Unused and repeated definitions are never dropped: finish() adds them as text, which Markdown does not read again.
  const leftovers = [...definitions.values()].filter((d) => !d.referenced);
  for (const d of leftovers) warnings.push(`Note [^${d.label}] is defined but never referenced; it was kept as text.`);
  const literals = [...leftovers, ...duplicates];
  const output = body.filter((l) => !l.removed).map((l) => l.text);

  const finish = (document: JSONContent): MarkdownNotesResult => {
    const used = new Set<number>();
    const restore = (given: JSONContent, inCode: boolean): JSONContent[] => {
      const node = given.text ? { ...given, text: given.text.replaceAll(`]${sentinel}${sentinel}:`, "]:") } : given;
      if (node.type === "text" && node.text) {
        const literal = inCode || Boolean(node.marks?.some((m) => m.type === "code"));
        const pieces: JSONContent[] = [];
        let last = 0;
        const push = (text: string) => { if (text) pieces.push({ ...node, text }); };
        for (const m of node.text.matchAll(placeholder)) {
          const index = Number(m[1]);
          push(node.text.slice(last, m.index));
          if (literal) push(`[^${noteLabels[index]}]`);
          else { used.add(index); pieces.push({ type: "footnoteReference", attrs: { id: footnotes[index].id } }); }
          last = m.index! + m[0].length;
        }
        push(node.text.slice(last));
        return pieces;
      }
      if (!node.content) return [node];
      const code = inCode || node.type === "codeBlock";
      return [{ ...node, content: node.content.flatMap((child) => restore(child, code)) }];
    };
    const result = restore(document, false)[0];
    // A note whose number stands in code, or in no words at all, keeps its own words as text too.
    const unplaced = noteLabels.filter((_, i) => !used.has(i)).map((label) => definitions.get(label)!);
    const asText = [...literals, ...unplaced].sort((a, b) => a.line - b.line);
    if (asText.length) {
      const lines = asText.flatMap((d) => `[^${d.label}]: ${d.text}`.trimEnd().split("\n\n"));
      const read = output.some((line) => line.trim()) ? (result.content ?? []) : [];
      result.content = [...read, ...lines.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] }))];
    }
    const kept = footnotes.filter((_, i) => used.has(i));
    const unplacedWarnings = unplaced.map((d) => `Note [^${d.label}] could not be placed in the imported text; it was kept as text.`);
    return { document: result, footnotes: kept, warnings: [...warnings, ...unplacedWarnings] };
  };
  return { markdown: output.join("\n"), finish };
}

export function parseMarkdownNotes(markdown: string, reader: MarkdownIt, toDocument: (markdown: string) => JSONContent): MarkdownNotesResult {
  const prepared = prepareMarkdownNotes(markdown, reader);
  return prepared.finish(toDocument(prepared.markdown));
}
