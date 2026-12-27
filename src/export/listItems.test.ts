import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
// Installs the XML parser that Node lacks.
import "../import/docxTestKit";
import { previewDocx } from "../import/docxImport";
import type { ExportProject } from "./document";
import { exportDocx } from "./docx";
import { cell, note, para, project, table, text } from "./media-fixtures";
import { drawnText } from "./pdfParts";
import { typstData } from "./typst/data";
import { wordParts } from "./wordParts";

const item = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
const p = (words: string, attrs?: Record<string, unknown>): JSONContent => ({ ...para(text(words)), ...(attrs ? { attrs } : {}) });
const bullets = (...content: JSONContent[]): JSONContent => ({ type: "bulletList", content });
const numbers = (start: number, ...content: JSONContent[]): JSONContent => ({ type: "orderedList", attrs: { start }, content });
/** Each Word paragraph with words: its marker (list and level), its style and its indent. */
async function wordLines(made: ExportProject) {
  const { document } = await wordParts(await exportDocx(made));
  return (document.match(/<w:p>[\s\S]*?<\/w:p>/g) ?? []).map((xml) => ({
    words: [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)</g)].map((m) => m[1]).join(""),
    level: /<w:ilvl w:val="(\d+)"/.exec(xml)?.[1],
    list: /<w:numId w:val="(\d+)"/.exec(xml)?.[1],
    style: /<w:pStyle w:val="([^"]*)"/.exec(xml)?.[1],
    indent: /<w:ind [^>]*>/.exec(xml)?.[0],
    note: xml.includes("footnoteReference"),
  }));
}
async function drawn(made: ExportProject) {
  const rows = new Map<number, { text: string; x: number }>();
  for (const c of (await drawnText(made)).pieces) {
    const row = rows.get(c.y);
    if (row) row.text += c.text;
    else rows.set(c.y, { text: c.text, x: c.x });
  }
  return [...rows.values()];
}
const plan = { body: "Times New Roman", mono: "Courier New", runFamily: () => null };

// 3. three (with a second paragraph that holds a note, a quote and code), a nested list, a third paragraph; 4. four
const long = () => project(
  numbers(3,
    item(p("three"), para(text("three again"), note("n")), bullets(item(p("inner"), p("inner again")), item(p("inner two"))),
      { type: "blockquote", content: [p("quoted")] }, { type: "codeBlock", content: [text("let a")] }, p("three at last")),
    item(p("four"))),
  p("after"),
);

describe("an item of several paragraphs has one marker", () => {
  it("Word: the later ones carry no number and stand under the item's words", async () => {
    const lines = await wordLines(long());
    const marked = lines.filter((l) => l.level !== undefined).map((l) => `${l.level} ${l.words}`);
    expect(marked).toEqual(["0 three", "1 inner", "1 inner two", "0 four"]);
    expect(lines[0].list).toBe(lines.find((l) => l.words === "four")!.list);
    const of = (words: string) => lines.find((l) => l.words === words)!;
    expect(of("three again")).toMatchObject({ style: "ListContinue", note: true });
    expect(of("three again").indent).toContain('w:left="720"');
    expect(of("inner again")).toMatchObject({ style: "ListContinue2" });
    expect(of("inner again").indent).toContain('w:left="1440"');
    expect(of("quoted").indent).toContain('w:left="1440"');
    expect(of("let a").indent).toContain('w:left="720"');
    const { styles } = await wordParts(await exportDocx(long()));
    expect(styles).toContain('<w:name w:val="List Continue"/>');
    expect(styles).toContain('<w:name w:val="List Continue 2"/>');
    expect((await wordParts(await exportDocx(project(numbers(1, item(p("a"))))))).styles).not.toContain("List Continue");
  });

  it("Classic draws the marker once and keeps the later paragraphs under the words", async () => {
    const rows = await drawn(long());
    const row = (words: string) => rows.find((r) => r.text.includes(words))!;
    expect(rows.map((r) => r.text)).toEqual(expect.arrayContaining(["3. three", "• inner", "inner again", "quoted", "let a", "three at last", "4. four"]));
    expect(row("three again").text).toMatch(/^three again/);
    expect(row("three again").x).toBeCloseTo(row("3. three").x, 1);
  }, 60_000);

  it("Typst's data has the marker once", () => {
    const { data } = typstData(long(), new Map(), plan);
    const markers = data.blocks.flatMap((b) => ("runs" in b ? [("marker" in b && b.marker) || "-"] : []));
    expect(markers).toEqual(["3. ", "-", "• ", "-", "• ", "-", "-", "-", "4. ", "-"]);
  });

  it("the same in a table cell", async () => {
    const lines = await wordLines(project(table([cell("tableCell", numbers(1, item(p("a"), p("a more")), item(p("b"))))])));
    expect(lines.filter((l) => l.level !== undefined).map((l) => l.words)).toEqual(["a", "b"]);
  });
});

