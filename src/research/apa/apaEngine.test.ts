import { describe, expect, it } from "vitest";
import type { CitationPart } from "../chicago/types";
import type { Source } from "../types";
import { formatApa } from "./apaEngine";
import type { ApaCite, ApaInput } from "./types";

// Expected text comes from library guides, not the APA manual, and is unverified.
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
  it("a locator label the writer chose is used", () => {
    expect(md(one([okafor], { ...cite("ok", "3"), locatorLabel: "chapter" }).inText.m)).toBe("(Okafor, 2019, Chapter 3)");
  });
  it("the first mark of a cluster holds the text, the others hold nothing", () => {
    const r = formatApa(input([okafor, okaforLindqvist], { clusters: [{ ids: ["m1", "m2", "m3"], cites: [cite("ok"), cite("ol")] }] }));
    expect(md(r.inText.m1)).toBe("(Okafor, 2019; Okafor & Lindqvist, 2020)");
    expect(r.inText.m2).toEqual([]);
    expect(r.inText.m3).toEqual([]);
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
  it("fixture 9: a page with no date has no dangling 'Retrieved'", () => {
    const page: Source = { id: "w", kind: "website", title: "Repairing dry stone walls", authors: ["Ingrid Brandt"], website: "Cairn Hobby Guides", url: "https://example.org/walls" };
    const withDate = formatApa(input([{ ...page, accessed: "2026-10-16" }]));
    expect(withDate.references[0].text).not.toContain("Retrieved");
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

describe("sources that an earlier version saved", () => {
  // 0.7.0 kept what Crossref answered as it stood, with "&amp;" in it, and printed it right.
  it("prints a saved character code as its character", () => {
    const source = journal("old", { title: "Law &amp; order", journal: "Arts &amp; Humanities", authors: ["Tom O&apos;Neil"], year: "2020" });
    const made = one([source], cite("old"));
    expect(md(made.inText.m)).toBe("(O'Neil, 2020)");
    expect(made.references[0].text).toBe("O'Neil, T. (2020). Law & order. Arts & Humanities.");
  });
});

// APA 7 8.9: an interview the reader cannot get at is cited in the text only. The bundled style decides it by what can
// be got at (publisher, address, programme and the like), so every entry must be told apart by its own id.
describe("formatApa: interviews", () => {
  const talk = (id: string, author: string, o: Partial<Source> = {}): Source =>
    ({ id, kind: "interview", title: `Talk with ${author}`, authors: [author], publishedDate: "2022-03-04", ...o });
  const lee = book("lee", { authors: ["Amy Lee"], year: "2019", title: "Ice", publisher: "Press" });
  const texts = (r: ReturnType<typeof formatApa>) => r.references.map((entry) => [entry.id, entry.text]);
  const run = (sources: Source[]) => formatApa(input(sources, {
    clusters: sources.map((s) => ({ ids: [`m-${s.id}`], cites: [cite(s.id)] })),
  }));

  for (const [name, left] of Object.entries({
    publisher: { publisher: "Press" }, address: { url: "https://example.org/x" }, programme: { container: "Show" },
    doi: { doi: "10.5555/x" }, archive: { archive: "Box" }, number: { episode: "4" },
  } satisfies Record<string, Partial<Source>>)) {
    it(`an unpublished interview with a ${name} left in it is cited in the text and never listed`, () => {
      const r = run([talk("fox", "Bob Fox", { unpublished: true, ...left }), lee]);
      expect(r.failed).toBeUndefined();
      expect(md(r.inText["m-fox"])).toBe("(B. Fox, personal communication, March 4, 2022)");
      expect(texts(r)).toEqual([["lee", "Lee, A. (2019). Ice. Press."]]);
    });
  }
  it("a published interview with nothing to get it by does not stop the others, and nothing takes its place", () => {
    const r = run([lee, talk("bare", "Bob Fox")]);
    expect(r.failed).toBeUndefined();
    expect(md(r.inText["m-bare"])).toBe("(B. Fox, personal communication, March 4, 2022)");
    expect(texts(r)).toEqual([["lee", "Lee, A. (2019). Ice. Press."]]);
  });
  it("each entry goes with its own source when one interview is listed and two are not", () => {
    const r = run([talk("bare", "Amy Ames"), talk("own", "Bob Fox", { unpublished: true, publisher: "Press" }), talk("out", "Cy Zed", { publisher: "Wire" }), lee]);
    expect(r.failed).toBeUndefined();
    expect(texts(r)).toEqual([["lee", "Lee, A. (2019). Ice. Press."], ["out", "Zed, C. (2022, March 4). Talk with Cy Zed [Interview]. Wire."]]);
  });
});

describe("formatApa: a video entered by hand", () => {
  it("is dated by its Date box, in the text and in the reference", () => {
    const video: Source = { id: "v", kind: "media", medium: "video", title: "Ice", authors: ["Amy Lee"], eventDate: "2022-03-04", container: "YouTube", url: "https://example.org/ice" };
    const r = one([video], cite("v", "3:12"));
    expect(md(r.inText.m)).toBe("(Lee, 2022, 3:12)");
    expect(r.references[0].text).toContain("Lee, A. (2022, March 4). Ice [Video].");
  });
});

describe("formatApa: a range of years", () => {
  const set = (id: string, year: string) => book(id, { authors: ["Amy Lee"], title: `Set ${id}`, year });
  it("prints both years in the text, narrative and reference", () => {
    const r = formatApa(input([set("s", "2019–2022")], { clusters: [{ ids: ["p"], cites: [cite("s")] }, { ids: ["n"], cites: [cite("s", "", true)] }] }));
    expect(md(r.inText.p)).toBe("(Lee, 2019–2022)");
    expect(md(r.inText.n)).toBe("Lee (2019–2022)");
    expect(r.references[0].text).toBe("Lee, A. (2019–2022). Set s. P.");
  });
  it("tells two sets of the same years apart, and reads a hyphen as the same range", () => {
    const r = formatApa(input([set("a", "2019–2022"), set("b", "2019-2022"), set("c", "2019")], {
      clusters: [{ ids: ["n"], cites: [cite("b", "", true)] }],
    }));
    expect(r.references.map((entry) => entry.text)).toEqual(["Lee, A. (2019). Set c. P.", "Lee, A. (2019–2022a). Set a. P.", "Lee, A. (2019–2022b). Set b. P."]);
    expect(md(r.inText.n)).toBe("Lee (2019–2022b)");
  });
});

it("formatApa: a page labelled P12 is cited as page P12", () => {
  expect(md(one([okafor], cite("ok", "P12")).inText.m)).toBe("(Okafor, 2019, p. P12)");
});
