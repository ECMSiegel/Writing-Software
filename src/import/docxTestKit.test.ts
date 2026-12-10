import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { docxFile, importDocx, p, r } from "./docxTestKit";

describe("docxTestKit", () => {
  it("a body with one paragraph imports to one paragraph", async () => {
    const draft = await importDocx({ body: p(r("Hello")) });
    const doc = draft.project.entries[0].content;
    expect(doc.content?.filter((n) => n.type === "paragraph")).toHaveLength(1);
  });

  it("writes the optional parts and extra files into the zip", async () => {
    const zip = await JSZip.loadAsync(
      await docxFile({ body: p(r("x")), endnotes: "<w:endnote w:id=\"1\"/>", rels: "", extra: { "word/media/a.bin": "z" } }),
    );
    expect(zip.file("word/endnotes.xml")).not.toBeNull();
    expect(zip.file("word/_rels/document.xml.rels")).not.toBeNull();
    expect(zip.file("word/media/a.bin")).not.toBeNull();
    expect(zip.file("word/footnotes.xml")).toBeNull();
  });
});
