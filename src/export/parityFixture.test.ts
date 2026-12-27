import { describe, expect, it } from "vitest";
import { validateProject } from "../model";
import { contentsOf } from "../organization/contents";
import type { DocumentSettings } from "../research/types";
import { documentBlocks, headerBandOf, type Block, type Inline } from "./document";
import { placeCitations } from "./document/blocks";
import { createEndnoteBlocks } from "./document/notes";
import { contentsEntries, tocEntries } from "./document/toc";
import { PARITY_SIDEBAR_NAMES, PARITY_TITLE, parityFacts, parityProject, type ParityCase } from "./parityFixture";

const CASES: ParityCase[] = ["blank", "screenplay", "chicago"];
const words = (b: Block) => b.runs.map((r) => r.text).join("");
/** The model's blocks with the notes gathered after them, as Classic and Typst print them. */
const printed = (project: ReturnType<typeof parityProject>) => {
  const d = documentBlocks(project);
  return [...d.blocks, ...createEndnoteBlocks(d.notes)];
};

for (const which of CASES)
  describe(`the shared model: ${which}`, () => {
    const facts = parityFacts[which];

    it("is a project the app opens", () => {
      expect(() => validateProject(parityProject(which))).not.toThrow();
    });
    it("prints no section name, also over notes numbered per section", () => {
      for (const noteNumbering of ["continuous", "per-section"] as const) {
        const all = JSON.stringify(printed(parityProject(which, { noteNumbering })));
        for (const name of PARITY_SIDEBAR_NAMES) expect(all).not.toContain(name);
      }
    });
    it("prints the project name only where the template does, as a bold line that is never listed", () => {
      const d = documentBlocks(parityProject(which));
      expect(d.titleLine).toBe(facts.titleLine);
      if (facts.titleLine)
        expect(d.blocks[0]).toStrictEqual({ kind: "heading", level: 1, listed: false, runs: [{ text: PARITY_TITLE, bold: true }] });
      else expect(JSON.stringify(d.blocks)).not.toContain(PARITY_TITLE);
      expect(documentBlocks({ ...parityProject(which), title: "  " }).titleLine).toBe(false);
    });
    it("gives the headings their look on their runs, 9 pt above", () => {
      const { blocks } = documentBlocks(parityProject(which));
      const typed = blocks.filter((b) => b.kind === "heading" && b.listed !== false);
      const every = (b: Block, is: (r: Inline) => unknown) => b.runs.every((r) => !!is(r));
      expect(
        typed.map((b) => ({
          level: b.level,
          text: words(b),
          sizePt: b.runs[0].fontSize ?? null,
          bold: every(b, (r) => r.bold),
          italic: every(b, (r) => r.italic),
          underline: every(b, (r) => r.underline),
          listed: tocEntries([b]).length > 0,
        })),
      ).toEqual(facts.headings);
      for (const b of typed) {
        expect(new Set(b.runs.map((r) => r.fontSize)).size, "one size in the whole heading").toBe(1);
        expect(b.spaceBefore).toBe(9);
        expect(b.spaceAfter).toBeUndefined();
      }
      expect(typed[1].runs.map((r) => !!r.bold)).toEqual([facts.headings[1].bold, true]);
    });
    it("raises and lowers the writer's words", () => {
      const runs = documentBlocks(parityProject(which)).blocks.flatMap((b) => b.runs);
      const own = runs.filter((r) => (r.superscript || r.subscript) && r.endnote === undefined);
      expect(own.map((r) => ({ text: r.text, script: r.subscript ? "sub" : "sup" }))).toEqual(facts.raised);
      // True or absent, never false: engines and saved comparisons read the keys.
      for (const r of runs) for (const key of ["superscript", "subscript"] as const) if (key in r) expect(r[key]).toBe(true);
    });
    it("lists the typed headings, then the notes and the list in the order they print", () => {
      const project = parityProject(which);
      expect(contentsEntries(printed(project), { list: "Bibliography" })).toEqual(facts.contents);
      const [one, two, notes, list] = facts.contents;
      expect(contentsEntries(documentBlocks(project).blocks, { list: "Bibliography", notes: true })).toEqual([one, two, list, notes]);
      expect(documentBlocks(project).bibliography).toHaveLength(1);
    });
    it("no typed heading: no contents, as the greyed tick in the Export box says", () => {
      const project = parityProject(which);
      project.entries = project.entries.map((e) => ({
        ...e,
        content: { ...e.content, content: e.content.content!.filter((n) => n.type !== "heading") },
      }));
      expect(contentsOf(project)).toEqual([]);
      expect(contentsEntries(printed(project), { list: "Bibliography" })).toEqual([]);
      expect(contentsEntries(documentBlocks(project).blocks, { list: "Bibliography", notes: true })).toEqual([]);
    });
    it("ignores the old Section headings switch", () => {
      const at = (sectionHeadings?: boolean) => documentBlocks(parityProject(which, { sectionHeadings })).blocks;
      expect(at(true)).toEqual(at());
      expect(at(false)).toEqual(at());
    });
    it("gives the header words their place", () => {
      expect(documentBlocks(parityProject(which)).headerBand).toEqual(facts.headerBand);
    });
  });

