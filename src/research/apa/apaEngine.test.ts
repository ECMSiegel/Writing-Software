import { describe, expect, it } from "vitest";
import type { CitationPart } from "../chicago/types";
import type { Source } from "../types";
import { formatApa } from "./apaEngine";
import type { ApaCite, ApaInput } from "./types";

// Expected text below comes from R1 (library guides, not the APA manual) and is unverified (master Decision 18).
const J = "Journal of Coastal Ecology Notes";
const md = (parts: CitationPart[] | undefined) => parts?.map((p) => (p.italic ? `*${p.text}*` : p.text)).join("");
const cite = (sourceId: string, locator = "", narrative = false): ApaCite => ({ sourceId, locator, narrative });
const journal = (id: string, o: Partial<Source> = {}): Source => ({ id, kind: "journal", title: "T", authors: [], journal: J, ...o });
const book = (id: string, o: Partial<Source> = {}): Source => ({ id, kind: "book", title: "T", authors: [], publisher: "P", ...o });
const input = (sources: Source[], over: Partial<ApaInput> = {}): ApaInput => ({
  sources,
  listIds: sources.map((s) => s.id),
  clusters: [],
  noteCites: [],
  ...over,
});
const one = (sources: Source[], c: ApaCite) => formatApa(input(sources, { clusters: [{ ids: ["m"], cites: [c] }] }));

const okafor = journal("ok", {
  authors: ["Tunde Okafor"], year: "2019", title: "Tidal pools as nurseries for juvenile crabs",
  volume: "14", issue: "2", pages: "101-118", doi: "10.5555/jcen.2019.0142",
});
const okaforLindqvist = journal("ol", {
  authors: ["Tunde Okafor", "Saga Lindqvist"], year: "2020", title: "Hermit crabs and shell supply", volume: "15", issue: "1", pages: "5-19",
});
const brandtJournal = journal("bj", {
  authors: ["Mira Brandt"], year: "2018", title: "Salt marsh grasses and wave damping", journal: "Marsh Notes", volume: "3", issue: "1", pages: "1-12",
});
const brandtBook = book("bb", { authors: ["Mira Brandt"], year: "2018", title: "A field guide to wave damping", publisher: "Tern Press" });

