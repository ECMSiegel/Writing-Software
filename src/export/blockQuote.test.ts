import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { newProject } from "../model";
import { documentBlocks, type ExportProject } from "./document";
import { exportDocx } from "./docx";
import { para, text } from "./media-fixtures";

const quote = (...paras: unknown[]) => ({ type: "blockquote", content: paras });
function withBody(...content: unknown[]): ExportProject {
  const project = newProject("Quote fixture");
  project.entries[0].content = { type: "doc", content: content as never[] };
  return project;
}
const find = (p: ExportProject, t: string) =>
  documentBlocks(p).blocks.find((b) => b.runs.some((r) => r.text === t))!;

describe("block quotes in the document model", () => {
  it("indent 0.5 in as a block, single-spaced, no first-line indent, a blank line around it, no quote marks", () => {
    const p = withBody(para(text("Before")), quote(para(text("Quoted words"))), para(text("After")));
    const q = find(p, "Quoted words");
    expect(q.indentLeft).toBe(36);
    expect(q.firstLineIndent).toBe(0);
    expect(q.lineHeight).toBe(1);
    expect(q.spaceBefore).toBe(12);
    expect(q.spaceAfter).toBe(12);
    expect(q.runs.map((r) => r.text).join("")).toBe("Quoted words");
    // The paragraphs around it are untouched.
    expect(find(p, "Before").indentLeft).toBeUndefined();
    expect(find(p, "After").lineHeight).toBeUndefined();
  });

  it("puts the blank line only before the first and after the last paragraph", () => {
    const p = withBody(quote(para(text("One")), para(text("Two"))));
    expect(find(p, "One").spaceBefore).toBe(12);
    expect(find(p, "One").spaceAfter).toBeUndefined();
    expect(find(p, "Two").spaceBefore).toBeUndefined();
    expect(find(p, "Two").spaceAfter).toBe(12);
  });

  it("the blank line around a quote is one line at the body size", () => {
    const p = withBody(quote(para(text("Quoted"))));
    p.documentSettings = { ...p.documentSettings, fontSize: 14, lineSpacing: 2 };
    const q = find(p, "Quoted");
    expect(q.spaceBefore).toBe(14);
    expect(q.spaceAfter).toBe(14);
  });

  it("a multi-paragraph quote: first paragraph flush, later ones indent 0.5 in, own value wins", () => {
    const own = para(text("Three"));
    own.attrs = { firstLineIndent: "0in" };
    const p = withBody(quote(para(text("One")), para(text("Two")), own));
    expect(find(p, "One").firstLineIndent).toBe(0);
    expect(find(p, "Two").firstLineIndent).toBe(36);
    expect(find(p, "Three").firstLineIndent).toBe(0);
    expect(find(p, "Two").spaceBefore).toBeUndefined();
  });

  it("a list inside a quote is indented with it and single-spaced", () => {
    const p = withBody(quote(para(text("Intro")), {
      type: "bulletList",
      content: [{ type: "listItem", content: [para(text("Item"))] }],
    }));
    const item = find(p, "Item");
    expect(item.indentLeft).toBe(36);
    expect(item.lineHeight).toBe(1);
    expect(item.firstLineIndent).toBeUndefined();
  });

  it("does not take the paragraph look", () => {
    for (const look of ["indent", "space"] as const) {
      const p = withBody(quote(para(text("Quoted"))));
      p.documentSettings = { ...p.documentSettings, paragraphLook: look };
      const q = find(p, "Quoted");
      expect(q.firstLineIndent).toBe(0);
      expect(q.spaceAfter).toBe(12);
      expect(q.spaceBefore).toBe(12);
    }
  });

  it("Word writes the 720 twip block indent, single line spacing and no first line", async () => {
    const p = withBody(quote(para(text("Quoted words"))));
    p.documentSettings = { ...p.documentSettings, firstLineIndent: true, lineSpacing: 2 };
    const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
    const xml = await zip.file("word/document.xml")!.async("text");
    const chunk = xml.split("<w:p>").concat(xml.split("<w:p ")).find((s) => s.includes("Quoted words"))!;
    expect(chunk).toMatch(/w:left="720"/);
    expect(chunk).toMatch(/w:line="240"/);
    expect(chunk).not.toMatch(/w:firstLine="720"/);
  });
});
