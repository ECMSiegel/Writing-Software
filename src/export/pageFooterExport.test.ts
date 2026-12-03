import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { PDFPage } from "pdf-lib";
import { exportPdf } from "./pdf";
import { exportDocx } from "./docx";
import { bookProject } from "./tocFixture";
import { frontMatterBlockCount } from "./frontMatter";
import { pageFooterText, pageNumberStyle, frontMatterEnd } from "../settings/defs/pageNumbers";
import { newProject, validateProject } from "../model";
import { readTemplateFile, exportTemplateFile } from "../templates/templateFile";
import { pageNumberingOf } from "./pageLabel";
import { defaultDocumentSettings } from "../research/types";
import type { ExportProject } from "./document";

// Every string drawn on each PDF page, in drawing order (the page label is drawn last).
async function drawn(p: ExportProject): Promise<string[][]> {
  const pages: PDFPage[] = [];
  const text = new Map<PDFPage, string[]>();
  const real = PDFPage.prototype.drawText;
  const spy = vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
    if (!text.has(this)) { pages.push(this); text.set(this, []); }
    text.get(this)!.push(value);
    return real.call(this, value, options);
  });
  try { await exportPdf(p); } finally { spy.mockRestore(); }
  return pages.map((page) => text.get(page)!);
}
const labels = (pages: string[][]) => pages.map((t) => t.at(-1));
const keyOf: Record<string, string> = { "page.footerText": "pageFooterText", "page.numberStyle": "pageNumberStyle", "page.frontMatterEnd": "frontMatterEnd" };
const withSettings = (p: ExportProject, settings: Record<string, unknown>): ExportProject => ({
  ...p,
  documentSettings: { ...p.documentSettings, ...Object.fromEntries(Object.entries(settings).map(([k, v]) => [keyOf[k], v])) },
});

describe("settings round trip", () => {
  it("survive validateProject and JSON, and a default removes the key", () => {
    let p = newProject("Round trip");
    p = pageFooterText.project!.set(p, "Draft 2");
    p = pageNumberStyle.project!.set(p, "n-of-total");
    p = frontMatterEnd.project!.set(p, "c1");
    const again = JSON.parse(JSON.stringify(p)) as typeof p;
    expect(() => validateProject(again)).not.toThrow();
    expect(pageFooterText.project!.get(again)).toBe("Draft 2");
    expect(pageNumberStyle.project!.get(again)).toBe("n-of-total");
    expect(frontMatterEnd.project!.get(again)).toBe("c1");
    let back = pageFooterText.project!.set(again, "");
    back = pageNumberStyle.project!.set(back, "n");
    back = frontMatterEnd.project!.set(back, "");
    expect(back.documentSettings).toBeUndefined();
    expect(again.settings).toBeUndefined();
    expect(again.documentSettings).toEqual({ pageFooterText: "Draft 2", pageNumberStyle: "n-of-total", frontMatterEnd: "c1" });
  });
  it("footer text is cut to 60 characters", () => {
    const p = pageFooterText.project!.set(bookProject(1), "x".repeat(80));
    expect((pageFooterText.project!.get(p) ?? "").length).toBe(60);
  });
});

describe("template footer settings", () => {
  it("a template's footer text, number style and body start are read by the export", () => {
    const text = exportTemplateFile({
      id: "x",
      name: "Draft",
      description: "d",
      sections: [{ title: "A", content: { type: "doc", content: [{ type: "paragraph" }] } }],
      settings: { ...defaultDocumentSettings, pageFooterText: "Draft three", pageNumberStyle: "n-of-total", frontMatterEnd: "b" },
      custom: true,
    });
    const read = readTemplateFile(text);
    expect(read.ok ? "" : read.reason).toBe("");
    if (!read.ok) return;
    const p = { ...newProject("From template"), documentSettings: read.template.settings };
    expect(pageNumberingOf(p)).toEqual({ footerText: "Draft three", style: "n-of-total", frontMatterEnd: "b" });
  });
});

describe("front matter block count", () => {
  it("is 0 when unset, for the first section and for a missing one; else the blocks before that section", () => {
    const p = bookProject(3);
    expect(frontMatterBlockCount(p)).toBe(0);
    expect(frontMatterBlockCount(withSettings(p, { "page.frontMatterEnd": "c0" }))).toBe(0);
    expect(frontMatterBlockCount(withSettings(p, { "page.frontMatterEnd": "gone" }))).toBe(0);
    const one = frontMatterBlockCount(withSettings(p, { "page.frontMatterEnd": "c1" }));
    const two = frontMatterBlockCount(withSettings(p, { "page.frontMatterEnd": "c2" }));
    expect(one).toBeGreaterThan(10);
    expect(two).toBeGreaterThan(one);
  });
});

