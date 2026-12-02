import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { ExportProject } from "./document";
import { documentBlocks } from "./document";
import { tocEntries } from "./document/toc";
import { exportDocx } from "./docx";
import { bookProject } from "./tocFixture";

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
  });

  it("comes after the title page on the Chicago template", async () => {
    const p = bookProject(2, "chicago");
    p.documentSettings = { ...p.documentSettings, toc: true };
    const xml = await xmlOf(p);
    const at = (needle: string) => xml.indexOf(needle);
    expect(at("<w:instrText")).toBeGreaterThan(at("Too deep"));
    expect(at("<w:instrText")).toBeLessThan(at("Paragraph 0 of chapter 2"));
  });
});
