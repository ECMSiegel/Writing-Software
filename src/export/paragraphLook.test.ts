import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { newProject } from "../model";
import { documentBlocks, type ExportProject } from "./document";
import { exportDocx } from "./docx";
import { hyphenationOptions } from "./docx/page";
import { createExportFixture } from "./export-fixtures";
import { cell, para, table, text } from "./media-fixtures";
import { createBlockLines } from "./pdf/tables";
import { defaultDocumentSettings } from "../research/types";
import { paragraphLook, hyphenate } from "../settings/defs/paragraphLook";

// A project whose only section holds the given body nodes.
function withBody(...content: unknown[]): ExportProject {
  const project = newProject("Look fixture");
  project.entries[0].content = { type: "doc", content: content as never[] };
  return project;
}
const body = (p: ExportProject) =>
  documentBlocks(p).blocks.filter((b) => b.kind === "paragraph" && !b.list && b.runs.length);

describe("paragraph look in the document model", () => {
  it("leaves body paragraphs exactly as they were when the look is unset", () => {
    const blocks = body(createExportFixture());
    expect(blocks.length).toBeGreaterThan(0);
    for (const b of blocks) {
      expect(b.firstLineIndent).toBeUndefined();
      expect(b.spaceAfter).toBeUndefined();
    }
  });

  it("indent gives body paragraphs a 0.5 inch first-line indent", () => {
    const p = createExportFixture();
    p.documentSettings = { ...p.documentSettings, paragraphLook: "indent" };
    for (const b of body(p)) expect(b.firstLineIndent).toBe(36);
  });

  it("space removes the first-line indent and adds 12 points after each body paragraph", () => {
    const p = createExportFixture();
    p.documentSettings = { ...p.documentSettings, paragraphLook: "space" };
    const blocks = body(p);
    expect(blocks.length).toBeGreaterThan(0);
    for (const b of blocks) {
      expect(b.firstLineIndent).toBe(0);
      expect(b.spaceAfter).toBe(12);
    }
  });

  it("never overrides a paragraph's own attributes", () => {
    const own = para(text("Own spacing"));
    own.attrs = { firstLineIndent: "0.5in", spaceAfter: "6pt" };
    const space = withBody(own);
    space.documentSettings = { ...space.documentSettings, paragraphLook: "space" };
    const indent = withBody(own);
    indent.documentSettings = { ...indent.documentSettings, paragraphLook: "indent" };
    for (const p of [space, indent]) {
      const [b] = body(p);
      expect(b.firstLineIndent).toBe(36);
      expect(b.spaceAfter).toBe(6);
    }
  });

  it("leaves list items, headings and table cells alone", () => {
    const p = withBody(
      { type: "heading", attrs: { level: 2 }, content: [text("Heading")] },
      { type: "bulletList", content: [{ type: "listItem", content: [para(text("Item"))] }] },
      table([cell("tableCell", para(text("In a cell")))]),
    );
    p.documentSettings = { ...p.documentSettings, paragraphLook: "indent" };
    const blocks = documentBlocks(p).blocks;
    const heading = blocks.find((b) => b.kind === "heading" && b.runs[0]?.text === "Heading");
    const item = blocks.find((b) => b.list && b.runs.some((r) => r.text === "Item"));
    const cellBlock = blocks
      .find((b) => b.kind === "table")!
      .table!.rows.flat()
      .flatMap((c) => c.blocks)
      .find((b) => b.runs.some((r) => r.text === "In a cell"));
    expect(heading?.firstLineIndent).toBeUndefined();
    expect(item?.firstLineIndent).toBeUndefined();
    expect(cellBlock?.firstLineIndent).toBeUndefined();
  });
});

describe("paragraph look in Word", () => {
  const documentXml = async (project: ExportProject) => {
    const zip = await JSZip.loadAsync(await (await exportDocx(project)).arrayBuffer());
    return zip.file("word/document.xml")!.async("text");
  };

  it("space adds 240 twips after body paragraphs and indent adds a 720 twip first line", async () => {
    // The fixture's first-line indent is on by default, so "indent" needs an unindented baseline to differ from.
    const base = { ...createExportFixture(), documentSettings: { ...createExportFixture().documentSettings, firstLineIndent: false } };
    const space = { ...base, documentSettings: { ...base.documentSettings, paragraphLook: "space" as const } };
    const indent = { ...base, documentSettings: { ...base.documentSettings, paragraphLook: "indent" as const } };
    const plain = await documentXml(base);
    const spaced = await documentXml(space);
    const indented = await documentXml(indent);
    expect(spaced).not.toBe(plain);
    expect(indented).not.toBe(plain);
    expect(spaced.match(/w:after="240"/g)?.length ?? 0).toBeGreaterThan(
      plain.match(/w:after="240"/g)?.length ?? 0,
    );
    expect(indented).toMatch(/w:firstLine="720"/);
  });
});