describe("a list keeps its indent in Word", () => {
  it("leaves the indent to the numbering level", async () => {
    const lines = await wordLines(project(bullets(item(p("one"), bullets(item(p("two")))))));
    for (const l of lines.slice(0, 2)) expect(l.indent ?? "").not.toMatch(/left|firstLine|hanging/);
    const { numbering } = await wordParts(await exportDocx(project(bullets(item(p("one"))))));
    expect(numbering).toMatch(/<w:ind w:left="720" w:hanging="360"\/>/);
  });

  it("adds an indent set by hand, and the quote's, to the level's", async () => {
    const lines = await wordLines(project(
      bullets(item(p("moved", { indentLeft: "0.5in" })), item(p("first", { firstLineIndent: "0.5in" })), item(p("a little", { firstLineIndent: "0.1in" })), item(p("right", { indentRight: "0.5in" }))),
      { type: "blockquote", content: [bullets(item(p("in a quote")))] },
    ));
    const indent = (words: string) => lines.find((l) => l.words === words)!.indent;
    expect(indent("moved")).toBe('<w:ind w:left="1440" w:hanging="360"/>');
    expect(indent("first")).toBe('<w:ind w:left="720" w:firstLine="360"/>');
    expect(indent("a little")).toBe('<w:ind w:left="720" w:hanging="216"/>');
    expect(indent("right")).toBe('<w:ind w:right="720"/>');
    expect(indent("in a quote")).toBe('<w:ind w:left="1440" w:hanging="360"/>');
  });
});

describe("our own Word file read back", () => {
  type Shape = string | [string, ...Shape[]];
  const shape = (n: JSONContent): Shape =>
    n.type === "paragraph" ? (n.content ?? []).map((c) => c.text ?? "*").join("") : [n.type! + (n.type === "orderedList" ? ` ${n.attrs?.start}` : ""), ...(n.content ?? []).map(shape)];
  const back = async (made: ExportProject) =>
    (await previewDocx(await (await exportDocx(made)).arrayBuffer(), "own.docx")).project.entries[0].content;

  it("lists come back as they were: numbers, levels, later paragraphs, the note", async () => {
    const made = project(
      numbers(3, item(p("three"), para(text("three again"), note("n")), bullets(item(p("inner"), p("inner again")), item(p("inner two"))), p("three at last")), item(p("four"))),
      p("after"),
      bullets(item(p("x"))),
      { type: "blockquote", content: [p("a quote after a list")] },
      table([cell("tableCell", numbers(1, item(p("a"), p("a more")), item(p("b"))))]),
    );
    const read = await back(made);
    expect(shape(read)).toEqual([
      "doc",
      ["orderedList 3", ["listItem", "three", "three again*", ["bulletList", ["listItem", "inner", "inner again"], ["listItem", "inner two"]], "three at last"], ["listItem", "four"]],
      "after",
      ["bulletList", ["listItem", "x"]],
      "a quote after a list",
      ["table", ["tableRow", ["tableCell", ["orderedList 1", ["listItem", "a", "a more"], ["listItem", "b"]]]]],
    ]);
    const again = read.content![0].content![0].content![1];
    expect(again.attrs?.indentLeft).toBeUndefined();
  });
});
