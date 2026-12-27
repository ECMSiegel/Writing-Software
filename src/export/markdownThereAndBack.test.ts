import type { JSONContent } from "@tiptap/react";
import MarkdownIt from "markdown-it";
import { describe, expect, it } from "vitest";
import { parseManuscript, readMarkdownTokens } from "../import/manuscript";
import { createPendingAsset } from "../assets/assets";
import { readScriptTags } from "../import/scriptTags";
import { newProject, type Project } from "../model";
import type { ExportProject } from "./document";
import { exportMarkdownBundle, importMarkdownBundle } from "./markdownBundle";
import { cell, image, note, para, table, tinyPng } from "./media-fixtures";
import { projectMarkdown } from "./textExport";
import { random } from "../test/random";

// A manuscript sent out as Markdown and brought back: the same words, every footnote, and the marks on the same words.
type Mark = { type: string; attrs?: Record<string, unknown> };
const text = (value: string, ...marks: (string | Mark)[]): JSONContent => ({
  type: "text", text: value, ...(marks.length ? { marks: marks.map((m) => (typeof m === "string" ? { type: m } : m)) } : {}),
});
const br: JSONContent = { type: "hardBreak" };
const link = { type: "link", attrs: { href: "https://example.com/a" } };
const quote = (...content: JSONContent[]): JSONContent => ({ type: "blockquote", content });
const bullets = (...items: JSONContent[][]): JSONContent => ({ type: "bulletList", content: items.map((content) => ({ type: "listItem", content })) });
const numbers = (start: number, ...items: JSONContent[][]): JSONContent => ({ type: "orderedList", attrs: { start }, content: items.map((content) => ({ type: "listItem", content })) });

const CARRIED = ["bold", "italic", "strike", "code", "superscript", "subscript"];
const TEXTS = ["paragraph", "heading", "codeBlock"];
/** Each block of words in its place, and its words in stretches of the same marks. Room between words is not compared. */
function shape(doc: JSONContent, footnotes: { id: string; text: string }[]): string[] {
  const out: string[] = [];
  const inline = (nodes: JSONContent[]) => {
    const parts: { marks: string; words: string }[] = [];
    for (const n of nodes) {
      const marks = (n.marks ?? []).flatMap((m) => (m.type === "link" ? [`link ${m.attrs?.href}`] : CARRIED.includes(m.type) ? [m.type] : [])).sort().join("+");
      const words = n.type === "footnoteReference" ? `{note: ${footnotes.find((f) => f.id === n.attrs?.id)?.text}}` : (n.text ?? "").replace(/\s/gu, "");
      if (!words) continue;
      if (parts.at(-1)?.marks === marks && n.type === "text") parts.at(-1)!.words += words;
      else parts.push({ marks: n.type === "text" ? marks : "", words });
    }
    return parts.map((p) => (p.marks ? `<${p.marks}|${p.words}>` : p.words)).join("");
  };
  const walk = (node: JSONContent, path: string) => (node.content ?? []).forEach((n, i) => {
    if (TEXTS.includes(n.type!)) out.push(`${path}${n.type}: ${inline(n.content ?? [])}`);
    else walk(n, `${path}${n.type}${n.type === "orderedList" ? n.attrs?.start : ""}${n.type === "listItem" ? i : ""}/`);
  });
  walk(doc, "");
  return out;
}

