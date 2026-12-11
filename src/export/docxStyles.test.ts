import { describe, expect, it } from "vitest";
import { exportDocx } from "./docx";
import { bookFixture, linksFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";
import { defaultDocumentSettings } from "../research/types";
import { imageAssets } from "./media-fixtures";

// WD-6: Word styles for the contents, hyperlinks and captions.
const tocBook = (font?: string) => {
  const p = bookFixture();
  p.documentSettings = { ...(p.documentSettings ?? defaultDocumentSettings), toc: true, ...(font ? { font } : {}) };
  return p;
};
const styleXml = (styles: string, id: string) =>
  styles.match(new RegExp(`<w:style [^>]*w:styleId="${id}"[\\s\\S]*?</w:style>`))?.[0] ?? "";

describe("WD-6 Word styles", () => {
  it("the contents title and entries have styles that carry the document font", async () => {
    const { document, styles } = await wordParts(await exportDocx(tocBook("Georgia")));
    for (const id of ["TOC1", "TOC2", "TOCHeading"]) {
      const x = styleXml(styles, id);
      expect(x, id).not.toBe("");
      expect(x, id).toContain('w:ascii="Georgia"');
    }
    expect(styleXml(styles, "TOC2")).toContain('<w:ind w:left="240"/>');
    expect(styleXml(styles, "TOC1")).not.toContain("<w:ind");
    expect(document).toMatch(/<w:pStyle w:val="TOCHeading"\/>[\s\S]*?Contents/);
  });

  it("a link run names the Hyperlink style, which has no colour and no underline", async () => {
    const { document, styles } = await wordParts(await exportDocx(linksFixture(), imageAssets()));
    expect(document).toContain('<w:rStyle w:val="Hyperlink"/>');
    expect(styles.match(/w:styleId="Hyperlink"/g)?.length).toBe(1);
    const x = styleXml(styles, "Hyperlink");
    expect(x).not.toContain("<w:color");
    expect(x).not.toContain("<w:u ");
  });

  it("a caption paragraph names the Caption style, which is defined", async () => {
    const { document, styles } = await wordParts(await exportDocx(linksFixture(), imageAssets()));
    expect(document).toContain('<w:pStyle w:val="Caption"/>');
    const x = styleXml(styles, "Caption");
    expect(x).toContain('<w:basedOn w:val="Normal"/>');
    expect(x).not.toContain("<w:rPr>");
  });
});