describe("defaults change nothing", () => {
  it("default settings write no hyphenation to Word and leave the PDF blocks as they were", async () => {
    const p = createExportFixture();
    const settings = await (await exportDocx(p)).arrayBuffer();
    const xml = await JSZip.loadAsync(settings).then((z) => z.file("word/settings.xml")!.async("text"));
    expect(xml).not.toContain("autoHyphenation");
    // "today" stores nothing, so the blocks equal those of a project with no look at all.
    const today = { ...p, documentSettings: { ...p.documentSettings, paragraphLook: undefined, hyphenate: false } };
    expect(documentBlocks(today).blocks).toEqual(documentBlocks(p).blocks);
    for (const b of body(p)) expect(b.spaceAfter).toBeUndefined();
  });
});

describe("hyphenation and the look's settings", () => {
  it("writes Word's automatic hyphenation only when it is on", () => {
    expect(hyphenationOptions({ hyphenate: false })).toEqual({});
    expect(hyphenationOptions({})).toEqual({});
    expect(hyphenationOptions({ hyphenate: true })).toEqual({
      hyphenation: { autoHyphenation: true },
    });
  });

  it("stores the look per project, with 'today' meaning unset", () => {
    const project = newProject("Setting");
    expect(paragraphLook.project!.get(project)).toBe("today");
    const indented = paragraphLook.project!.set(project, "indent");
    expect(paragraphLook.project!.get(indented)).toBe("indent");
    const cleared = paragraphLook.project!.set(indented, "today");
    expect(cleared.documentSettings?.paragraphLook).toBeUndefined();
  });

  it("hyphenation is off by default and stored per project", () => {
    const project = newProject("Setting");
    expect(hyphenate.project!.get(project)).toBe(false);
    expect(hyphenate.project!.set(project, true).documentSettings?.hyphenate).toBe(true);
  });
});

describe("export defects older than the look", () => {
  const centred = (align: string, ...extra: Record<string, unknown>[]) => {
    const p = para(text("Title line"));
    p.attrs = { textAlign: align, ...Object.assign({}, ...extra) };
    return p;
  };

  it("centred and right-aligned paragraphs get no first-line indent, under any look", () => {
    for (const look of ["indent", "space", undefined] as const)
      for (const align of ["center", "right"]) {
        const p = withBody(centred(align), para(text("Plain")));
        p.documentSettings = { ...p.documentSettings, paragraphLook: look };
        const blocks = documentBlocks(p).blocks;
        expect(blocks.find((b) => b.runs[0]?.text === "Title line")!.firstLineIndent).toBe(0);
      }
    const p = withBody(centred("center", { firstLineIndent: "0.5in" }));
    expect(documentBlocks(p).blocks.find((b) => b.runs[0]?.text === "Title line")!.firstLineIndent).toBe(36);
  });

  it("Word writes no first line for a centred paragraph even with the default indent on", async () => {
    const p = withBody(centred("center"));
    p.documentSettings = { ...p.documentSettings, firstLineIndent: true };
    const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
    const xml = await zip.file("word/document.xml")!.async("text");
    const at = xml.indexOf("Title line");
    const start = xml.lastIndexOf("<w:p>", at) >= 0 ? xml.lastIndexOf("<w:p>", at) : xml.lastIndexOf("<w:p ", at);
    expect(xml.slice(start, at)).not.toMatch(/w:firstLine="720"/);
  });

  it("the PDF does not indent the first line of a list item (as Word does not)", () => {
    const seen: (number | undefined)[] = [];
    const wrap = (_r: unknown, _s?: number, _l?: number, first?: number) => {
      seen.push(first);
      return [];
    };
    const { blockLines } = createBlockLines(
      { ...defaultDocumentSettings, firstLineIndent: true },
      12, 400, 600, wrap as never, () => "", (r) => [r],
    );
    blockLines({ kind: "paragraph", runs: [{ text: "item" }], list: { kind: "bullet", level: 0, id: 0, start: 1 } });
    blockLines({ kind: "paragraph", runs: [{ text: "body" }] });
    expect(seen).toEqual([0, 36]);
  });

  it("the space between paragraphs is one line at the body font size", () => {
    const p = withBody(para(text("A")));
    p.documentSettings = { ...p.documentSettings, paragraphLook: "space", fontSize: 14 };
    expect(find14(p)).toBe(14);
  });

  it("Word writes autoHyphenation into settings.xml when hyphenate is on", async () => {
    const p = createExportFixture();
    p.documentSettings = { ...p.documentSettings, hyphenate: true };
    const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
    expect(await zip.file("word/settings.xml")!.async("text")).toContain("autoHyphenation");
  });

  it("Word's 'indent' look equals today's default output when the first-line indent is on", async () => {
    const base = createExportFixture();
    base.documentSettings = { ...base.documentSettings, firstLineIndent: true };
    const indent = { ...base, documentSettings: { ...base.documentSettings, paragraphLook: "indent" as const } };
    const xml = async (p: ExportProject) =>
      (await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer())).file("word/document.xml")!.async("text");
    expect(await xml(indent)).toBe(await xml(base));
  });
});
const find14 = (p: ExportProject) => body(p)[0].spaceAfter;