function written(content: JSONContent[], notes = ["A note."]): ExportProject {
  const p = newProject("There and back");
  p.entries[0].content = { type: "doc", content };
  p.research = { sources: [], notes: [], footnotes: notes.map((value, i) => ({ id: `n${i}`, text: value })) };
  return p;
}
const shapeOf = (p: Project | ExportProject) => shape(p.entries[0].content, p.research?.footnotes ?? []);
const single = async (p: ExportProject) => parseManuscript(projectMarkdown(p), "a.md");
const bundle = async (p: ExportProject) => (await importMarkdownBundle(await exportMarkdownBundle(p, new Map()), "a.zip")).project;
/** What a reader makes of the file that knows no footnotes: their numbers are words. */
function plainly(p: ExportProject): string[] {
  const md = readScriptTags(new MarkdownIt({ html: false, linkify: false, typographer: false }));
  const body = projectMarkdown(p).split("\n\n## Notes\n\n")[0];
  return shape(readMarkdownTokens(md.parse(body, {}), () => undefined, () => ""), []);
}
/** The same with each note as its number, for `plainly`. */
function numbered(p: ExportProject): string[] {
  const seen: string[] = [];
  const swap = (n: JSONContent): JSONContent => {
    if (n.type !== "footnoteReference") return n.content ? { ...n, content: n.content.map(swap) } : n;
    if (!seen.includes(n.attrs!.id)) seen.push(n.attrs!.id);
    return text(`[^${seen.indexOf(n.attrs!.id) + 1}]`);
  };
  return shape(swap(p.entries[0].content), []);
}
/** A heading is one level lower in the file; its level is not in the shape. */
async function same(p: ExportProject, readers = [single, bundle]) {
  const file = projectMarkdown(p);
  for (const read of readers) expect(shapeOf(await read(p)), file).toEqual(shapeOf(p));
  expect(plainly(p), file).toEqual(numbered(p));
}

describe("marks go out and come back on the same words", () => {
  it.each<[string, JSONContent[]]>([
    ["an italic title in bold words, and a comma", [text("A ", "bold"), text("Hamlet", "bold", "italic"), text(", too", "bold")]],
    ["a highlighted word before a full stop in bold words", [text("This is ", "bold"), text("important", "bold", { type: "highlight", attrs: { color: "#ff0" } }), text(".", "bold")]],
    ["half a word underlined in bold", [text("un", "bold"), text("do", "bold", "underline")]],
    ["struck words with a coloured one", [text("gone ", "strike"), text("away", "strike", { type: "textStyle", attrs: { color: "red" } }), text(", now", "strike")]],
    ["bold and italic that overlap", [text("one ", "bold"), text("two", "bold", "italic"), text(" three", "italic")]],
    ["bold and italic that overlap in a word", [text("on", "bold"), text("e", "bold", "italic"), text("s", "italic"), text("x")]],
    ["italic words, then bold ones", [text("a", "italic"), text("b", "bold"), text("c", "italic")]],
    ["italic words that end in a sign inside a word", [text("Who’s Afraid?", "italic"), text("s")]],
    ["bold in quotation marks inside a word", [text("她说"), text("“你好。”", "bold"), text("然后")]],
    ["a word in italics between bold signs", [text("“", "bold", "italic"), text("a.", "italic"), text("“b”", "bold", "italic"), text(" c", "bold")]],
    ["a link that is bold in part", [text("see ", "bold"), text("the", "bold", link), text(" page.", link), text("x")]],
    ["a link after an exclamation mark", [text("Look!"), text("here", link)]],
    ["raised words in bold ones", [text("E", "bold"), text("2", "bold", "superscript"), text(".", "bold")]],
    ["an emoji at the edge", [text("a"), text("🙂", "italic"), text("b")]],
    ["blanks at the edges, and a mark on a blank alone", [text(" a ", "bold"), text(" ", "italic"), text("b"), text(" ", "code"), text("c")]],
    ["a tilde beside struck words", [text("a~"), text("b", "strike"), text("~c")]],
  ])("%s", async (_, run) => same(written([para(...run)])));

  it.each<[string, JSONContent[]]>([
    ["a full stop in italics", [text("He said "), text("I will not go.", "italic"), note("n0"), text(" Then he left.")]],
    ["bold in quotation marks", [text("“Never.”", "bold"), note("n0")]],
    ["struck words", [text("gone!", "strike"), note("n0"), text(" x")]],
    ["italics after the note", [text("word"), note("n0"), text("“so,” he said", "italic")]],
  ])("beside a footnote: %s", async (_, run) => same(written([para(...run)])));

  // The file itself: ordinary marks as ever, and a letter as its number only where the mark would not be read without.
  it.each<[string, JSONContent[]]>([
    ["**bold**, *italic* and *half*way", [text("bold", "bold"), text(", "), text("italic", "italic"), text(" and "), text("half", "italic"), text("way")]],
    ["**A _Hamlet_, too**", [text("A ", "bold"), text("Hamlet", "bold", "italic"), text(", too", "bold")]],
    ["**This is important.**", [text("This is ", "bold"), text("important", "bold", "underline"), text(".", "bold")]],
    ["*Who’s Afraid?*&#115; end", [text("Who’s Afraid?", "italic"), text("s end")]],
    // GitHub's reader looks through "~~" to the H.
    ["***so*~~Ham~~**", [text("so", "bold", "italic"), text("Ham", "bold", "strike")]],
    ["***so!*~~&#72;am~~**", [text("so!", "bold", "italic"), text("Ham", "bold", "strike")]],
    ["about \\~*five*", [text("about ~"), text("five", "italic")]],
    ["`man` `ls`", [text("man", "code"), text(" ls", "code")]],
    ["word[^1]\\(so)", [text("word"), note("n0"), text("(so)")]],
    // In bold words too "*" does where a letter follows, and a "!" is itself with a backslash.
    ["**two *Hamlet*s, one**", [text("two ", "bold"), text("Hamlet", "bold", "italic"), text("s, one", "bold")]],
    ["***Hamlet***s end", [text("Hamlet", "bold", "italic"), text("s end")]],
    ["*two **Hamlet***s", [text("two ", "italic"), text("Hamlet", "bold", "italic"), text("s")]],
    ["**the*m***", [text("the", "bold"), text("m", "bold", "italic")]],
    ["Look\\![here](https://example.com/a)", [text("Look!"), text("here", link)]],
  ])("written as %s", async (file, run) => {
    expect(projectMarkdown(written([para(...run)])).split("\n")[0]).toBe(file);
    await same(written([para(...run)]));
  });
});

