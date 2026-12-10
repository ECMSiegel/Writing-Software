import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { importDocx, p, r } from "./docxTestKit";

const numPr = (numId: string, ilvl = 0) => `<w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr>`;
const li = (text: string, numId = "1", ilvl = 0) => `<w:p><w:pPr>${numPr(numId, ilvl)}</w:pPr>${r(text)}</w:p>`;
const lvl = (ilvl: number, fmt: string, extra = "") =>
  `<w:lvl w:ilvl="${ilvl}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/>${extra}</w:lvl>`;
const abstract = (id: string, ...levels: string[]) => `<w:abstractNum w:abstractNumId="${id}">${levels.join("")}</w:abstractNum>`;
const num = (numId: string, absId: string, inner = "") => `<w:num w:numId="${numId}"><w:abstractNumId w:val="${absId}"/>${inner}</w:num>`;

const blocksOf = async (parts: Parameters<typeof importDocx>[0]) => (await importDocx(parts)).project.entries[0].content.content ?? [];
const wordsOf = (nodes: JSONContent[]): string[] => {
  const out: string[] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "text") out.push(...(n.text ?? "").split(/\s+/).filter(Boolean));
    (n.content ?? []).forEach(walk);
  };
  nodes.forEach(walk);
  return out;
};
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
});
