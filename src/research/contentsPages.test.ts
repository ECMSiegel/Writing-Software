import { describe, expect, it } from "vitest";
import type { Project } from "../model";
import type { ContentsItem } from "../organization/contents";
import { headingPages, pageIndexOf, pageRuns } from "./contentsPages";

// A page 100 px tall with 10 px between sheets.
const geometry = { height: 100, gap: 10 };

const words = (text: string) => ({ nodeType: 3, textContent: text, childNodes: [] });
const element = (childNodes: unknown[], attributes: Record<string, string> = {}) => ({
  nodeType: 1,
  childNodes,
  getAttribute: (name: string) => attributes[name] ?? null,
});
const head = (top: number, childNodes: unknown[], cell = false) => ({
  ...element(childNodes),
  closest: () => (cell ? {} : null),
  getBoundingClientRect: () => ({ top: 50 + top, width: 0 }),
});
const sheet = (pages: number, heads: unknown[]) => ({
  pages,
  surface: {
    offsetWidth: 0,
    getBoundingClientRect: () => ({ top: 50, width: 0 }),
    querySelectorAll: () => heads,
  } as unknown as HTMLElement,
});
const item = (entryId: string, ordinal: number): ContentsItem => ({ entryId, ordinal, level: 1, text: "" });

describe("pageIndexOf", () => {
  it("counts the gap between pages", () => {
    expect([0, 99, 110, 220, 40 * 110].map((top) => pageIndexOf(top, geometry))).toEqual([0, 0, 1, 2, 40]);
  });
  it("puts a heading a hair above its page's first line on that page", () => {
    expect(pageIndexOf(330 - 0.02, geometry)).toBe(3);
  });
});

describe("headingPages", () => {
  const items = [item("a", 0), item("a", 1), item("b", 0)];
  const heads = [head(0, [words("One")]), head(115, [words("Two")])];

  it("numbers each heading by its page, counting on from one sheet to the next", () => {
    const found = headingPages([sheet(3, heads), sheet(1, [head(0, [words("Three")])])], items, geometry);
    expect([...found!]).toEqual([["a:0", 0], ["a:1", 1], ["b:0", 3]]);
  });
  it("leaves out a heading that holds only a note, and one in a table", () => {
    const note = element([words("1")], { "data-footnote-id": "n" });
    const found = headingPages(
      [sheet(1, [head(0, [note]), ...heads, head(0, [words("In a cell")], true), head(230, [words("Three"), note])])],
      items,
      geometry,
    );
    expect([...found!]).toEqual([["a:0", 0], ["a:1", 1], ["b:0", 2]]);
  });
  it("answers nothing when the sheet's headings are not the listed ones", () => {
    expect(headingPages([sheet(1, heads)], items, geometry)).toBeNull();
  });
});

describe("pageRuns", () => {
  const text = (value: string) => ({ type: "paragraph", content: [{ type: "text", text: value }] });
  const entry = (id: string, ...content: unknown[]) => ({ id, kind: "section", content: { type: "doc", content } });
  const runs = (settings: object, titlePage: boolean, ...entries: ReturnType<typeof entry>[]) =>
    pageRuns({ entries, order: entries.map((e) => e.id), documentSettings: settings } as unknown as Project, titlePage)
      .runs.map((run) => run.map((node) => node.content![0].text));

  it("lets sections run on, and starts a page at each page break", () => {
    expect(runs({}, false, entry("a", text("1"), { type: "pageBreak" }, text("2")), entry("b", text("3")))).toEqual([["1"], ["2", "3"]]);
    expect(runs({}, false, entry("a", text("1"), { type: "pageBreak" }, { type: "pageBreak" }, text("2")))).toEqual([["1"], [], ["2"]]);
  });
  it("gives a title page its own page", () => {
    expect(runs({}, true, entry("a", text("Title")), entry("b", text("Body")))).toEqual([["Title"], ["Body"]]);
  });
  it("starts the body on a new page, once", () => {
    expect(runs({ frontMatterEnd: "b" }, false, entry("a", text("1")), entry("b", text("2")))).toEqual([["1"], ["2"]]);
    expect(runs({ frontMatterEnd: "b" }, true, entry("a", text("Title")), entry("b", text("Body")))).toEqual([["Title"], ["Body"]]);
    expect(runs({ frontMatterEnd: "a" }, false, entry("a", text("1")))).toEqual([["1"]]);
  });
  it("adds no empty page for a section's own break where the page is new already, as the files do", () => {
    const own = { type: "pageBreak" };
    expect(runs({ frontMatterEnd: "b" }, false, entry("a", text("1")), entry("b", own, text("2")))).toEqual([["1"], ["2"]]);
    expect(runs({}, true, entry("a", text("Title")), entry("b", own, text("Body")))).toEqual([["Title"], ["Body"]]);
    expect(runs({}, true, entry("a", text("Title"), own), entry("b", text("Body")))).toEqual([["Title"], ["Body"]]);
    // The first section's own break, and a second one in a row, do leave an empty page there.
    expect(runs({}, false, entry("a", own, text("1")))).toEqual([[], ["1"]]);
    expect(runs({}, true, entry("a", text("Title")), entry("b", own, own, text("Body")))).toEqual([["Title"], [], ["Body"]]);
  });
});