describe("formatApa: in-text citations", () => {
  it("fixture 1: parenthetical with a page", () => {
    const r = one([okafor], cite("ok", "104"));
    expect(md(r.inText.m)).toBe("(Okafor, 2019, p. 104)");
    expect(r.failed).toBeUndefined();
  });
  it("a locator the writer typed as 'pp. 4-6' and a paragraph both print as the style says", () => {
    expect(md(one([okafor], cite("ok", "4-6")).inText.m)).toBe("(Okafor, 2019, pp. 4–6)");
    expect(md(one([okafor], cite("ok", "para 4")).inText.m)).toBe("(Okafor, 2019, para. 4)");
    expect(md(one([okafor], { ...cite("ok", "3"), locatorLabel: "chapter" }).inText.m)).toBe("(Okafor, 2019, Chapter 3)");
  });
  it("fixture 2: narrative of two authors", () => {
    expect(md(one([okaforLindqvist], cite("ol", "", true)).inText.m)).toBe("Okafor and Lindqvist (2020)");
  });
  it("a narrative citation with a page keeps the page inside the brackets", () => {
    expect(md(one([okafor], cite("ok", "104", true)).inText.m)).toBe("Okafor (2019, p. 104)");
  });
  it("narrative text of a title that stands for the author keeps italics and quotation marks", () => {
    const beekeeping = book("be", { title: "Handbook of rural beekeeping", year: "2015", publisher: "Hillcrest Press" });
    expect(md(one([beekeeping], cite("be", "", true)).inText.m)).toBe("*Handbook of Rural Beekeeping* (2015)");
    const birds = { id: "bi", kind: "newspaper", title: "Winter feeding of backyard birds", authors: [], container: "Harbor Ledger", publishedDate: "2017-12-04" } as Source;
    expect(md(one([birds], cite("bi", "", true)).inText.m)).toBe("“Winter Feeding of Backyard Birds” (2017)");
  });
  it("fixture 10: year suffixes follow the reference list", () => {
    const r = formatApa(input([brandtJournal, brandtBook], {
      clusters: [
        { ids: ["a"], cites: [cite("bj")] },
        { ids: ["b"], cites: [cite("bb")] },
        { ids: ["c", "d"], cites: [cite("bb"), cite("bj")] },
      ],
    }));
    expect(md(r.inText.a)).toBe("(Brandt, 2018b)");
    expect(md(r.inText.b)).toBe("(Brandt, 2018a)");
    expect(md(r.inText.c)).toBe("(Brandt, 2018a, 2018b)");
    expect(r.inText.d).toEqual([]);
    expect(r.references.map((e) => e.text.slice(0, 22))).toEqual(["Brandt, M. (2018a). A ", "Brandt, M. (2018b). Sa"]);
  });
  it("fixture 12: one cluster is ordered by the reference list whatever order it was typed in", () => {
    const sources = [brandtJournal, brandtBook, okafor, okaforLindqvist];
    const expected = "(Brandt, 2018a, 2018b; Okafor, 2019; Okafor & Lindqvist, 2020)";
    const typed = formatApa(input(sources, { clusters: [{ ids: ["x"], cites: [cite("ol"), cite("ok"), cite("bj"), cite("bb")] }] }));
    const reversed = formatApa(input(sources, { clusters: [{ ids: ["x"], cites: [cite("bb"), cite("bj"), cite("ol"), cite("ok")] }] }));
    expect(md(typed.inText.x)).toBe(expected);
    expect(md(reversed.inText.x)).toBe(expected);
  });
  it("the first mark of a cluster holds the text, the others hold nothing", () => {
    const r = formatApa(input([okafor, okaforLindqvist], { clusters: [{ ids: ["m1", "m2", "m3"], cites: [cite("ok"), cite("ol")] }] }));
    expect(md(r.inText.m1)).toBe("(Okafor, 2019; Okafor & Lindqvist, 2020)");
    expect(r.inText.m2).toEqual([]);
    expect(r.inText.m3).toEqual([]);
  });
  it("fixture 25: an unpublished interview is cited as a personal communication", () => {
    const interview: Source = { id: "iv", kind: "interview", title: "Interview", authors: ["Lena Voss"], publishedDate: "2020-10-05", unpublished: true };
    expect(md(one([interview], cite("iv")).inText.m)).toBe("(L. Voss, personal communication, October 5, 2020)");
    expect(md(one([interview], cite("iv", "", true)).inText.m)).toBe("L. Voss (personal communication, October 5, 2020)");
  });
  it("a source with several authors and the same surname gets initials when needed", () => {
    const a = journal("ar", { authors: ["Ana Rivera"], year: "2018", title: "Alpha study" });
    const b = journal("mr", { authors: ["Marco Rivera"], year: "2019", title: "Beta study" });
    const r = formatApa(input([a, b], { clusters: [{ ids: ["x"], cites: [cite("ar")] }, { ids: ["y"], cites: [cite("mr")] }] }));
    expect(md(r.inText.x)).toBe("(A. Rivera, 2018)");
    expect(md(r.inText.y)).toBe("(M. Rivera, 2019)");
  });
  it("a cluster with no marks or no citations gives nothing", () => {
    const r = formatApa(input([okafor], { clusters: [{ ids: [], cites: [cite("ok")] }, { ids: ["z"], cites: [] }] }));
    expect(r.inText).toEqual({});
  });
});

describe("formatApa: notes", () => {
  it("a note with text and a source gets its parenthetical (never narrative)", () => {
    const r = formatApa(input([okafor], { noteCites: [{ id: "n1", cite: cite("ok", "4", true) }] }));
    expect(md(r.inNote.n1)).toBe("(Okafor, 2019, p. 4)");
  });
});