describe("PDF page labels", () => {
  it("defaults: plain numbers, no footer text", async () => {
    const pages = await drawn(bookProject(2));
    expect(labels(pages)).toEqual(pages.map((_, i) => String(i + 1)));
  }, 30_000);
  it("page X of Y", async () => {
    const pages = await drawn(withSettings(bookProject(2), { "page.numberStyle": "n-of-total" }));
    const n = pages.length;
    expect(labels(pages).map((l) => l?.replace(/\s+/g, " "))).toEqual(pages.map((_, i) => `page ${i + 1} of ${n}`));
  }, 30_000);
  it("footer text on every page", async () => {
    const pages = await drawn(withSettings(bookProject(2), { "page.footerText": "Draft two" }));
    expect(pages.every((t) => t.join("").includes("Draft two"))).toBe(true);
  }, 30_000);
  it("roman front matter, then the body restarts at 1 (and of counts body pages)", async () => {
    const pages = await drawn(withSettings(bookProject(3), { "page.frontMatterEnd": "c1", "page.numberStyle": "n-of-total" }));
    const found = labels(pages).map((l) => l?.replace(/\s+/g, " "));
    const bodyAt = pages.findIndex((t) => t.join("").includes("Chapter 2"));
    expect(bodyAt).toBeGreaterThan(0);
    const romans = ["i", "ii", "iii", "iv", "v", "vi"];
    expect(found.slice(0, bodyAt)).toEqual(romans.slice(0, bodyAt));
    const bodyPages = pages.length - bodyAt;
    expect(found.slice(bodyAt)).toEqual(Array.from({ length: bodyPages }, (_, i) => `page ${i + 1} of ${bodyPages}`));
  }, 30_000);
  it("Chicago: title page unnumbered, then ii, body 1", async () => {
    const pages = await drawn(withSettings(bookProject(3, "chicago"), { "page.frontMatterEnd": "c2" }));
    const found = labels(pages);
    const bodyAt = pages.findIndex((t) => t.join("").includes("Chapter 3"));
    expect(found[bodyAt]).toBe("1");
    expect(found[1]).toBe("ii");
  }, 30_000);
});

async function wordParts(p: ExportProject) {
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const read = (re: RegExp) => Promise.all(Object.keys(zip.files).filter((n) => re.test(n)).map((n) => zip.file(n)!.async("text")));
  // Footer text by relationship id, so a test can ask which footer a given section uses.
  const rels = await zip.file("word/_rels/document.xml.rels")!.async("text");
  const byId: Record<string, string> = {};
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = m[0].match(/\bId="([^"]+)"/)?.[1];
    const target = m[0].match(/\bTarget="(footer\d*\.xml)"/)?.[1];
    if (id && target) byId[id] = await zip.file(`word/${target}`)!.async("text");
  }
  return { document: await zip.file("word/document.xml")!.async("text"), footers: await read(/^word\/footer\d*\.xml$/), footerById: byId };
}

describe("Word page labels", () => {
  it("defaults add no roman section, no PAGEREF, no extra bookmark", async () => {
    const w = await wordParts(bookProject(3));
    expect(w.document).not.toMatch(/lowerRoman|pw_last/);
    expect(w.document.match(/<w:sectPr/g)?.length).toBe(1);
    expect(w.footers.join("")).not.toMatch(/PAGEREF/);
  });
  it("front matter: a roman section, then a section at the body start that restarts at 1", async () => {
    const w = await wordParts(withSettings(bookProject(3), { "page.frontMatterEnd": "c1" }));
    const sects = w.document.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/g)!;
    expect(sects.length).toBe(2);
    expect(sects[0]).toMatch(/<w:pgNumType[^>]*w:fmt="lowerRoman"[^>]*w:start="1"|<w:pgNumType[^>]*w:start="1"[^>]*w:fmt="lowerRoman"/);
    expect(sects[1]).toMatch(/<w:pgNumType[^>]*w:fmt="decimal"/);
    expect(sects[1]).toMatch(/<w:pgNumType[^>]*w:start="1"/);
    expect(sects[1]).not.toMatch(/continuous/);
    // The front section holds chapter 1 only; the body section holds the others.
    const [front, body] = w.document.split(sects[0]);
    expect(front).toContain("Chapter 1");
    expect(front).not.toContain("Chapter 2");
    expect(body).toContain("Chapter 2");
  });
  it("page X of Y uses Word's own page count when there is no front matter and no Chicago; footer text is in the footer", async () => {
    const w = await wordParts(withSettings(bookProject(2), { "page.numberStyle": "n-of-total", "page.footerText": "Draft two" }));
    const footer = w.footers.join("");
    expect(footer).toMatch(/NUMPAGES/);
    expect(footer).not.toMatch(/PAGEREF/);
    expect(footer).toMatch(/ of /);
    expect(footer).toContain("Draft two");
    expect(w.document).not.toMatch(/pw_last/);
  });
  it("page X of Y keeps a bookmark on the last paragraph for Chicago and for front matter", async () => {
    const chicago = await wordParts(withSettings(bookProject(2, "chicago"), { "page.numberStyle": "n-of-total" }));
    expect(chicago.footers.join("")).toMatch(/PAGEREF pw_last/);
    expect(chicago.document).toMatch(/<w:bookmarkStart[^>]*w:name="pw_last"/);
  });
  it("front matter with page X of Y: the roman section's footer is the plain number, the body's reads page X of Y", async () => {
    const w = await wordParts(withSettings(bookProject(3), { "page.frontMatterEnd": "c1", "page.numberStyle": "n-of-total", "page.footerText": "Draft two" }));
    const sects = w.document.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/g)!;
    expect(sects.length).toBe(2);
    const footerOf = (sect: string) => w.footerById[sect.match(/<w:footerReference[^>]*r:id="([^"]+)"/)![1]];
    const front = footerOf(sects[0]);
    const body = footerOf(sects[1]);
    expect(front).not.toBe(body);
    expect(front).toMatch(/PAGE/);
    expect(front).not.toMatch(/PAGEREF|NUMPAGES| of /);
    expect(front).toContain("Draft two");
    expect(body).toMatch(/PAGEREF pw_last/);
    expect(body).toMatch(/ of /);
  });
});
