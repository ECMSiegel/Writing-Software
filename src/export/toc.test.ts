import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { ExportProject } from "./document";
import { documentBlocks } from "./document";
import { createEndnoteBlocks } from "./document/notes";
import { contentsEntries, tocEntries } from "./document/toc";
import { exportDocx } from "./docx";
import { contentsOf } from "../organization/contents";
import { defaultDocumentSettings } from "../research/types";
import { bookProject } from "./tocFixture";
import { bookFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

describe("tocEntries", () => {
  it("lists heading blocks of level 1 and 2 in order, skipping deeper ones", () => {
    const blocks = documentBlocks(bookProject(2)).blocks;
    expect(tocEntries(blocks)).toEqual([
      { level: 1, text: "Part 1" },
      { level: 1, text: "Part 2" },
    ]);
  });
  it("never lists the project-name line", () => {
    const { blocks, titleLine } = documentBlocks(bookProject(1, "essay"));
    expect(titleLine).toBe(true);
    expect(tocEntries(blocks)).toEqual([{ level: 1, text: "Part 1" }]);
  });
  it("reads a heading as the Contents page does: breaks, notes, citations, raised words and odd levels", () => {
    const text = (value: string, mark?: string) => ({ type: "text", text: value, ...(mark ? { marks: [{ type: mark }] } : {}) });
    const note = { type: "footnoteReference", attrs: { id: "n" } };
    const narrative = { type: "footnoteReference", attrs: { id: "said" } };
    const line = { type: "hardBreak" };
    const heading = (attrs: object | undefined, ...content: object[]) => ({ type: "heading", ...(attrs ? { attrs } : {}), content });
    const project = bookProject(1);
    project.entries[0].content = {
      type: "doc",
      content: [
        heading({ level: 1 }, text("Chapter One"), line, text("The Beginning")),
        heading({ level: 2 }, text("War"), note, text(" and peace")),
        heading({ level: 1 }, note),
        heading({ level: 1 }, line),
        heading({ level: 1 }, narrative),
        heading({ level: 2 }, narrative, text(" revisited")),
        heading({ level: 1 }, text("Method: "), note),
        heading({ level: 1 }, text("End."), note),
        heading({ level: 1 }, text("X"), note, text("Y")),
        heading({ level: 2 }, text("E = mc"), text("2", "superscript")),
        heading(undefined, text("No level")),
        ...[null, 0, 1.5, 3].map((level) => heading({ level }, text(`Level ${level}`))),
      ] as never,
    };
    for (const [notes, citationStyle] of [["foot", undefined], ["end", undefined], ["foot", "apa"]] as const) {
      project.documentSettings = { notes };
      project.research = {
        sources: [{ id: "s", kind: "book", title: "A Book", authors: ["Ada Okafor"] }],
        notes: [],
        footnotes: [{ id: "n", text: "", sourceId: "s" }, { id: "said", text: "", sourceId: "s", narrative: true }],
        citationStyle,
      };
      project.apa = { key: "", inText: { n: [{ text: "(Okafor, 2019)" }], said: [{ text: "Okafor (2019)" }] }, inNote: {}, references: [] };
      expect(tocEntries(documentBlocks(project).blocks)).toEqual(contentsOf(project).map(({ level, text }) => ({ level, text })));
    }
    expect(contentsOf(project).map((item) => item.text)).toEqual(["Chapter One The Beginning", "War and peace", "revisited", "Method:", "End.", "XY", "E = mc2", "No level"]);
  });
});

describe("contentsEntries", () => {
  /** A typed heading; the export's own "Notes" heading has no `words`. */
  const heading = (level: number, words: string) => ({ kind: "heading", level, words, runs: [{ text: words }] });
  const own = { kind: "heading", level: 1, runs: [{ text: "Notes" }] };
  it("adds the list and the notes after the typed headings, and names the notes once", () => {
    const typed = [heading(1, "One"), heading(3, "Deep")];
    const one = { level: 1, text: "One" }, list = { level: 1, text: "References" }, notes = { level: 1, text: "Notes" };
    expect(contentsEntries(typed)).toEqual([one]);
    expect(contentsEntries(typed, { list: "References", notes: true })).toEqual([one, list, notes]);
    expect(contentsEntries([...typed, own], { list: "References", notes: true })).toEqual([one, notes, list]);
    // A chapter the writer called Notes is a line of its own.
    expect(contentsEntries([...typed, heading(1, "Notes")], { list: "References", notes: true })).toEqual([one, notes, list, notes]);
    expect(contentsEntries([heading(1, "Notes")])).toEqual([notes]);
  });
  it("tells the writer's own Notes from the one the export writes", () => {
    const project = bookProject(1);
    const typed = (name: string) => ({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: name }] });
    project.research = { sources: [], notes: [], footnotes: [{ id: "n", text: "A note." }] };
    project.documentSettings = { ...defaultDocumentSettings, notes: "end" };
    const listed = (...names: string[]) => {
      const body = { type: "paragraph", content: [{ type: "text", text: "Body" }, { type: "footnoteReference", attrs: { id: "n" } }] };
      project.entries = project.entries.map((entry, i) => ({ ...entry, content: { type: "doc", content: i ? [] : [...names.map(typed), body] } }));
      const { blocks, notes } = documentBlocks(project);
      return [contentsEntries([...blocks, ...createEndnoteBlocks(notes)]), contentsEntries(blocks, { notes: true }), contentsEntries(blocks)].map((list) => list.map((e) => e.text));
    };
    expect(listed("Notes")).toEqual([["Notes", "Notes"], ["Notes", "Notes"], ["Notes"]]);
    expect(listed("Intro", "Notes")).toEqual([["Intro", "Notes", "Notes"], ["Intro", "Notes", "Notes"], ["Intro", "Notes"]]);
    expect(listed()).toEqual([[], [], []]);
  });
  it("lists nothing when nobody typed a heading, whatever else prints", () => {
    expect(contentsEntries([], { list: "References", notes: true })).toEqual([]);
    expect(contentsEntries([own], { list: "References" })).toEqual([]);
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
    expect(text.filter((t) => t === "Part 2").length).toBeGreaterThanOrEqual(2);
    expect(text).not.toContain("Chapter 2");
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

// The Bibliography and Notes lines are in the contents and are Heading 1 paragraphs that look as before.
describe("Word contents: Bibliography and Notes", () => {
  // The entries of the contents field, one title per entry: the first text of each paragraph (the entry is written
  // either as plain cached text, or, with page numbers from the layout code, as a link with a number after it).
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
    const p = bookFixture();
    p.documentSettings = { ...p.documentSettings!, bibliography: false };
    const list = cached((await wordParts(await exportDocx(p))).document);
    expect(list).toContain("Synthetic body");
    expect(list).not.toContain("Bibliography");
  });
});