describe("a quote is one quote, and its notes stay", () => {
  const deep = bullets([para(text("One")), bullets([para(text("Two")), bullets([para(text("Three"), note("n0"))])])]);
  it.each<[string, JSONContent[]]>([
    ["a list in a list in a list", [quote(para(text("Said")), deep)]],
    ["a second paragraph under number ten", [quote(numbers(10, [para(text("ten")), para(text("more"), note("n0"))]))]],
    ["a bullet under a number", [quote(numbers(1, [para(text("a")), bullets([para(text("b")), para(text("c"), note("n0"))])]))]],
    ["several paragraphs, code with an empty line, a quote in the quote", [quote(para(text("a")), { type: "codeBlock", content: [text("x\n\n  y")] }, quote(para(text("b")), para(text("c"), note("n0"))))]],
    ["two quotes stay two", [quote(para(text("a"))), quote(para(text("b"), note("n0")))]],
  ])("%s", async (_, content) => same(written([...content, para(text("after"))])));
});

describe("neighbours of the same faults", () => {
  it("a quote, a heading and code in a table cell are their words, without signs", async () => {
    const p = written([table(
      [cell("tableHeader", { type: "heading", attrs: { level: 2 }, content: [text("Head")] })],
      [cell("tableCell", quote(para(text("a")), para(text("b"))), { type: "codeBlock", content: [text("x | y\n\nz")] })],
    )]);
    expect(projectMarkdown(p)).toBe("| Head |\n| --- |\n| a<br>b<br>`x \\| y`<br>`z` |\n");
    expect((await bundle(p)).entries[0].text.replace(/\s+/g, " ").trim()).toBe("Head a b x | y z");
  });
  it("a paragraph that begins with blanks stays outside the list above it", async () =>
    same(written([bullets([para(text("in"))]), para(text("  out"))])));
  it("a paragraph with a blank before it in a list keeps its note", async () =>
    same(written([numbers(1, [para(text("a")), para(text("b")), para(text(" c"), note("n0"))])])));
  it("a typed backquote before code hides no note", async () =>
    same(written([para(text("a`"), text("b", "code"), text("c "), note("n0"), text("d"), text("e", "code"))])));
  it("two dashes alone in a list are no rule", async () => {
    await same(written([bullets([para(text("--"))], [para(text("--"), br, text("so"), note("n0"))], [para(text("- -"))])]));
  });
  // (A blank in an address cannot be written; it comes back as %20, which is the same address.)
  it.each([
    ["https://example.com/a b", "https://example.com/a%20b"],
    ["https://example.com/?a=1&lt;=2&#42;", "https://example.com/?a=1&lt;=2&#42;"],
  ])("a link to %s stays a link", async (href, back) => {
    const p = (to: string) => written([para(text("see "), text("here", { type: "link", attrs: { href: to } }), note("n0"))]);
    expect(shapeOf(await single(p(href)))).toEqual(shapeOf(p(back)));
  });
  it("a dash alone after two line breaks is no list", async () => {
    const back = await single(written([para(text("a"), br, br, text("-"))]));
    expect(shapeOf(back)).toEqual(["paragraph: a", "paragraph: -"]);
  });
  it("a picture's description is the same after every trip", async () => {
    const asset = await createPendingAsset(tinyPng);
    const alt = "A [red] *pixel*, `x_y` #1 \\ done";
    let p: ExportProject = written([image(asset.id, { alt })]);
    for (let trip = 0; trip < 3; trip++) {
      p = (await importMarkdownBundle(await exportMarkdownBundle(p, new Map([[asset.id, asset]])), "a.zip")).project;
      expect(p.entries[0].content.content![0].attrs!.alt).toBe(alt);
    }
  });
});

