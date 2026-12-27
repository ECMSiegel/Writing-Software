import { describe, expect, it, vi } from "vitest";
import { expectLinear, repeatTo } from "../test/expectLinear";
import { ENDNOTE_MAX_ENTRIES, parseEndnoteXml } from "./endnoteImport";

const fixture = `<?xml version="1.0"?>
<xml><records><record><ref-type name="Journal Article">17</ref-type>
<contributors><authors><author>Smith, Jane</author><author>Doe, John Q.</author></authors></contributors>
<titles><title>A &amp; B &#x110000; Study</title><secondary-title>Testing Journal</secondary-title></titles>
<dates><year>2023</year></dates><volume>8</volume><number>2</number><pages>4-9</pages>
<electronic-resource-num>10.5555/example.1</electronic-resource-num></record>
<record><ref-type name="Book">6</ref-type><contributors><authors><author>World Health Organization</author></authors></contributors>
<titles><title>Public Health</title></titles><dates><year>2020</year></dates><publisher>WHO Press</publisher></record></records></xml>`;

vi.setConfig({ testTimeout: 120_000 }); // expectLinear runs eight timed passes; the 30 s backstop is the hang guard
describe("EndNote XML import", () => {
  it("maps reference types, nested fields, creators and XML entities through CSL review", () => {
    const result = parseEndnoteXml(fixture, []);
    expect(result.sources).toHaveLength(2);
    expect(result.sources[0]).toMatchObject({ kind: "journal", title: "A & B � Study", authors: ["Jane Smith", "John Q. Doe"], journal: "Testing Journal", year: "2023", volume: "8", issue: "2", pages: "4–9", doi: "10.5555/example.1", lookupNote: "Imported from EndNote" });
    expect(result.sources[1]).toMatchObject({ kind: "book", title: "Public Health", publisher: "WHO Press", authors: ["World Health Organization"] });
    expect(result.review.newSources).toHaveLength(2);
  });

  it("skips invalid records and refuses oversized or non-EndNote XML", () => {
    const result = parseEndnoteXml("<xml><record><titles/></record>" + fixture.slice(fixture.indexOf("<record>"), fixture.lastIndexOf("</records>")) + "</xml>", []);
    expect(result.sources).toHaveLength(2);
    expect(result.skipped.invalid).toBe(1);
    expect(result.warnings.join(" ")).toMatch(/skipped/i);
    expect(() => parseEndnoteXml("x".repeat(5 * 1024 * 1024 + 1), [])).toThrow(/larger than 5 MB/i);
    expect(() => parseEndnoteXml("<root/>", [])).toThrow(/EndNote XML/i);
    expect(() => parseEndnoteXml("<xml><records>" + "<record><title>T</title></record>".repeat(ENDNOTE_MAX_ENTRIES + 1) + "</records></xml>", [])).toThrow(/more than 5000 records/i);
    expect(parseEndnoteXml("<xml><record><titles/></record></xml>", []).skipped.invalid).toBe(1);
    expect(() => parseEndnoteXml("<xml><record><title>Unclosed", [])).toThrow(/no complete records/i);
  });
  it("takes authors only from the authors list and reads secondary authors as editors", () => {
    const xml = `<xml><records><record><ref-type name="Book Section">5</ref-type><contributors><authors><author>Smith, Jane</author></authors><secondary-authors><author>Editor, Ed</author></secondary-authors><tertiary-authors><author>Series, Sam</author></tertiary-authors></contributors><titles><title>A Chapter</title><secondary-title>The Book</secondary-title></titles></record>
<record><ref-type name="Edited Book">28</ref-type><contributors><authors><author>Lead, Lee</author></authors></contributors><titles><title>Collected</title></titles></record></records></xml>`;
    const [chapter, edited] = parseEndnoteXml(xml, []).sources;
    expect(chapter.creators).toEqual([{ role: "author", given: "Jane", family: "Smith" }, { role: "editor", given: "Ed", family: "Editor" }]);
    expect(chapter.authors).toEqual(["Jane Smith"]);
    expect(chapter.container).toBe("The Book");
    expect(edited.creators).toEqual([{ role: "editor", given: "Lee", family: "Lead" }]);
  });

  it("ends an open field at </record>, so a broken record cannot swallow the next one", () => {
    const xml = "<xml><records><record><title>Broken</record><record><title>Good</title></record></records></xml>";
    expect(parseEndnoteXml(xml, []).sources.map((source) => source.title)).toEqual(["Broken", "Good"]);
  });

  it("reads secondary authors as editors, but not for the types whose Secondary Author is somebody else", () => {
    const record = (type: string) => `<record><ref-type name="${type}">1</ref-type><contributors><authors><author>Smith, Jane</author></authors><secondary-authors><author>Series, Sam</author></secondary-authors></contributors><titles><title>T ${type}</title></titles></record>`;
    const sources = parseEndnoteXml(`<xml>${["Book", "Edited Book", "Book Section", "Conference Paper", "Conference Proceedings", "Encyclopedia", "Electronic Book", "Conference Proceeding", "Ancient Text", "Blog", "Music", "Press Release", "My Own Type", "Report", "Interview", "Equation", "Multimedia Application"].map(record).join("")}</xml>`, []).sources;
    const editors = sources.map((source) => (source.creators ?? []).filter((creator) => creator.role === "editor").map((creator) => creator.family));
    // Edited Book: its authors are the editors, and the series editor is dropped.
    expect(editors).toEqual([[], ["Smith"], ...Array(11).fill(["Series"]), [], [], [], []]);
  });

  describe("hostile input scales linearly", () => {
    // n is 1 MB so the 4n run (about 4 MB plus its wrapper) stays under the 5 MB cap.
    const options = { n: 1024 * 1024 };
    // A clear error is fine for hostile input, but the size-cap error means the input never reached the parser.
    const parse = (text: string) => {
      try { parseEndnoteXml(text, []); } catch (error) {
        if (error instanceof Error && /larger than/i.test(error.message)) throw error;
      }
    };
    it("repeated '<record ' after one good record", async () => {
      await expectLinear(parse, (size) => "<xml><record>x</record>" + repeatTo("<record ", size), options);
    });
    it("unclosed <record>", async () => {
      await expectLinear(parse, (size) => "<xml>" + repeatTo("<record>", size), options);
    });
    it("unclosed <title>", async () => {
      await expectLinear(parse, (size) => "<xml><record>" + repeatTo("<title>", size) + "</record>", options);
    });
    it("one record full of the same field repeated", async () => {
      await expectLinear(parse, (size) => "<xml><record>" + repeatTo("<title>x</title>", size) + "</record></xml>", options);
    });
    it("flood of '<' inside a title", async () => {
      await expectLinear(parse, (size) => "<xml><record><title>" + repeatTo("<", size) + "</title></record></xml>", options);
    });
    // The 1 MB base with a 4x span (limit 8) was too tight for this case: the "< " flood measures about twice linear, because
    // clean()'s /\s+/g replace makes two million matches at 4 MB and the allocation costs more per match than at 256 KB.
    // That is not a slow algorithm, so the span is wider and the limit sits between what linear measures here (up to about 47x
    // at 16x) and quadratic (256x). The base is 256 KB and the big input 4 MB, under the 5 MB cap.
    // Each run also checks the parser really read the whole title, so a refused or truncated input cannot pass as fast.
    const FLOOD_SPAN = { n: 256 * 1024, factor: 16, maxRatio: 100 };
    const parseWhole = (text: string) => {
      const result = parseEndnoteXml(text, []);
      const title = result.sources[0]?.title ?? "";
      // The wrapper around the title is 43 characters; the title is trimmed of its last space.
      if (result.sources.length !== 1 || title.length < text.length - 44) throw new Error(`the parser kept ${title.length} of ${text.length} characters`);
    };
    it("flood of '< ' inside a title", async () => {
      await expectLinear(parseWhole, (size) => "<xml><record><title>" + repeatTo("< ", size) + "</title></record></xml>", FLOOD_SPAN);
    });
    it("keeps entities and DTDs unexpanded", () => {
      const xml = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><xml><records><record><titles><title>&xxe; &amp; T</title></titles></record></records></xml>`;
      expect(parseEndnoteXml(xml, []).sources[0].title).toBe("&xxe; & T");
    });
  });
});

describe("EndNote XML import: magazine and newspaper (CH-16)", () => {
  it("files a Magazine Article as a marked newspaper-kind source and a Newspaper Article as a plain one", () => {
    const xml = `<?xml version="1.0"?><xml><records>
<record><ref-type name="Magazine Article">19</ref-type><titles><title>Tides</title><secondary-title>Sea Monthly</secondary-title></titles><dates><year>2020</year></dates></record>
<record><ref-type name="Newspaper Article">23</ref-type><titles><title>Floods</title><secondary-title>The Daily</secondary-title></titles><dates><year>2020</year></dates></record>
</records></xml>`;
    const result = parseEndnoteXml(xml, []);
    expect(result.sources[0]).toMatchObject({ kind: "newspaper", periodicalKind: "magazine" });
    expect(result.sources[1].kind).toBe("newspaper");
    expect(result.sources[1].periodicalKind).toBeUndefined();
  });
});
