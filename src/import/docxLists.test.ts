import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { blocksOf, p, r, wordsOf } from "./docxTestKit";
import { parseManuscript } from "./manuscript";
import { previewWriting } from "./docxImport";
import { exportDocx } from "../export/docx";
import { projectPlainText } from "../export/textExport";

const numPr = (numId: string, ilvl = 0) => `<w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr>`;
const li = (text: string, numId = "1", ilvl = 0) => `<w:p><w:pPr>${numPr(numId, ilvl)}</w:pPr>${r(text)}</w:p>`;
const lvl = (ilvl: number, fmt: string, extra = "") =>
  `<w:lvl w:ilvl="${ilvl}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/>${extra}</w:lvl>`;
const abstract = (id: string, ...levels: string[]) => `<w:abstractNum w:abstractNumId="${id}">${levels.join("")}</w:abstractNum>`;
const num = (numId: string, absId: string, inner = "") => `<w:num w:numId="${numId}"><w:abstractNumId w:val="${absId}"/>${inner}</w:num>`;

const shape = (n: JSONContent): unknown => (n.content && n.type !== "paragraph" ? [n.type, ...(n.content ?? []).map(shape)] : n.type);

describe("Word lists (WD-18)", () => {
  it("(a) letters and roman numerals are ordered lists, bullets stay bullets, numId 0 is no list", async () => {
    const numbering =
      abstract("0", lvl(0, "lowerLetter")) + abstract("1", lvl(0, "upperRoman")) + abstract("2", lvl(0, "bullet")) +
      num("1", "0") + num("2", "1") + num("3", "2");
    const blocks = await blocksOf({
      body: li("a1", "1") + p(r("gap1")) + li("r1", "2") + p(r("gap2")) + li("b1", "3") + p(r("gap3")) + li("none", "0"),
      numbering,
    });
    expect(blocks.map((b) => b.type)).toEqual([
      "orderedList", "paragraph", "orderedList", "paragraph", "bulletList", "paragraph", "paragraph",
    ]);
    expect(wordsOf(blocks)).toEqual(["a1", "gap1", "r1", "gap2", "b1", "gap3", "none"]);
  });

  it("(b) the kind comes from the paragraph's own level: decimal level 0 holding a bullet level 1", async () => {
    const numbering = abstract("0", lvl(0, "decimal"), lvl(1, "bullet")) + num("1", "0");
    const blocks = await blocksOf({ body: li("top", "1", 0) + li("sub", "1", 1) + li("top2", "1", 0), numbering });
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe("orderedList");
    expect(shape(blocks[0])).toEqual([
      "orderedList",
      ["listItem", "paragraph", ["bulletList", ["listItem", "paragraph"]]],
      ["listItem", "paragraph"],
    ]);
    expect(wordsOf(blocks)).toEqual(["top", "sub", "top2"]);
  });

  it("(c) a start value gives attrs.start, and a startOverride changes it", async () => {
    const numbering =
      abstract("0", `<w:lvl w:ilvl="0"><w:start w:val="5"/><w:numFmt w:val="decimal"/></w:lvl>`) +
      num("1", "0") +
      num("2", "0", `<w:lvlOverride w:ilvl="0"><w:startOverride w:val="9"/></w:lvlOverride>`);
    const blocks = await blocksOf({ body: li("five", "1") + p(r("gap")) + li("nine", "2"), numbering });
    expect(blocks[0]).toMatchObject({ type: "orderedList", attrs: { start: 5 } });
    expect(blocks[2]).toMatchObject({ type: "orderedList", attrs: { start: 9 } });
    expect(wordsOf(blocks)).toEqual(["five", "gap", "nine"]);
  });

  it("(c2) a level override that says no start of its own keeps the list's; a level with none begins at 0", async () => {
    const numbering =
      ["0", "2", "3"].map((id) => abstract(id, `<w:lvl w:ilvl="0"><w:start w:val="5"/><w:numFmt w:val="decimal"/></w:lvl>`)).join("") +
      abstract("1", `<w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>`) +
      num("1", "0", `<w:lvlOverride w:ilvl="0"/>`) +
      num("2", "2", `<w:lvlOverride w:ilvl="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:lvlOverride>`) +
      num("3", "3", `<w:lvlOverride w:ilvl="0"><w:startOverride/></w:lvlOverride>`) +
      num("4", "1");
    const body = ["1", "2", "3", "4"].map((id) => li("item", id) + p(r("gap"))).join("");
    const blocks = await blocksOf({ body, numbering });
    expect(blocks.filter((b) => b.type === "orderedList").map((b) => b.attrs?.start)).toEqual([5, 5, 5, 0]);
  });

  it("(d) a paragraph style that carries numbering makes a list; a heading with such a style stays a heading", async () => {
    const styles =
      `<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:pPr>${numPr("1")}</w:pPr></w:style>` +
      `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr>${numPr("2")}<w:outlineLvl w:val="0"/></w:pPr></w:style>`;
    const numbering = abstract("0", lvl(0, "bullet")) + abstract("1", lvl(0, "decimal")) + num("1", "0") + num("2", "1");
    const body =
      `<w:p><w:pPr><w:pStyle w:val="ListBullet"/></w:pPr>${r("bullet one")}</w:p>` +
      `<w:p><w:pPr><w:pStyle w:val="ListBullet"/></w:pPr>${r("bullet two")}</w:p>` +
      `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${r("Chapter")}</w:p>`;
    const blocks = await blocksOf({ body, numbering, styles });
    expect(blocks.map((b) => b.type)).toEqual(["bulletList", "heading"]);
    expect(blocks[0].content).toHaveLength(2);
    expect(wordsOf(blocks)).toEqual(["bullet", "one", "bullet", "two", "Chapter"]);
  });

  it("(e) a list inside a table cell is a list in the cell, with the other paragraphs around it", async () => {
    const numbering = abstract("0", lvl(0, "decimal")) + num("1", "0");
    const body = `<w:tbl><w:tr><w:tc>${p(r("intro"))}${li("one")}${li("two")}${p(r("outro"))}</w:tc></w:tr></w:tbl>`;
    const blocks = await blocksOf({ body, numbering });
    expect(blocks).toHaveLength(1);
    const cell = blocks[0].content![0].content![0];
    expect((cell.content ?? []).map((b) => b.type)).toEqual(["paragraph", "orderedList", "paragraph"]);
    expect(cell.content![1].content).toHaveLength(2);
    expect(wordsOf(blocks)).toEqual(["intro", "one", "two", "outro"]);
  });

  it("(f) numbering written with another namespace prefix still gives its lists", async () => {
    const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const numbering =
      `<x:abstractNum xmlns:x="${W}" x:abstractNumId="0"><x:lvl x:ilvl="0"><x:start x:val="3"/><x:numFmt x:val="lowerRoman"/></x:lvl></x:abstractNum>` +
      `<x:num xmlns:x="${W}" x:numId="1"><x:abstractNumId x:val="0"/></x:num>`;
    const blocks = await blocksOf({ body: li("iii"), numbering });
    expect(blocks[0]).toMatchObject({ type: "orderedList", attrs: { start: 3 } });
    expect(wordsOf(blocks)).toEqual(["iii"]);
  });

  const decimal = (ilvl: number, start = 1) => `<w:lvl w:ilvl="${ilvl}"><w:start w:val="${start}"/><w:numFmt w:val="decimal"/></w:lvl>`;
  const restart = '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>';
  /** Each list with its first number, its items' words, and the lists inside them. */
  const lists = (nodes: JSONContent[]): string =>
    nodes.map((n) => {
      if (n.type === "paragraph" || n.type === "heading") return wordsOf([n]).join(" ");
      if (n.type === "orderedList") return `ol${n.attrs!.start}(${lists(n.content!)})`;
      if (n.type === "bulletList") return `ul(${lists(n.content!)})`;
      return lists(n.content ?? []);
    }).join(" ");

  it("(g) a new list on the same level is a list of its own, with its own first number", async () => {
    const numbering = abstract("0", decimal(0, 7)) + abstract("1", decimal(0)) + num("1", "0") + num("2", "1");
    const body = li("a", "1") + li("b", "1") + li("c", "2") + li("d", "2");
    expect(lists(await blocksOf({ body, numbering }))).toBe("ol7(a b) ol1(c d)");
  });

  it("(g2) Word's Restart at 1 begins a list; another number of the same definition without it goes on", async () => {
    const numbering = abstract("0", decimal(0), decimal(1)) + num("1", "0") + num("2", "0", restart) + num("3", "0");
    expect(lists(await blocksOf({ body: li("a", "1") + li("b", "1") + li("c", "2") + li("d", "2"), numbering }))).toBe("ol1(a b) ol1(c d)");
    expect(lists(await blocksOf({ body: li("a", "1") + li("b", "1") + li("c", "3"), numbering }))).toBe("ol1(a b c)");
    // The same one level down.
    const inner = abstract("0", decimal(0)) + abstract("1", decimal(0), decimal(1)) + abstract("2", decimal(0), decimal(1)) + num("1", "0") + num("2", "1") + num("3", "2");
    expect(lists(await blocksOf({ body: li("a", "1") + li("b", "2", 1) + li("c", "3", 1) + li("d", "1"), numbering: inner }))).toBe("ol1(a ol1(b) ol1(c) d)");
  });

  it("(g3) a list Word counts on goes on after deeper items, a bulleted list, other words and in table cells", async () => {
    const numbering = abstract("0", decimal(0), decimal(1)) + abstract("1", lvl(0, "bullet")) + num("1", "0") + num("2", "1");
    const cell = (text: string) => `<w:tc>${li(text)}</w:tc>`;
    const body = li("a") + li("a1", "1", 1) + li("b") + li("dot", "2") + li("c") + p(r("words")) + li("d") + `<w:tbl><w:tr>${cell("e")}${cell("f")}</w:tr></w:tbl>`;
    expect(lists(await blocksOf({ body, numbering }))).toBe("ol1(a ol1(a1) b) ul(dot) ol3(c) words ol4(d) ol5(e) ol6(f)");
  });

  it("(g6) two numbers of one definition count on together with other words, a restarted one or cells between them", async () => {
    const numbering = abstract("0", decimal(0), decimal(1)) + num("1", "0") + num("2", "0") + num("3", "0", restart);
    const read = async (body: string) => lists(await blocksOf({ body, numbering }));
    expect(await read(li("a", "1") + li("b", "1") + li("c", "2") + p(r("words")) + li("d", "2"))).toBe("ol1(a b c) words ol4(d)");
    expect(await read(li("a", "1") + li("b", "1") + p(r("words")) + li("c", "2"))).toBe("ol1(a b) words ol3(c)");
    expect(await read(li("a", "1") + li("a1", "1", 1) + li("b", "2") + li("b1", "2", 1))).toBe("ol1(a ol1(a1) b ol1(b1))");
    const cell = (text: string, id: string) => `<w:tc>${li(text, id)}</w:tc>`;
    expect(await read(`<w:tbl><w:tr>${cell("a", "1")}${cell("b", "2")}</w:tr><w:tr>${cell("c", "1")}${cell("d", "2")}</w:tr></w:tbl>`)).toBe("ol1(a) ol2(b) ol3(c) ol4(d)");
    expect(await read(li("a", "1") + li("x", "3") + li("y", "3") + p(r("words")) + li("z", "3"))).toBe("ol1(a) ol1(x y) words ol3(z)");
  });

  it("(g4) a deeper level begins again after a level above it, a bullet's or a numbered heading's too", async () => {
    const styles = `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>`;
    const numbering = abstract("0", lvl(0, "bullet"), decimal(1)) + abstract("1", decimal(0), decimal(1)) + num("1", "0") + num("2", "1");
    const bullets = li("x", "1") + li("x1", "1", 1) + li("y", "1") + li("y1", "1", 1);
    expect(lists(await blocksOf({ body: bullets, numbering }))).toBe("ul(x ol1(x1) y ol1(y1))");
    const heading = (text: string) => `<w:p><w:pPr><w:pStyle w:val="Heading1"/>${numPr("2")}</w:pPr>${r(text)}</w:p>`;
    const chapters = heading("One") + li("s", "2", 1) + heading("Two") + li("t", "2", 1);
    expect(lists(await blocksOf({ body: chapters, numbering, styles }))).toBe("One ol1(s) Two ol1(t)");
  });

  it("(g5) two lists sent out to Word and read back keep their own numbers", async () => {
    const project = parseManuscript("7. Seven\n8. Eight", "a.md");
    const other = parseManuscript("1. One\n2. Two", "b.md");
    project.entries.push(other.entries[0]);
    project.order.push(other.order[0]);
    const file = await exportDocx(project, new Map(), { resolve: async () => null });
    const back = (await previewWriting(await file.arrayBuffer(), "lists.docx")).project;
    expect(projectPlainText(back)).toContain("7. Seven\n\n8. Eight\n\n1. One\n\n2. Two");
  });
});