it("a code block comes back with the lines it had, empty last ones too", async () => {
  for (const code of ["a = 1", "a = 1\nb = 2\n", "\n\n", "    in\n\nout"]) {
    const back = parseManuscript(projectMarkdown(written([{ type: "codeBlock", content: [text(code)] }])), "code.md");
    expect(back.entries[0].content.content![0].content, JSON.stringify(code)).toEqual([text(code)]);
  }
  expect(parseManuscript("words\n\n    x\n    y\n", "in.md").entries[0].content.content![1].content).toEqual([text("x\ny")]);
});

describe("words that look like a table stay words, none cut off", () => {
  const lines = (...all: string[]) => all.flatMap((line, i) => (i ? [br, text(line)] : [text(line)]));
  it.each<[string, string[]]>([
    ["more cells below than in the line above", ["Name | Place", "--- | ---", "A | B | Never lose these words"]],
    ["pipes all round", ["| a | b |", "|---|---|", "|---|---|"]],
    ["one cell, ruled with colons", ["| a", ":---:", "b"]],
    ["one cell, a colon at the end", ["x |", "---:", "y"]],
    ["a ruler that stands in a little", ["a | b", "   --|--", "c | d | e"]],
  ])("%s", async (_, typed) => same(written([para(...lines(...typed))])));
  it("in a list and in a quote too", async () => {
    const run = lines("Name | Place", "--- | ---", "A | B | more");
    await same(written([bullets([para(...run)]), quote(para(...run))]));
    // Behind the list's own sign the first pipe parts two cells: "- | Name".
    const piped = lines("| Name", "--- | ---", "A | B | Never lose these words");
    await same(written([bullets([para(...piped)]), numbers(1, [para(...piped)])]));
  });
  it("pipes that make no table are written as they are typed", () => {
    const typed = ["A | B", "C | D", "--- | --- | ---", "no pipe above", "|---|"];
    expect(projectMarkdown(written([para(...lines(...typed))]))).toBe(`${typed.join("  \n")}\n`);
  });
});