describe("headerBandOf", () => {
  // Position, then the side of the words and whether they stand alone, with numbers on.
  const places = [
    ["top-left", "left", false],
    ["top-center", "center", false],
    ["top-right", "right", false],
    ["bottom-left", "left", true],
    ["bottom-center", "left", true],
    ["bottom-right", "left", true],
  ] as const;
  it("follows the page: six positions, numbers on and off", () => {
    for (const [pageNumberPosition, side, alone] of places)
      for (const pageNumbers of [true, false]) {
        const s: Pick<DocumentSettings, "pageNumbers" | "pageHeaderText" | "pageNumberPosition"> = { pageNumbers, pageNumberPosition, pageHeaderText: " Siegel " };
        const band = headerBandOf(s);
        expect(band, `${pageNumberPosition} ${pageNumbers}`).toEqual({ text: "Siegel", side, alone: alone || !pageNumbers });
      }
  });
});

describe("heading looks beside the fixture", () => {
  const headingsOf = (content: object[], over = {}, apa = false) => {
    const project = parityProject("blank", over);
    project.entries[1].content = { type: "doc", content: content as never };
    if (apa) {
      project.research = { sources: [], notes: [], footnotes: [], citationStyle: "apa" };
      project.apa = { key: "", inText: {}, inNote: {}, references: [] };
    }
    return documentBlocks(project).blocks;
  };
  const heading = (attrs: object | undefined, ...content: object[]) => ({ type: "heading", ...(attrs ? { attrs } : {}), content });
  const text = (value: string, ...marks: object[]) => ({ type: "text", text: value, marks });

  it("the writer's own size and spacing win, and a line break is left alone", () => {
    const [, block] = headingsOf([
      heading({ level: 1, spaceBefore: "30pt" }, text("Big", { type: "textFormat", attrs: { fontSize: "33pt" } }), { type: "hardBreak" }, text("rest")),
    ]);
    expect(block.runs.map((r) => r.fontSize)).toEqual([33, undefined, 20]);
    expect(block.runs[1]).toStrictEqual({ text: "", lineBreak: true });
    expect(block.spaceBefore).toBe(30);
  });
  it("a heading of the body's size carries no size, and one stored without a level is level 1", () => {
    const [, same, none, four] = headingsOf([heading({ level: 2 }, text("Same")), heading(undefined, text("None")), heading({ level: 4 }, text("Four"))], { fontSize: 16 });
    expect(same.runs[0].fontSize).toBeUndefined();
    expect(none.runs[0].fontSize).toBe(20);
    expect(four.runs[0].fontSize).toBeUndefined();
  });
  it("a heading in a table cell looks like any other", () => {
    const [, table] = headingsOf([{ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [heading({ level: 1 }, text("Cell"))] }] }] }]);
    expect(table.table!.rows[0][0].blocks[0]).toMatchObject({ spaceBefore: 9, runs: [{ text: "Cell", fontSize: 20 }] });
  });
  it("APA: bold at the text's size, nothing above", () => {
    const [, block] = headingsOf([heading({ level: 1 }, text("Method"))], {}, true);
    expect(block.runs[0]).toMatchObject({ bold: true });
    expect(block.runs[0].fontSize).toBeUndefined();
    expect(block.spaceBefore).toBe(0);
  });
  it("a raised or lowered space between two APA citations is the writer's own, so they stay apart", () => {
    const cite = { text: "(A, 2019)", apaCite: true as const };
    const run = [cite, { text: " " }, cite];
    // Two with brackets of their own (one of them stands elsewhere too) get one plain space, however many were typed.
    expect(placeCitations(run, false)).toEqual([cite, { text: " " }, cite]);
    expect(placeCitations([cite, { text: "  " }, cite], false)).toEqual([cite, { text: " " }, cite]);
    for (const key of ["superscript", "subscript"]) expect(placeCitations([cite, { text: "  ", [key]: true }, cite], false)[1], key).toMatchObject({ text: "  ", [key]: true });
  });
  it.each([
    ["He lives in the U.S.", " Then he moved.", "He lives in the U.S. (A, 2019). Then he moved."],
    ["He lives in the U.S.", "", "He lives in the U.S. (A, 2019)."],
    ["and so on...", " “Then” it rained.", "and so on... (A, 2019). “Then” it rained."],
    ["He lives in the U.S.", " and works.", "He lives in the U.S. (A, 2019) and works."],
    ["He lives in the U.S.", ", and works.", "He lives in the U.S. (A, 2019), and works."],
    ["He lives in the U.S.", ". Then he moved.", "He lives in the U.S. (A, 2019). Then he moved."],
    ...[" ‘Then’ it rained.", " (Then he moved.)", " [Then] he moved.", " 然后他走了。", "然后他走了。", " 「然后」他走了。", " それから。", " 2019 was dry.", " ¿Then?", " #Then", "” Then", "”"].map((next) => ["He lives in the U.S.", next, `He lives in the U.S. (A, 2019).${next}`]),
    ...[" ‘and’ works.", " (and works).", " — Then.", "; Then.", "” and works.", "’s laws.", " & Canada."].map((next) => ["He lives in the U.S.", next, `He lives in the U.S. (A, 2019)${next}`]),
  ])("a sentence that ends in an abbreviation keeps that stop and gets its own after the citation: %j + %j", (before, next, printed) => {
    const runs = [{ text: before }, { text: "(A, 2019)", apaCite: true as const }, ...(next ? [{ text: next.slice(0, 1) }, { text: next.slice(1), italic: true }] : [])];
    expect(placeCitations(runs, false).map((run) => run.text).join("")).toBe(printed);
  });
  it("a note's number after the citation is not the next words of the sentence", () => {
    const [cite, number] = [{ text: "(A, 2019)", apaCite: true as const }, { text: "1", superscript: true, footnote: 1 }];
    const print = (...after: { text: string }[]) => placeCitations([{ text: "in the U.S." }, cite, number, ...after], false).map((run) => run.text).join("");
    expect(print({ text: " Then" })).toBe("in the U.S. (A, 2019).1 Then");
    expect(print()).toBe("in the U.S. (A, 2019).1");
    expect(print({ text: " and" })).toBe("in the U.S. (A, 2019)1 and");
  });
  it("an abbreviation in italics keeps the plain full stop behind it", () => {
    const cite = { text: "(A, 2019)", apaCite: true as const };
    const print = (...before: Parameters<typeof placeCitations>[0]) => placeCitations([...before, cite, { text: " Then" }], false).map((run) => run.text).join("");
    expect(print({ text: "Smith " }, { text: "et al", italic: true }, { text: "." })).toBe("Smith et al. (A, 2019). Then");
    expect(print({ text: "Smith " }, { text: "et", bold: true }, { text: " al." })).toBe("Smith et al. (A, 2019). Then");
    expect(print({ text: "He " }, { text: "left", italic: true }, { text: "." })).toBe("He left (A, 2019). Then");
    // Read no further back than a line break.
    expect(print({ text: "et al" }, { text: "", lineBreak: true }, { text: "." })).toBe("et al (A, 2019). Then");
  });
});
