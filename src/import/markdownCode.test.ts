// Which lines of a Markdown file are code: the notes' first pass must say what the reader says. Small made-up files, the reader as judge.
import MarkdownIt from "markdown-it";
import type { JSONContent } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { projectMarkdown } from "../export/textExport";
import { newProject } from "../model";
import { parseManuscript } from "./manuscript";
import { prepareMarkdownNotes } from "./markdownNotes";
import { random } from "../test/random";

const RUNS = 1500;
const SEED = 20261224;
const reader = new MarkdownIt({ html: false }).disable("table");
const NOTE = /^ {0,3}\[\^(\w+)\]: /;

/** A small file. Every line but blanks and closing fences has a word of its own. */
function madeUpFile(next: () => number): string {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)];
  const chance = (part: number) => next() < part;
  let words = 0;
  let notes = 0;
  const label = () => pick(["a", "b", "c", "d"]);
  const word = () => `w${++words}x${chance(0.4) ? `[^${label()}]` : ""}`;
  const note = () => {
    const text = `n${++words}x${chance(0.5) ? " more words" : ""}`;
    return [`${pick(["", "", "", " ", "   "])}[^${"abcd"[notes++ % 4]}]: ${text}`, ...(chance(0.15) ? [`    ${word()}`] : []), ...(chance(0.7) ? [""] : [])];
  };
  const fence = () => {
    const sign = pick(["`", "~"]).repeat(pick([3, 3, 4, 5]));
    const inside = Array.from({ length: Math.floor(next() * 3) }, () => pick([word, word, () => "", () => note()[0], () => sign.slice(1), () => `${pick(["```", "~~~"])}${word()}`])());
    return [`${pick(["", "", " ", "   "])}${sign}${chance(0.4) ? pick(["js", " js x", "a`b"]) : ""}`, ...inside, ...(chance(0.8) ? [`${pick(["", "", "  "])}${sign}${chance(0.2) ? sign[0] : ""}`] : [])];
  };
  const block = (depth: number): string[] => {
    const kind = next();
    if (kind < 0.2) return [word(), ...(chance(0.3) ? [word()] : [])];
    if (kind < 0.4) return fence();
    if (kind < 0.5) return [`    ${word()}`, ...(chance(0.3) ? ["", `    ${word()}`] : [])];
    if (kind < 0.65) return note();
    if (kind < 0.7) return [`# ${word()}`];
    if (depth > 3) return [word()];
    if (kind < 0.8) return blocks(depth + 1).map((line) => `>${line || chance(0.5) ? " " : ""}${line}`);
    return Array.from({ length: pick([1, 2]) }, (_, i) => {
      const sign = pick(["-", "*", "+", `${i + 1}.`, `${i + 7})`]) + pick([" ", " ", "   "]);
      const lines = blocks(depth + 1);
      if (chance(0.15)) lines.unshift("");
      return lines.map((line, at) => (at ? (line || chance(0.2) ? " ".repeat(sign.length) : "") : sign) + line);
    }).flat();
  };
  const blocks = (depth: number): string[] =>
    Array.from({ length: depth ? pick([1, 1, 2, 3]) : pick([2, 3, 4]) }, () => [...block(depth), ...(chance(0.6) ? [""] : [])]).flat();
  return [...blocks(0), ...(chance(0.7) ? ["", ...note(), ...note()] : [])].join("\n");
}

function codeLines(lines: string[]): Set<number> {
  const code = new Set<number>();
  for (const token of reader.parse(lines.join("\n"), {})) {
    if (token.type === "fence" || token.type === "code_block") for (let i = token.map![0]; i < token.map![1]; i++) code.add(i);
  }
  return code;
}
const wordOf = (line: string) => /[wn]\d+x/.exec(line)?.[0];

/** Where the first pass and the reader differ, in words. */
function differences(source: string): string[] {
  const lines = source.split("\n");
  const out = prepareMarkdownNotes(source, reader).markdown.split("\n");
  const kept = new Map(out.flatMap((line, i) => (wordOf(line) ? [[wordOf(line)!, i] as const] : [])));
  const defined = new Set(lines.filter((line) => NOTE.test(line) && !kept.has(wordOf(line)!)).map((line) => NOTE.exec(line)![1]));
  const code = codeLines(out);
  const plain = (line: string) => line.replace(/[⸀-⹿]{2}:/, ":");
  const wrong: string[] = [];
  out.forEach((line, i) => {
    if (code.has(i)) {
      if (/[⸀-⹿]\d+[⸀-⹿]/.test(line)) wrong.push(`a mark in code is taken: ${line}`);
    } else if (NOTE.test(plain(line))) wrong.push(`a note is left behind: ${line}`);
    // Backticks among the words may make code inside a line: such files are not asked about marks.
    else if (!out.some((other, at) => !code.has(at) && other.includes("`")) && [...line.matchAll(/\[\^(\w+)\]/g)].some((m) => defined.has(m[1]))) wrong.push(`a mark is left behind: ${line}`);
  });
  const asWritten = codeLines(lines);
  lines.forEach((line, i) => {
    if (!NOTE.test(line) || kept.has(wordOf(line)!) || !asWritten.has(i)) return;
    // Code in the file as written. Without the notes above it, which are taken out, that line must not be code too.
    let from = i;
    while (from > 0 && !(wordOf(lines[from - 1]) && kept.has(wordOf(lines[from - 1])!))) from--;
    const between = lines.slice(from, i);
    const taken = between.findIndex((above) => wordOf(above));
    if (taken >= 0 && between.splice(taken).some((above) => above.trim() && !wordOf(above))) return;
    const upTo = [...(from ? out.slice(0, kept.get(wordOf(lines[from - 1])!)! + 1) : []), ...between, line];
    if (codeLines(upTo).has(upTo.length - 1)) wrong.push(`a line of code is taken for a note: ${line}`);
  });
  return wrong;
}

const wordsOf = (node: JSONContent): string => (node.text ?? "") + ` ${node.attrs?.language ?? ""} ` + (node.content ?? []).map(wordsOf).join("");

describe("notes and code in a Markdown file", () => {
  const read = (source: string) => {
    const project = parseManuscript(source, "a.md");
    return { text: project.entries[0].text, notes: (project.research?.footnotes ?? []).map((note) => note.text) };
  };

  it("finds the notes below a list item that opens with a code block", () => {
    expect(read("1. ```\n   ls\n   ```\n2. Then *look*[^a].\n\n[^a]: Ibid.").notes).toEqual(["Ibid."]);
    expect(read("- ```js\n  a[^a]\n  ```\n\n> ~~~\n> b\n\nWords[^a].\n\n[^a]: Smith, Title, 4.").notes).toEqual(["Smith, Title, 4."]);
  });

  it("brings back our own export of a list item with an empty first line and a code block", () => {
    const project = newProject("Out and in");
    const item = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
    const words = (text: string, id?: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }, ...(id ? [{ type: "footnoteReference", attrs: { id } }] : [])] });
    project.entries[0].content = { type: "doc", content: [
      { type: "bulletList", content: [item({ type: "paragraph" }, { type: "codeBlock", attrs: { language: null }, content: [{ type: "text", text: "ls" }] }), item(words("Then", "one"))] },
    ] };
    project.research = { sources: [], notes: [], footnotes: [{ id: "one", text: "Ibid." }] };
    expect(read(projectMarkdown(project)).notes).toEqual(["Ibid."]);
  });

  it("finds a mark in a list that goes on after a note's text", () => {
    const places = Array.from({ length: 40 }, (_, i) => `- One[^a${i}]\n\n[^a${i}]: First.\n\n  Two\n\n    Three[^b${i}]\n\n[^b${i}]: Second.\n\n`);
    expect(read(places[0]).notes).toEqual(["First.", "Second."]);
    expect(read(places.join("")).notes).toHaveLength(80);
  });

  it("takes the same lines for code as the reader, and loses no word", () => {
    const next = random(SEED);
    const wrong: string[] = [];
    for (let run = 0; run < RUNS; run++) {
      const source = madeUpFile(next);
      wrong.push(...differences(source).map((what) => `${what}\n${source}\n`));
      const project = parseManuscript(source, "a.md");
      const all = wordsOf(project.entries[0].content) + (project.research?.footnotes ?? []).map((note) => note.text).join(" ");
      for (const [word] of source.matchAll(/[wn]\d+x/g)) if (!all.includes(word)) wrong.push(`${word} is lost\n${source}\n`);
    }
    expect(wrong.length, wrong.sort((a, b) => a.length - b.length).slice(0, 3).join("\n---\n")).toBe(0);
  });
});