describe("formatApa: reference list", () => {
  it("fixture 1: a journal article, italic runs kept", () => {
    const r = one([okafor], cite("ok"));
    expect(r.references).toHaveLength(1);
    expect(r.references[0].id).toBe("ok");
    expect(md(r.references[0].parts)).toBe(
      "Okafor, T. (2019). Tidal pools as nurseries for juvenile crabs. *Journal of Coastal Ecology Notes*, *14*(2), 101–118. https://doi.org/10.5555/jcen.2019.0142",
    );
    expect(r.references[0].text).toBe(
      "Okafor, T. (2019). Tidal pools as nurseries for juvenile crabs. Journal of Coastal Ecology Notes, 14(2), 101–118. https://doi.org/10.5555/jcen.2019.0142",
    );
  });
  it("fixture 9: a page with no date has no dangling 'Retrieved'", () => {
    const page: Source = { id: "w", kind: "website", title: "Repairing dry stone walls", authors: ["Ingrid Brandt"], website: "Cairn Hobby Guides", url: "https://example.org/walls" };
    expect(md(one([page], cite("w")).references[0].parts)).toBe("Brandt, I. (n.d.). *Repairing dry stone walls*. Cairn Hobby Guides. https://example.org/walls");
    const withDate = formatApa(input([{ ...page, accessed: "2026-10-16" }]));
    expect(withDate.references[0].text).not.toContain("Retrieved");
  });
  it("fixture 30: a page that changes over time keeps its retrieval date", () => {
    const frost: Source = {
      id: "f", kind: "website", title: "Current frost dates by region", authors: [], creators: [{ role: "author", literal: "Weather Watchers Network" }],
      accessed: "2023-08-03", url: "https://example.org/frost", changesOverTime: true,
    };
    expect(md(formatApa(input([frost])).references[0].parts)).toBe(
      "Weather Watchers Network. (n.d.). *Current frost dates by region*. Retrieved August 3, 2023, from https://example.org/frost",
    );
  });
  it("fixture 39: author order, no-date, then title-led entries without their article", () => {
    const t = (id: string, authors: string[], year: string, title: string) => book(id, { authors, year, title });
    const sources = [
      t("a", ["Tunde Okafor", "Saga Lindqvist"], "2020", "One"),
      t("b", ["Tunde Okafor"], "2019", "Two"),
      t("c", ["Paolo Castellano"], "2016", "Three"),
      t("d", [], "2012", "The tide book"),
      t("e", ["Tunde Okafor"], "", "Four"),
      t("f", ["Tunde Okafor"], "2017", "Five"),
    ];
    expect(formatApa(input(sources)).references.map((e) => e.text.slice(0, 26))).toEqual([
      "Castellano, P. (2016). Thr",
      "Okafor, T. (n.d.). Four. P",
      "Okafor, T. (2017). Five. P",
      "Okafor, T. (2019). Two. P.",
      "Okafor, T., & Lindqvist, S",
      "The tide book. (2012). P.",
    ]);
  });
  it("an entry that starts with a title sorts without its leading article", () => {
    const t = (id: string, title: string) => book(id, { title, year: "2020" });
    const sources = [t("z", "Zebra grass"), t("a", "The apple wall"), t("m", "Moss beds"), t("o", "An orange grove")];
    expect(formatApa(input(sources)).references.map((e) => e.id)).toEqual(["a", "m", "o", "z"]);
    const mixed = [...sources, book("c", { authors: ["Ingrid Brandt"], year: "2020", title: "Cairns" })];
    expect(formatApa(input(mixed)).references.map((e) => e.id)).toEqual(["a", "c", "m", "o", "z"]);
  });
  it("only sources in listIds get an entry, but all sources count for the year letters", () => {
    const r = formatApa(input([brandtJournal, brandtBook], { listIds: ["bb"], clusters: [{ ids: ["m"], cites: [cite("bb")] }] }));
    expect(r.references.map((e) => e.id)).toEqual(["bb"]);
    expect(md(r.inText.m)).toBe("(Brandt, 2018a)");
    expect(r.references[0].text.startsWith("Brandt, M. (2018a).")).toBe(true);
  });
  it("fixture 28: kind 'other' has an engine citation and a placeholder reference entry", () => {
    const odd: Source = { id: "o", kind: "other", title: "Odd thing", authors: ["Zed Ames"], year: "2011" };
    const r = one([odd], cite("o"));
    expect(md(r.inText.m)).toBe("(Ames, 2011)");
    expect(r.references).toEqual([
      { id: "o", parts: [{ text: "[Manual reference entry required: Odd thing]" }], text: "[Manual reference entry required: Odd thing]" },
    ]);
  });
  it("kind 'other' with a manual bibliography entry shows that entry", () => {
    const odd: Source = { id: "o", kind: "other", title: "Odd thing", authors: ["Zed Ames"], year: "2011", manualBibliography: "Ames, Z. (2011). Odd thing. Somewhere." };
    expect(formatApa(input([odd])).references[0].text).toBe("Ames, Z. (2011). Odd thing. Somewhere.");
  });
  it("the manual entry is not used for any other kind", () => {
    const b = book("b", { authors: ["Zed Ames"], year: "2011", title: "Odd thing", manualBibliography: "MANUAL" });
    expect(formatApa(input([b])).references[0].text).toBe("Ames, Z. (2011). Odd thing. P.");
  });
  it("fixture 25: an unpublished interview has no reference entry, and the entries after it still line up", () => {
    const interview: Source = { id: "iv", kind: "interview", title: "Interview", authors: ["Lena Voss"], publishedDate: "2020-10-05", unpublished: true };
    const a = book("a", { authors: ["Ames Ames"], year: "2010", title: "First" });
    const z = book("z", { authors: ["Zed Zed"], year: "2012", title: "Last" });
    const r = formatApa(input([z, interview, a]));
    expect(r.references.map((e) => e.id)).toEqual(["a", "z"]);
    expect(r.references.map((e) => e.text.slice(0, 18))).toEqual(["Ames, A. (2010). F", "Zed, Z. (2012). La"]);
  });
  it("no sources gives an empty list", () => {
    const r = formatApa(input([]));
    expect(r.references).toEqual([]);
    expect(r.inText).toEqual({});
    expect(r.failed).toBeUndefined();
  });
});

