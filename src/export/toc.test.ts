import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { ExportProject } from "./document";
import { documentBlocks } from "./document";
import { tocEntries } from "./document/toc";
import { exportDocx } from "./docx";
import { bookProject } from "./tocFixture";
import { bookFixture, notesFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

describe("tocEntries", () => {
  it("lists heading blocks of level 1 and 2 in order, skipping deeper ones", () => {
    const blocks = documentBlocks(bookProject(2)).blocks;
    expect(tocEntries(blocks)).toEqual([
      { level: 1, text: "Contents test" },
      { level: 2, text: "Chapter 1" },
      { level: 1, text: "Part 1" },
      { level: 2, text: "Chapter 2" },
      { level: 1, text: "Part 2" },
    ]);
  });
});

describe("Word contents", () => {
  const xmlOf = async (p: ExportProject) =>
    (await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer())).file("word/document.xml")!.async("string");

  it("has no table of contents field when the setting is off", async () => {
    expect(await xmlOf(bookProject())).not.toContain("<w:instrText");
  });

  it("writes a real table-of-contents field for the headings when the setting is on", async () => {
    const p = bookProject();
    p.documentSettings = { ...p.documentSettings, toc: true };
    const xml = await xmlOf(p);
    expect(xml).toMatch(/<w:instrText[^>]*>TOC [^<]*\\o &quot;1-2&quot;/);
    const text = [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);
    // The words Word shows before the reader updates the field: "Contents", then each heading once in the field.
    expect(text).toContain("Contents");
    expect(text.filter((t) => t === "Chapter 2").length).toBeGreaterThanOrEqual(2);
  }, 30_000);

  it("comes after the title page on the Chicago template", async () => {
    const p = bookProject(2, "chicago");
    p.documentSettings = { ...p.documentSettings, toc: true };
    const xml = await xmlOf(p);
    const at = (needle: string) => xml.indexOf(needle);
    expect(at("<w:instrText")).toBeGreaterThan(at("Too deep"));
    expect(at("<w:instrText")).toBeLessThan(at("Paragraph 0 of chapter 2"));
  }, 30_000);
});

// WD-7: the Bibliography and Notes lines are in the contents and are Heading 1 paragraphs that look as before.
describe("Word contents: Bibliography and Notes", () => {
  // The entries of the contents field, one title per entry: the first text of each paragraph (the entry is written
  // either as plain cached text, or, with page numbers from the layout code (WD-9), as a link with a number after it).
  const cached = (xml: string) => {
    const field = xml.slice(xml.indexOf("<w:sdt>"), xml.indexOf("</w:sdt>"));
    return (field.match(/<w:p>[\s\S]*?<\/w:p>/g) ?? []).flatMap((para) => {
      const title = para.match(/<w:t[^>]*>([^<]+)<\/w:t>/)?.[1];
      return title ? [title] : [];
    });
  };
  const paragraphOf = (xml: string, word: string) =>
    [...xml.matchAll(/<w:p>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g)].map((m) => m[0]).find((x) => x.includes(`>${word}</w:t>`) && x.includes("<w:pageBreakBefore"))!;

  it("native endnotes: body, Bibliography, Notes", async () => {
    const { document } = await wordParts(await exportDocx(bookFixture()));
    expect(cached(document)).toEqual([
      "Synthetic front matter",
      "After the page break",
      "Body",
      "Synthetic body",
      "A second-level heading",
      "Bibliography",
      "Notes",
    ]);
    for (const word of ["Bibliography", "Notes"]) {
      const x = paragraphOf(document, word);
      expect(x, word).toContain('<w:pStyle w:val="Heading1"/>');
      expect(x, word).toContain('<w:jc w:val="center"/>');
      expect(x, word).toContain('<w:spacing w:after="0" w:before="0"/>');
      expect(x, word).toMatch(/<w:b w:val="false"\/>|<w:b w:val="0"\/>/);
    }
  }, 30_000);

  it("gathered notes: body, Notes, Bibliography", async () => {
    const p = bookFixture();
    p.documentSettings = { ...p.documentSettings!, noteNumbering: "per-section" };
    const { document } = await wordParts(await exportDocx(p));
    const list = cached(document);
    expect(list.at(-1)).toBe("Bibliography");
    expect(list.indexOf("Notes")).toBeGreaterThan(list.indexOf("A second-level heading"));
    expect(list.indexOf("Notes")).toBeLessThan(list.indexOf("Bibliography"));
    expect(list.filter((t) => t === "Notes").length).toBe(1);
  }, 30_000);

  it("no Bibliography entry when the setting is off", async () => {
    const p = notesFixture();
    p.documentSettings = { ...p.documentSettings!, toc: true, bibliography: false, notes: "foot" };
    expect(cached((await wordParts(await exportDocx(p))).document)).not.toContain("Bibliography");
  });
});
