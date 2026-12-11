import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { JSONContent } from "@tiptap/react";
import { exportDocx } from "./docx";
import { linksFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";
import { imageAssets } from "./media-fixtures";

// WD-23: a picture that carries a valid web or mail link is wrapped in a Word hyperlink.
const withHref = (href: unknown, inTable = false) => {
  const p = linksFixture();
  const doc = p.entries[0].content as { content: JSONContent[] };
  const image = doc.content.find((n) => n.type === "image")!;
  image.attrs = { ...image.attrs, href };
  if (inTable) {
    const at = doc.content.indexOf(image);
    doc.content[at] = {
      type: "table",
      content: [{ type: "tableRow", content: [{ type: "tableCell", content: [image] }] }],
    };
  }
  return p;
};
const build = async (href: unknown, inTable = false) => {
  const blob = await exportDocx(withHref(href, inTable), imageAssets());
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  return {
    document: (await wordParts(blob)).document,
    rels: (await zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "",
  };
};
// The hyperlinks that hold a picture (the fixture also has two text links).
const pictureLinks = (document: string) =>
  [...document.matchAll(/<w:hyperlink [^>]*>(?:(?!<\/w:hyperlink>)[\s\S])*?<w:drawing>/g)];

describe("WD-23 a picture link in Word", () => {
  it("wraps the picture in a hyperlink with an external relationship", async () => {
    const { document, rels } = await build("https://picture.example/");
    expect(pictureLinks(document)).toHaveLength(1);
    const id = pictureLinks(document)[0][0].match(/r:id="([^"]+)"/)![1];
    expect(rels).toMatch(new RegExp(`Id="${id}"[^>]*Target="https://picture.example/"[^>]*TargetMode="External"|Target="https://picture.example/"[^>]*Id="${id}"`));
  });

  it("a picture in a table cell goes through the same path", async () => {
    const { document } = await build("mailto:me@example.com", true);
    expect(pictureLinks(document)).toHaveLength(1);
  });

  it.each([null, undefined, "javascript:alert(1)", "ftp://example.com/", 5])("no hyperlink around the picture for %s", async (href) => {
    const { document, rels } = await build(href);
    expect(pictureLinks(document)).toHaveLength(0);
    expect(rels).not.toContain("javascript:");
    expect(document).toContain("<w:drawing>");
  });
});