describe("formatApa: the whole call", () => {
  it("key is the key of the input", () => {
    const i = input([okafor]);
    expect(formatApa(i).key).toBe(JSON.stringify(i));
  });
  it("the same input twice gives the same result (the style is parsed once and reused)", () => {
    const i = input([okafor, okaforLindqvist], { clusters: [{ ids: ["m"], cites: [cite("ok", "4")] }] });
    expect(formatApa(i)).toEqual(formatApa(i));
  });
  it("an engine exception comes back as failed with the message and empty maps", () => {
    const broken = { ...input([okafor]), sources: undefined } as unknown as ApaInput;
    const r = formatApa(broken);
    expect(r.failed).toMatch(/\S/);
    expect(r.inText).toEqual({});
    expect(r.inNote).toEqual({});
    expect(r.references).toEqual([]);
    expect(r.key).toBe(JSON.stringify(broken));
  });
  it("a citation whose source is not in the input is skipped; the rest is formatted", () => {
    const r = formatApa(input([okafor], {
      clusters: [{ ids: ["gone"], cites: [cite("missing")] }, { ids: ["a", "b"], cites: [cite("missing"), cite("ok")] }],
      noteCites: [{ id: "n", cite: cite("missing") }],
    }));
    expect(r.failed).toBeUndefined();
    expect(r.inText.gone).toBeUndefined();
    expect(md(r.inText.a)).toBe("(Okafor, 2019)");
    expect(r.inText.b).toEqual([]);
    expect(r.inNote.n).toBeUndefined();
  });
});