// ---- made-up manuscripts, the same ones at every run
function maker(seed: number) {
  const next = random(seed);
  const chance = (p: number) => next() < p;
  const pick = <T,>(from: readonly T[]) => from[Math.floor(next() * from.length)];
  const upTo = (n: number) => 1 + Math.floor(next() * n);
  return { chance, pick, upTo };
}
const WORDS = ["Hamlet", "naïve", "st", "a", "I", "3", "12", "你好", "世界", "שלום", "مرحبا", "Привет", "e\u0301", "हिन्दी", "don’t", "𝒜", "sup", "amp"];
const SIGNS = [" ", " ", " ", " ", " ", ". ", ", ", ".", ",", "?", "!", "”", "“", " “", "(", ")", "—", " -- ", "。", "」", "…", "🙂", "🙂\ufe0f", "€", "\u00a0", "*", "**", "_", "~", "~~", "`", "``", "&", ";", "<", "</", ">", "\\", "[", "]", "|", "#", ":", "- ", "1. ", "> ", "+", "="];
const NOTES = ["Smith, *Title*, 4.", "See “there” [and here].", "Ibid., 9_a.", "One paragraph.\n\n1. Another one: `x`.", "她说。 Yes."];
function made(seed: number, tables: boolean): ExportProject {
  const { chance, pick, upTo } = maker(seed);
  const run = (): JSONContent[] => {
    const out: JSONContent[] = [];
    const on = new Set<string>();
    for (let i = upTo(9); i > 0; i--) {
      for (const mark of ["bold", "italic", "strike", "link", "underline", "highlight"]) if (chance(mark === "bold" || mark === "italic" ? 0.3 : 0.12)) { if (!on.delete(mark)) on.add(mark); }
      const value = Array.from({ length: upTo(3) }, () => (chance(0.55) ? pick(WORDS) : pick(SIGNS))).join("");
      const marks: (string | Mark)[] = [...on].map((mark) => (mark === "link" ? link : mark));
      out.push(chance(0.07) ? text(value, "code") : text(value, ...marks, ...(chance(0.1) ? [pick(["superscript", "subscript"])] : [])));
      if (chance(0.12)) out.push(note(`n${upTo(NOTES.length) - 1}`));
      // (Two line breaks in a row part a paragraph.)
      if (chance(0.04)) out.push(text(pick(WORDS)), br, text(pick(WORDS)));
    }
    return [...out, text(pick(WORDS))];
  };
  const blocks = (depth: number, count: number): JSONContent[] => {
    const out: JSONContent[] = [];
    while (out.length < count) {
      const kind = depth ? pick(["p", "p", "quote", "ul", "ol", "code", tables ? "table" : "p"]) : pick(["p", "p", "p", "code"]);
      const last = out.at(-1)?.type;
      if (kind === "p") out.push(para(...run()));
      else if (kind === "code") out.push({ type: "codeBlock", content: [text(`${pick(SIGNS)}x\n\n    ${pick(WORDS)}\n${pick(SIGNS)}`)] });
      else if (kind === "quote") out.push(quote(...blocks(depth - 1, upTo(3))));
      else if (kind === "table") {
        // (A line break in a cell comes back as a paragraph.)
        const line = () => para(...run().filter((n) => n !== br));
        const row = (type: "tableHeader" | "tableCell") => [cell(type, line()), cell(type, line(), ...(chance(0.3) ? [line()] : []))];
        out.push(table(row("tableHeader"), row("tableCell")));
      }
      // Two lists of one kind side by side are one list in Markdown (known).
      else if (kind === "ul" && last !== "bulletList") out.push(bullets(...Array.from({ length: upTo(2) }, () => [para(...run()), ...blocks(depth - 1, upTo(3) - 1)])));
      else if (kind === "ol" && last !== "orderedList") out.push(numbers(pick([1, 9, 10, 99]), ...Array.from({ length: upTo(2) }, () => [para(...run()), ...blocks(depth - 1, upTo(3) - 1)])));
    }
    return out;
  };
  const content = blocks(3, upTo(3));
  if (chance(0.3)) content.unshift({ type: "heading", attrs: { level: 1 }, content: run().filter((n) => n !== br) });
  return written(content, NOTES);
}

describe("made-up manuscripts come back whole", () => {
  it("through one Markdown file", async () => {
    for (let seed = 1; seed <= 600; seed++) await same(made(seed, false), [single]);
  });
  it("through Markdown with images, with tables", async () => {
    for (let seed = 5001; seed <= 5200; seed++) await same(made(seed, true), [bundle]);
  });
});
