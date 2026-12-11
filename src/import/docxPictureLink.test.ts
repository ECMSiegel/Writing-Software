import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { JSONContent } from "@tiptap/react";
import { previewDocx } from "./docxImport";
import { newProject, validateProject, textOf } from "../model";
import { r } from "./docxTestKit";

const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const link = (id: string, target: string) =>
  `<Relationship Id="${id}" Type="${REL}/hyperlink" Target="${target}" TargetMode="External"/>`;

/** One drawing run. `docPrInner` goes inside wp:docPr (a click link lives there); `blipPrefix` is the prefix of the blip element. */
const drawingRun = (n: number, docPrInner = "", blipPrefix = "a") =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><wp:docPr id="${n}" name="Picture ${n}" descr="pic${n}">${docPrInner}</wp:docPr>` +
  `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><${blipPrefix}:blip r:embed="rId2"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

async function blocksOf(body: string): Promise<{ blocks: JSONContent[]; warnings: string[] }> {
  const zip = new JSZip();
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  zip.file("[Content_Types].xml", `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file(
    "word/_rels/document.xml.rels",
    `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="${REL}/image" Target="media/a.png"/>` +
      link("rId5", "https://example.com/") +
      link("rId6", "mailto:me@example.com") +
      link("rId7", "javascript:alert(1)") +
      link("rId8", "ftp://example.com/file") +
      `</Relationships>`,
  );
  zip.file("word/media/a.png", PNG);
  zip.file(
    "word/document.xml",
    `${head}<w:document xmlns:w="${W}" xmlns:r="${REL}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:b="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}</w:body></w:document>`,
  );
  const draft = await previewDocx(await zip.generateAsync({ type: "arraybuffer" }), "t.docx");
  return { blocks: draft.project.entries[0].content.content ?? [], warnings: draft.warnings ?? [] };
}
const images = (blocks: JSONContent[]) => blocks.filter((n) => n.type === "image");

describe("A picture that is a link keeps its link (WD-20)", () => {
  it("(a) a drawing inside a hyperlink gets the link as href", async () => {
    const { blocks } = await blocksOf(`<w:p><w:hyperlink r:id="rId5">${drawingRun(1)}</w:hyperlink></w:p>`);
    expect(images(blocks)).toHaveLength(1);
    expect(images(blocks)[0].attrs?.href).toBe("https://example.com/");
  });

  it("(b) a click link on the drawing's own docPr gives the same href, and a mail link works too", async () => {
    const click = (id: string) => `<a:hlinkClick r:id="${id}"/>`;
    const web = await blocksOf(`<w:p>${drawingRun(1, click("rId5"))}</w:p>`);
    expect(images(web.blocks)[0].attrs?.href).toBe("https://example.com/");
    const mail = await blocksOf(`<w:p>${drawingRun(1, click("rId6"))}</w:p>`);
    expect(images(mail.blocks)[0].attrs?.href).toBe("mailto:me@example.com");
  });

  it("(c) a link that is not http, https or mailto sets no href, and the existing warning shows", async () => {
    const inLink = await blocksOf(`<w:p><w:hyperlink r:id="rId7">${drawingRun(1)}</w:hyperlink></w:p>`);
    expect(images(inLink.blocks)[0].attrs?.href ?? null).toBeNull();
    expect(inLink.warnings.some((w) => w.includes("javascript:alert(1)") && /plain text/.test(w))).toBe(true);
    const click = await blocksOf(`<w:p>${drawingRun(1, '<a:hlinkClick r:id="rId8"/>')}</w:p>`);
    expect(images(click.blocks)[0].attrs?.href ?? null).toBeNull();
  });

  it("(d) a picture with no link has href null; a link does not leak to a picture after it", async () => {
    const plain = await blocksOf(`<w:p>${drawingRun(1)}</w:p>`);
    expect(images(plain.blocks)[0].attrs).toHaveProperty("href", null);
    const two = await blocksOf(`<w:p><w:hyperlink r:id="rId5">${drawingRun(1)}</w:hyperlink>${drawingRun(2)}</w:p>`);
    expect(images(two.blocks).map((n) => n.attrs?.href ?? null)).toEqual(["https://example.com/", null]);
  });

  it("(e) validateProject accepts a string or null href and refuses any other kind", () => {
    const withHref = (href: unknown) => {
      const p = newProject("Linked picture");
      p.entries[0].content = { type: "doc", content: [{ type: "image", attrs: { assetId: "a".repeat(64), alt: "", href } }] };
      p.entries[0].text = textOf(p.entries[0].content);
      return p;
    };
    expect(() => validateProject(withHref("https://example.com/"))).not.toThrow();
    expect(() => validateProject(withHref(null))).not.toThrow();
    expect(() => validateProject(withHref(42))).toThrow();
    expect(() => validateProject(withHref({ url: "x" }))).toThrow();
  });

  it("(f) a picture inside a link whose blip uses another namespace prefix still imports, with its link", async () => {
    const { blocks } = await blocksOf(`<w:p>${r("see ")}<w:hyperlink r:id="rId5">${drawingRun(1, "", "b")}</w:hyperlink></w:p>`);
    expect(images(blocks)).toHaveLength(1);
    expect(images(blocks)[0].attrs?.href).toBe("https://example.com/");
  });
});
