import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { parseManuscript } from "../import/manuscript";
import type { ExportProject } from "./document";
import { exportMarkdownBundle, importMarkdownBundle } from "./markdownBundle";
import { note, para, project } from "./media-fixtures";
import { projectMarkdown } from "./textExport";

const br: JSONContent = { type: "hardBreak" };
const text = (value: string, ...marks: { type: string }[]): JSONContent => ({ type: "text", text: value, ...(marks.length ? { marks } : {}) });
const lines = (value: string) => para(...value.split("\n").flatMap((line, i) => [...(i ? [br] : []), ...(line ? [text(line)] : [])]));
type Seen = { type: string; words: string };
const words = (node: JSONContent): string =>
  node.type === "hardBreak" ? "\n" : node.type === "footnoteReference" ? "*" : (node.text ?? (node.content ?? []).map(words).join(""));
const seen = (doc: JSONContent): Seen[] => (doc.content ?? []).map((n) => ({ type: n.type!, words: words(n) }));

/** What both readers of this app make of the exported file. */
async function back(p: ExportProject): Promise<Seen[][]> {
  const zip = await exportMarkdownBundle(p, new Map());
  const bundle = await importMarkdownBundle(new Uint8Array(await zip.arrayBuffer()), "typed.zip");
  return [seen(parseManuscript(projectMarkdown(p), "typed.md").entries[0].content), seen(bundle.project.entries[0].content)];
}

describe("typed signs keep their meaning in Markdown", () => {
  it.each([
    ["three tildes", "~~~"],
    ["four tildes and a word", "~~~~ js"],
    ["two tildes around words", "not ~~struck~~ here"],
    ["a scene break of hyphens", "---"],
    ["hyphens with blanks", "- - -"],
    ["underscores", "___"],
    ["hyphens under a line", "Title\n---"],
    ["one hyphen under a line", "Title\n-"],
    ["equals signs under a line", "Title\n==="],
    ["a hyphen alone", "-"],
    ["a number alone", "1."],
    ["a number and a bracket", "1) First"],
    ["a bracket number under a line", "Title\n2) Second"],
    ["an entity by name", "write &copy; and &amp; here"],
    ["an entity by number", "write &#169; and &#xA9; here"],
    ["an address in angle brackets", "see <https://example.com/a> or <me@example.com>"],
  ])("%s", async (_name, typed) => {
    const expected = [{ type: "paragraph", words: typed }, { type: "paragraph", words: "after" }];
    for (const doc of await back(project(lines(typed), para(text("after"))))) expect(doc).toEqual(expected);
  });

  it.each([["a tab", "\tfirst"], ["four blanks", "    first"], ["blanks in a verse", "one\n      two"]])("%s at the start of a line is no code block and keeps its room", async (_name, typed) => {
    for (const doc of await back(project(lines(typed), para(text("after"))))) {
      expect(doc.map((b) => b.type)).toEqual(["paragraph", "paragraph"]);
      expect(doc[0].words.replace(/\s/gu, "")).toBe(typed.replace(/\s/g, ""));
      expect(doc[0].words.split("\n").at(-1)).toMatch(/^[\u00A0\u2003]+\S/u);
    }
  });

  it("a line start counts for the whole line, not for each piece of it", () => {
    const bold = { type: "bold" };
    expect(projectMarkdown(project(para(text("Note", bold), text(" - this\tand    that"))))).toBe("**Note** - this\tand    that\n");
    expect(projectMarkdown(project(para(text("-"), text(" dash", bold))))).toBe("\\- **dash**\n");
  });

  it("tildes in struck words, and a colon after a note at the start of a line", async () => {
    const p = project(para(text("~a~", { type: "strike" })), para(note("n"), text(": said so")));
    for (const doc of await back(p)) expect(doc).toEqual([{ type: "paragraph", words: "~a~" }, { type: "paragraph", words: "*: said so" }]);
  });

  it("a tilde before struck words at the start of a line opens no code block", async () => {
    const p = project(para(text("~"), text("10", { type: "strike" }), text(" 12 minutes")), para(text("after")));
    for (const doc of await back(p)) expect(doc).toEqual([{ type: "paragraph", words: "~10 12 minutes" }, { type: "paragraph", words: "after" }]);
  });

  it("a note that starts with such a sign comes back as typed", () => {
    const p = project(para(text("x"), note("n")));
    p.research!.footnotes[0].text = "~~~ 1) &copy; x";
    expect(parseManuscript(projectMarkdown(p), "n.md").research!.footnotes[0].text).toBe("~~~ 1) &copy; x");
  });

  it("plain prose stays byte for byte the same", () => {
    const prose = [
      "Fish & chips, R&D; AT&T, and Q&A at 5 & 6; M&Ms; Q&As; B&Bs; done.",
      "It took ~5 minutes, ~10 at most, in ~/notes.",
      "There are two: 1) this one and 2) that one; see 3.",
      "A dash - like this -- and 4 = 4, a_b aside.",
      " One blank in front, 3 < 4 > 2.",
      "1990 was a year. 12 of them -",
      "--",
      "===",
    ];
    expect(projectMarkdown(project(...prose.map((line) => para(text(line)))))).toBe(prose.join("\n\n").replace("a_b", "a\\_b") + "\n");
  });
});

describe("where no block can begin", () => {
  it("a table's cell and a heading keep a dash or a number as typed", () => {
    const row = (type: string, ...values: string[]) => ({ type: "tableRow", content: values.map((v) => ({ type, content: [para(text(v))] })) });
    const p = project(
      { type: "heading", attrs: { level: 1 }, content: [text("1. Opening")] },
      { type: "table", content: [row("tableHeader", "a", "b"), row("tableCell", "-", "1) c")] },
    );
    expect(projectMarkdown(p)).toBe("## 1. Opening\n\n| a | b |\n| --- | --- |\n| - | 1) c |\n");
  });
});

describe("a heading with a line break", () => {
  it("is one line in Markdown, with its note", async () => {
    const heading = { type: "heading", attrs: { level: 1 }, content: [text("Part One"), br, text("The Beginning"), note("n")] };
    const p = project(heading, para(text("body")));
    expect(projectMarkdown(p)).toContain("## Part One The Beginning[^1]\n\nbody\n");
    for (const doc of await back(p)) expect(doc).toEqual([{ type: "heading", words: "Part One The Beginning*" }, { type: "paragraph", words: "body" }]);
  });
});
