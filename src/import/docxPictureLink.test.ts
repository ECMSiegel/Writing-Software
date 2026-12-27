import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { exportDocx } from "../export/docx";
import { previewDocx } from "./docxImport";
import { newProject, validateProject, textOf } from "../model";
import { importDocx, PNG_1x1, r } from "./docxTestKit";

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const link = (id: string, target: string) =>
  `<Relationship Id="${id}" Type="${REL}/hyperlink" Target="${target}" TargetMode="External"/>`;

/** One drawing run. `docPrInner` goes inside wp:docPr (a click link lives there); `blipPrefix` is the prefix of the blip element. */
const drawingRun = (n: number, docPrInner = "", blipPrefix = "a") =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><wp:docPr id="${n}" name="Picture ${n}" descr="pic${n}">${docPrInner}</wp:docPr>` +
  `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><${blipPrefix}:blip r:embed="rId2"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

async function blocksOf(body: string, picture = "media/a.png", prefixed = false): Promise<{ blocks: JSONContent[]; warnings: string[] }> {
  const rels =
    `<Relationship Id="rId2" Type="${REL}/image" Target="${picture}"/>` +
    link("rId5", "https://example.com/") +
    link("rId6", "mailto:me@example.com") +
    link("rId7", "javascript:alert(1)") +
    link("rId8", "ftp://example.com/file") +
    link("rId9", "https://example.com/#a");
  const prefixedRels = `<r:Relationships xmlns:r="http://schemas.openxmlformats.org/package/2006/relationships">${rels.replaceAll("<", "<r:")}</r:Relationships>`;
  const draft = await importDocx({
    body,
    rels,
    extra: { "word/media/a.png": PNG_1x1, ...(prefixed && { "word/_rels/document.xml.rels": prefixedRels }) },
  });
  return { blocks: draft.project.entries[0].content.content ?? [], warnings: draft.warnings };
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

  it("(f) a picture inside a link whose blip or whose list of addresses uses another namespace prefix still imports, with its link", async () => {
    for (const [prefix, prefixedRels] of [["b", false], ["a", true]] as const) {
      const { blocks } = await blocksOf(`<w:p>${r("see ")}<w:hyperlink r:id="rId5">${drawingRun(1, "", prefix)}</w:hyperlink></w:p>`, "media/a.png", prefixedRels);
      expect(images(blocks)).toHaveLength(1);
      expect(images(blocks)[0].attrs?.href).toBe("https://example.com/");
    }
  });

  it("(g) a picture whose address starts with \"/\" is found from the top of the file", async () => {
    const { blocks, warnings } = await blocksOf(`<w:p>${drawingRun(1)}</w:p>`, "/word/media/a.png");
    expect(images(blocks)).toHaveLength(1);
    expect(warnings).toEqual([]);
  });
});

// Word keeps what follows "#" on the link itself (w:anchor), not in the address it names.
describe("a web link keeps what follows its #", () => {
  const linksIn = (blocks: JSONContent[]) =>
    blocks.flatMap((b) => (b.content ?? []).map((n) => n.marks?.find((m) => m.type === "link")?.attrs?.href ?? null));
  const hyperlink = (attrs: string, inner = r("words")) => `<w:p><w:hyperlink ${attrs}>${inner}</w:hyperlink></w:p>`;

  it("on words and on a picture", async () => {
    const { blocks } = await blocksOf(hyperlink('r:id="rId5" w:anchor="/page/7"') + hyperlink('r:id="rId5" w:anchor="top"', drawingRun(1)));
    expect(linksIn(blocks)[0]).toBe("https://example.com/#/page/7");
    expect(images(blocks)[0].attrs?.href).toBe("https://example.com/#top");
  });

  it("a link inside the document stays plain words, and an address that has its own # is not given a second", async () => {
    const { blocks, warnings } = await blocksOf(hyperlink('w:anchor="_Toc1"') + hyperlink('r:id="rId9" w:anchor="b"') + hyperlink('r:id="rId5" w:anchor=""'));
    expect(linksIn(blocks)).toEqual([null, "https://example.com/#a", "https://example.com/"]);
    expect(warnings.filter((w) => /plain text/.test(w))).toEqual([]);
  });

  it("through our own Word export and back", async () => {
    const hrefs = ["https://e.org/p?q=1#sec-2", "https://site.example/#/page/7", "https://e.org/p?q=1"];
    const project = newProject("Links");
    project.entries[0].content = {
      type: "doc",
      content: hrefs.map((href) => ({ type: "paragraph", content: [{ type: "text", text: "words", marks: [{ type: "link", attrs: { href } }] }] })),
    };
    project.entries[0].text = textOf(project.entries[0].content);
    const back = await previewDocx(await (await exportDocx(project)).arrayBuffer(), "links.docx");
    expect(linksIn(back.project.entries.flatMap((e) => e.content.content ?? []))).toEqual(expect.arrayContaining(hrefs));
  });
});
