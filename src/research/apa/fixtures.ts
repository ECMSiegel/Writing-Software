// Expected text from library guides, not the APA manual; unverified (master Decision 18).
// Each case says where its expected text came from. `verified: false` until a manual confirms it.
// Italic runs are written as *x*. En dashes are real (–) in page and date ranges.
import type { Source } from "../types";
import type { ApaCite } from "./types";

export type ApaCheck = { cites: ApaCite[]; expect: string };

export type ApaFixture = {
  id: number;
  title: string;
  /** Where the expected text came from (R1 section 7 row, T1 section 4, or a Defaults taken row). */
  from: string;
  verified: false;
  sources: Source[];
  /** Parenthetical citations: one cluster each, in order. */
  parens?: ApaCheck[];
  /** Narrative citations: one cluster each, in order; each holds one narrative cite. */
  narrative?: ApaCheck[];
  /** Reference entries in list order, full text. */
  refs?: string[];
  /** Reference entries in list order, checked by their first words (R1 rows written with "..."). */
  refStarts?: string[];
  /** Reference entries in list order, checked by their last words. */
  refEnds?: string[];
  /** Source ids in list order. */
  order?: string[];
  /** A recorded limit: the case must fail for it, so it runs as it.fails and names the limit here. */
  limit?: string;
  note?: string;
};

const J = "Journal of Coastal Ecology Notes";
const par = (sourceId: string, locator = ""): ApaCite => ({ sourceId, locator, narrative: false });
const nar = (sourceId: string, locator = ""): ApaCite => ({ sourceId, locator, narrative: true });
const src = (id: string, kind: Source["kind"], title: string, o: Partial<Source> = {}): Source => ({ id, kind, title, authors: [], ...o });

const okafor = src("ok", "journal", "Tidal pools as nurseries for juvenile crabs", {
  authors: ["Tunde Okafor"], year: "2019", journal: J, volume: "14", issue: "2", pages: "101-118", doi: "10.5555/jcen.2019.0142",
});
const brandtJournal = src("bj", "journal", "Salt marsh grasses and wave damping", {
  authors: ["Mira Brandt"], year: "2018", journal: "Marsh Notes", volume: "3", issue: "1", pages: "1-12",
});
const brandtBook = src("bb", "book", "A field guide to wave damping", { authors: ["Mira Brandt"], year: "2018", publisher: "Tern Press" });
const okaforLindqvist = src("ol", "journal", "Hermit crabs and shell supply", {
  authors: ["Tunde Okafor", "Saga Lindqvist"], year: "2020", journal: J, volume: "15", issue: "1", pages: "5-19",
});

export const apaFixtures: ApaFixture[] = [
  {
    id: 1, title: "journal article with DOI, page locator", from: "R1 s7 #1", verified: false,
    sources: [okafor],
    parens: [{ cites: [par("ok", "104")], expect: "(Okafor, 2019, p. 104)" }],
    narrative: [{ cites: [nar("ok")], expect: "Okafor (2019)" }],
    refs: ["Okafor, T. (2019). Tidal pools as nurseries for juvenile crabs. *Journal of Coastal Ecology Notes*, *14*(2), 101–118. https://doi.org/10.5555/jcen.2019.0142"],
  },
  {
    id: 2, title: "two authors, narrative with 'and'", from: "R1 s7 #2", verified: false,
    sources: [okaforLindqvist],
    parens: [{ cites: [par("ol")], expect: "(Okafor & Lindqvist, 2020)" }],
    narrative: [{ cites: [nar("ol")], expect: "Okafor and Lindqvist (2020)" }],
    refs: ["Okafor, T., & Lindqvist, S. (2020). Hermit crabs and shell supply. *Journal of Coastal Ecology Notes*, *15*(1), 5–19."],
  },
  {
    id: 3, title: "three authors, et al.", from: "R1 s7 #3", verified: false,
    sources: [src("j3", "journal", "Sand temperature and burrow depth", {
      authors: ["Tunde Okafor", "Saga Lindqvist", "Mira Brandt"], year: "2021", journal: J, volume: "16", issue: "4", pages: "200-215", doi: "10.5555/jcen.2021.7",
    })],
    parens: [{ cites: [par("j3")], expect: "(Okafor et al., 2021)" }],
    narrative: [{ cites: [nar("j3")], expect: "Okafor et al. (2021)" }],
    refs: ["Okafor, T., Lindqvist, S., & Brandt, M. (2021). Sand temperature and burrow depth. *Journal of Coastal Ecology Notes*, *16*(4), 200–215. https://doi.org/10.5555/jcen.2021.7"],
  },
  {
    id: 4, title: "21 authors: first 19, ellipsis, last author", from: "R1 s7 #4; Defaults taken: 21+ authors ellipsis", verified: false,
    sources: [src("ad", "journal", "Reef census methods compared", {
      creators: [
        "Adler", "Baptiste", "Cho", "Dube", "Eklund", "Faraday", "Gomez", "Haldane", "Ito", "Jansen", "Kovacs", "Laurent", "Mbeki", "Novak",
        "Ortega", "Petrov", "Quist", "Rahman", "Santos", "Tanaka", "Ueda",
      ].map((family) => ({ role: "author", family, given: `${family[0]}.` })),
      authors: [], year: "2022", journal: "Open Reef Science", volume: "8", issue: "5", articleNumber: "e0123456", doi: "10.5555/ors.8.5.123456",
    })],
    note: "R1 lists 19 names and 'Ueda'; the 20th author (Tanaka) is filled in by AP-4 because 21 authors are needed.",
    parens: [{ cites: [par("ad")], expect: "(Adler et al., 2022)" }],
    narrative: [{ cites: [nar("ad")], expect: "Adler et al. (2022)" }],
    refs: ["Adler, A., Baptiste, B., Cho, C., Dube, D., Eklund, E., Faraday, F., Gomez, G., Haldane, H., Ito, I., Jansen, J., Kovacs, K., Laurent, L., Mbeki, M., Novak, N., Ortega, O., Petrov, P., Quist, Q., Rahman, R., Santos, S., … Ueda, U. (2022). Reef census methods compared. *Open Reef Science*, *8*(5), Article e0123456. https://doi.org/10.5555/ors.8.5.123456"],
  },
  {
    id: 5, title: "group author with abbreviation: no abbreviation", from: "R1 s7 #5; Defaults taken: group-author abbreviation (T1 s3 limit)", verified: false,
    sources: [src("nc", "report", "Annual survey of garden ponds", {
      creators: [{ role: "author", literal: "National Council for Pond Research", organization: true, abbreviation: "NCPR" }],
      year: "2020", genre: "Report", reportNumber: "7", url: "https://example.org/survey",
    })],
    note: "R1 expects [NCPR] at first use. The engine has no group abbreviation (T1 s3), so the expectation is the Defaults row: the full name every time.",
    parens: [{ cites: [par("nc")], expect: "(National Council for Pond Research, 2020)" }],
    refs: ["National Council for Pond Research. (2020). *Annual survey of garden ponds* (Report No. 7). https://example.org/survey"],
  },
  {
    id: 6, title: "website, group author, full date", from: "R1 s7 #6", verified: false,
    sources: [src("ph", "website", "Choosing pond plants", {
      creators: [{ role: "author", literal: "Pondside Hobby Society", organization: true }],
      publishedDate: "2018-05-03", website: "Pondside Hobby Society", url: "https://example.org/plants",
    })],
    parens: [{ cites: [par("ph")], expect: "(Pondside Hobby Society, 2018)" }],
    narrative: [{ cites: [nar("ph")], expect: "Pondside Hobby Society (2018)" }],
    refs: ["Pondside Hobby Society. (2018, May 3). *Choosing pond plants*. https://example.org/plants"],
  },
  {
    id: 7, title: "book with no author: title stands in", from: "R1 s7 #7", verified: false,
    sources: [src("hb", "book", "Handbook of rural beekeeping", { year: "2015", publisher: "Hillcrest Press" })],
    parens: [{ cites: [par("hb")], expect: "(*Handbook of Rural Beekeeping*, 2015)" }],
    narrative: [{ cites: [nar("hb")], expect: "*Handbook of Rural Beekeeping* (2015)" }],
    refs: ["*Handbook of rural beekeeping*. (2015). Hillcrest Press."],
  },
  {
    id: 8, title: "newspaper with no author: title in quotes", from: "R1 s7 #8", verified: false,
    sources: [src("bi", "newspaper", "Winter feeding of backyard birds", {
      container: "Harbor Ledger", publishedDate: "2017-12-04", url: "https://example.org/birds",
    })],
    parens: [{ cites: [par("bi")], expect: "(“Winter Feeding of Backyard Birds,” 2017)" }],
    narrative: [{ cites: [nar("bi")], expect: "“Winter Feeding of Backyard Birds” (2017)" }],
    refs: ["Winter feeding of backyard birds. (2017, December 4). *Harbor Ledger*. https://example.org/birds"],
  },
  {
    id: 9, title: "website, no date: n.d., no dangling Retrieved", from: "R1 s7 #9", verified: false,
    sources: [src("wa", "website", "Repairing dry stone walls", {
      authors: ["Ingrid Brandt"], website: "Cairn Hobby Guides", url: "https://example.org/walls",
    })],
    parens: [{ cites: [par("wa")], expect: "(Brandt, n.d.)" }],
    narrative: [{ cites: [nar("wa")], expect: "Brandt (n.d.)" }],
    refs: ["Brandt, I. (n.d.). *Repairing dry stone walls*. Cairn Hobby Guides. https://example.org/walls"],
  },
  {
    id: 10, title: "same author and year: year letters follow the list", from: "R1 s7 #10", verified: false,
    sources: [brandtBook, brandtJournal],
    note: "The joint cluster is typed out of list order (bj before bb), so the list-order glue is exercised.",
    parens: [
      { cites: [par("bj")], expect: "(Brandt, 2018b)" },
      { cites: [par("bb")], expect: "(Brandt, 2018a)" },
      { cites: [par("bj"), par("bb")], expect: "(Brandt, 2018a, 2018b)" },
    ],
    narrative: [{ cites: [nar("bb")], expect: "Brandt (2018a)" }],
    refs: [
      "Brandt, M. (2018a). *A field guide to wave damping*. Tern Press.",
      "Brandt, M. (2018b). Salt marsh grasses and wave damping. *Marsh Notes*, *3*(1), 1–12.",
    ],
  },
  {
    id: 11, title: "same surname: initials in text", from: "R1 s7 #11", verified: false,
    sources: [
      src("ar", "journal", "Alpha study", { authors: ["Ana Rivera"], year: "2018", journal: J }),
      src("mr", "journal", "Beta study", { authors: ["Marco Rivera"], year: "2019", journal: J }),
    ],
    parens: [{ cites: [par("ar")], expect: "(A. Rivera, 2018)" }, { cites: [par("mr")], expect: "(M. Rivera, 2019)" }],
    narrative: [{ cites: [nar("ar")], expect: "A. Rivera (2018)" }, { cites: [nar("mr")], expect: "M. Rivera (2019)" }],
    refStarts: ["Rivera, A. (2018).", "Rivera, M. (2019)."],
  },
  {
    id: 12, title: "one cluster ordered by the list", from: "R1 s7 #12", verified: false,
    sources: [brandtJournal, brandtBook, okafor, okaforLindqvist],
    note: "The cluster is typed out of list order (bj, ok, bb, ol), so the list-order glue is exercised.",
    parens: [{
      cites: [par("bj"), par("ok"), par("bb"), par("ol")],
      expect: "(Brandt, 2018a, 2018b; Okafor, 2019; Okafor & Lindqvist, 2020)",
    }],
  },
  {
    id: 13, title: "book with edition and page locator", from: "R1 s7 #13", verified: false,
    sources: [src("cs", "book", "Principles of small-scale irrigation", {
      authors: ["Paolo Castellano"], year: "2016", edition: "3", publisher: "Fieldstone Books",
    })],
    parens: [{ cites: [par("cs", "52")], expect: "(Castellano, 2016, p. 52)" }],
    narrative: [{ cites: [nar("cs")], expect: "Castellano (2016)" }],
    refs: ["Castellano, P. (2016). *Principles of small-scale irrigation* (3rd ed.). Fieldstone Books."],
  },
  {
    id: 14, title: "book with editors only", from: "R1 s7 #14", verified: false,
    sources: [src("vo", "book", "Voices from the orchard", {
      creators: [{ role: "editor", given: "Noor", family: "Haddad" }, { role: "editor", given: "Eric", family: "Voss" }],
      year: "2014", publisher: "Lantern House",
    })],
    parens: [{ cites: [par("vo")], expect: "(Haddad & Voss, 2014)" }],
    narrative: [{ cites: [nar("vo")], expect: "Haddad and Voss (2014)" }],
    refs: ["Haddad, N., & Voss, E. (Eds.). (2014). *Voices from the orchard*. Lantern House."],
  },
  {
    id: 15, title: "translated book with original date", from: "R1 s7 #15", verified: false,
    sources: [src("hw", "book", "The house of winds", {
      creators: [
        { role: "author", given: "Elodie", family: "Marchand" },
        { role: "translator", given: "Ravi", family: "Menon" },
      ],
      year: "2008", originalDate: "1931", publisher: "Orchard Lane Press",
    })],
    parens: [{ cites: [par("hw")], expect: "(Marchand, 1931/2008)" }],
    narrative: [{ cites: [nar("hw")], expect: "Marchand (1931/2008)" }],
    refs: ["Marchand, E. (2008). *The house of winds* (R. Menon, Trans.). Orchard Lane Press. (Original work published 1931)"],
  },
  {
    id: 16, title: "chapter in an edited book, curly apostrophe", from: "R1 s7 #16; Defaults taken: curly apostrophe in titles", verified: false,
    sources: [src("sf", "chapter", "Seed saving in cold climates", {
      authors: ["Ines Ferreira"],
      creators: [
        { role: "author", given: "Ines", family: "Ferreira" },
        { role: "editor", given: "Noor", family: "Haddad" },
        { role: "editor", given: "Eric", family: "Voss" },
      ],
      year: "2017", container: "The gardener's handbook", pages: "88-104", publisher: "Lantern House",
    })],
    parens: [{ cites: [par("sf")], expect: "(Ferreira, 2017)" }],
    narrative: [{ cites: [nar("sf")], expect: "Ferreira (2017)" }],
    refs: ["Ferreira, I. (2017). Seed saving in cold climates. In N. Haddad & E. Voss (Eds.), *The gardener’s handbook* (pp. 88–104). Lantern House."],
  },
  {
    id: 17, title: "chapter with edition, pages and DOI", from: "R1 s7 #17", verified: false,
    sources: [src("gb", "chapter", "Grafting basics", {
      authors: ["Ines Ferreira"],
      creators: [{ role: "author", given: "Ines", family: "Ferreira" }, { role: "editor", given: "Eric", family: "Voss" }],
      year: "2019", container: "Handbook of home orchards", edition: "2", pages: "12-30", doi: "10.5555/hho.2.12", publisher: "Lantern House",
    })],
    parens: [{ cites: [par("gb")], expect: "(Ferreira, 2019)" }],
    narrative: [{ cites: [nar("gb")], expect: "Ferreira (2019)" }],
    refs: ["Ferreira, I. (2019). Grafting basics. In E. Voss (Ed.), *Handbook of home orchards* (2nd ed., pp. 12–30). Lantern House. https://doi.org/10.5555/hho.2.12"],
  },
  {
    id: 18, title: "doctoral thesis with database", from: "R1 s7 #18", verified: false,
    sources: [src("nd", "thesis", "Soil microbes under raised beds", {
      authors: ["Yuki Nakamura"], year: "2018", genre: "Doctoral dissertation", institution: "Northfield University",
      archive: "ProQuest Dissertations and Theses Global",
    })],
    parens: [{ cites: [par("nd")], expect: "(Nakamura, 2018)" }],
    narrative: [{ cites: [nar("nd")], expect: "Nakamura (2018)" }],
    refs: ["Nakamura, Y. (2018). *Soil microbes under raised beds* [Doctoral dissertation, Northfield University]. ProQuest Dissertations and Theses Global."],
  },
  {
    id: 19, title: "master's thesis with suffix on the author", from: "R1 s7 #19", verified: false,
    sources: [src("hb2", "thesis", "Backyard bird counts in two seasons", {
      authors: ["Marcus R. Hale Jr."], year: "2020", genre: "Master's thesis", institution: "Lakeview College",
      archive: "Lakeview Digital Repository", url: "https://example.org/hale",
    })],
    parens: [{ cites: [par("hb2")], expect: "(Hale, 2020)" }],
    narrative: [{ cites: [nar("hb2")], expect: "Hale (2020)" }],
    refs: ["Hale, M. R., Jr. (2020). *Backyard bird counts in two seasons* [Master’s thesis, Lakeview College]. Lakeview Digital Repository. https://example.org/hale"],
  },
  {
    id: 20, title: "report with report number", from: "R1 s7 #20", verified: false,
    sources: [src("hr", "report", "Heat resilience in community gardens", {
      authors: ["Dana Whitlock"], year: "2021", genre: "Report", reportNumber: "21-04", publisher: "Greenway Institute", url: "https://example.org/r2104",
    })],
    parens: [{ cites: [par("hr")], expect: "(Whitlock, 2021)" }],
    narrative: [{ cites: [nar("hr")], expect: "Whitlock (2021)" }],
    refs: ["Whitlock, D. (2021). *Heat resilience in community gardens* (Report No. 21-04). Greenway Institute. https://example.org/r2104"],
  },
  {
    id: 21, title: "conference paper with a date range", from: "R1 s7 #21", verified: false,
    sources: [src("cp", "conference", "Low-cost sensors for pollinator counts", {
      authors: ["Kofi Mensah"], year: "2019", eventDate: "2019-06-12", event: "Annual Meeting of the Hobby Ecologists Society",
      eventPlace: "Riverton, OR, United States", genre: "Paper presentation",
    })],
    limit: "Source.eventDate holds one date, so the range June 12-14 cannot be typed (found by AP-4; not in T1).",
    parens: [{ cites: [par("cp")], expect: "(Mensah, 2019)" }],
    narrative: [{ cites: [nar("cp")], expect: "Mensah (2019)" }],
    refs: ["Mensah, K. (2019, June 12–14). *Low-cost sensors for pollinator counts* [Paper presentation]. Annual Meeting of the Hobby Ecologists Society, Riverton, OR, United States."],
  },
  {
    id: 22, title: "newspaper online with URL", from: "R1 s7 #22", verified: false,
    sources: [src("sc", "newspaper", "Council approves new composting rules", {
      authors: ["Hana Sorensen"], publishedDate: "2022-03-09", container: "The Harbor Ledger", url: "https://example.org/compost",
    })],
    parens: [{ cites: [par("sc")], expect: "(Sorensen, 2022)" }],
    narrative: [{ cites: [nar("sc")], expect: "Sorensen (2022)" }],
    refs: ["Sorensen, H. (2022, March 9). Council approves new composting rules. *The Harbor Ledger*. https://example.org/compost"],
  },
  {
    id: 23, title: "newspaper print with page B3", from: "R1 s7 #23; Defaults taken: 'B3' without 'p.'", verified: false,
    sources: [src("sp", "newspaper", "Council approves new composting rules", {
      authors: ["Hana Sorensen"], publishedDate: "2022-03-09", container: "The Harbor Ledger", pages: "B3",
    })],
    note: "The page is typed in pages (as T1 did). Defaults row: the entry shows B3 without 'p.' (recorded limit, T1 s3 fixture 23: APA wants 'p. B3').",
    refs: ["Sorensen, H. (2022, March 9). Council approves new composting rules. *The Harbor Ledger*, B3."],
  },
  {
    id: 24, title: "published interview", from: "R1 s7 #24", verified: false,
    sources: [src("vi", "interview", "On growing orchards in the north", {
      authors: ["Lena Voss"], publishedDate: "2020-10-05", container: "Orchard Quarterly", url: "https://example.org/voss-interview",
    })],
    parens: [{ cites: [par("vi")], expect: "(Voss, 2020)" }],
    narrative: [{ cites: [nar("vi")], expect: "Voss (2020)" }],
    refs: ["Voss, L. (2020, October 5). On growing orchards in the north [Interview]. *Orchard Quarterly*. https://example.org/voss-interview"],
  },
  {
    id: 25, title: "unpublished interview: personal communication, no entry", from: "R1 s7 #25; R1 s2.11", verified: false,
    sources: [src("ui", "interview", "Interview", { authors: ["Lena Voss"], publishedDate: "2020-10-05", unpublished: true })],
    parens: [{ cites: [par("ui")], expect: "(L. Voss, personal communication, October 5, 2020)" }],
    narrative: [{ cites: [nar("ui")], expect: "L. Voss (personal communication, October 5, 2020)" }],
    refs: [],
  },
  {
    id: 26, title: "video with timestamp locator", from: "R1 s7 #26", verified: false,
    sources: [src("hv", "media", "How to build a cold frame", {
      authors: ["Omar Haidar"], publishedDate: "2021-04-18", medium: "video", publisher: "YouTube", url: "https://example.org/v/cf1",
    })],
    parens: [{ cites: [par("hv", "3:15")], expect: "(Haidar, 2021, 3:15)" }],
    narrative: [{ cites: [nar("hv")], expect: "Haidar (2021)" }],
    refs: ["Haidar, O. (2021, April 18). *How to build a cold frame* [Video]. YouTube. https://example.org/v/cf1"],
  },
  {
    id: 27, title: "podcast episode with host", from: "R1 s7 #27", verified: false,
    sources: [src("pd", "media", "Soil you can trust", {
      creators: [{ role: "host", given: "Tessa", family: "Lindgren" }],
      publishedDate: "2020-02-03", medium: "Audio podcast episode", episode: "41", container: "The Dirt Hour", publisher: "Wavelength Audio",
      url: "https://example.org/dirt41",
    })],
    parens: [{ cites: [par("pd")], expect: "(Lindgren, 2020)" }],
    narrative: [{ cites: [nar("pd")], expect: "Lindgren (2020)" }],
    refs: ["Lindgren, T. (Host). (2020, February 3). Soil you can trust (No. 41) [Audio podcast episode]. In *The Dirt Hour*. Wavelength Audio. https://example.org/dirt41"],
  },
  {
    id: 28, title: "kind 'other': engine in-text, placeholder entry", from: "R1 s7 #28; Defaults taken: kind other", verified: false,
    sources: [src("ot", "other", "Odd thing", { authors: ["Zed Ames"], year: "2011" })],
    parens: [{ cites: [par("ot")], expect: "(Ames, 2011)" }],
    refs: ["[Manual reference entry required: Odd thing]"],
  },
  {
    id: 29, title: "website with author and date", from: "R1 s7 #29", verified: false,
    sources: [src("wr", "website", "Composting basics for small yards", {
      authors: ["Priya Raman"], publishedDate: "2023-05-11", website: "Garden Notes Online", url: "https://example.org/composting",
    })],
    parens: [{ cites: [par("wr")], expect: "(Raman, 2023)" }],
    narrative: [{ cites: [nar("wr")], expect: "Raman (2023)" }],
    refs: ["Raman, P. (2023, May 11). *Composting basics for small yards*. Garden Notes Online. https://example.org/composting"],
  },
  {
    id: 30, title: "changing web page, group author, retrieval date", from: "R1 s7 #30; Defaults taken: retrieval date only when changesOverTime", verified: false,
    sources: [src("fd", "website", "Current frost dates by region", {
      creators: [{ role: "author", literal: "Weather Watchers Network", organization: true }],
      accessed: "2023-08-03", changesOverTime: true, url: "https://example.org/frost",
    })],
    parens: [{ cites: [par("fd")], expect: "(Weather Watchers Network, n.d.)" }],
    narrative: [{ cites: [nar("fd")], expect: "Weather Watchers Network (n.d.)" }],
    refs: ["Weather Watchers Network. (n.d.). *Current frost dates by region*. Retrieved August 3, 2023, from https://example.org/frost"],
  },
  {
    id: 31, title: "secondary source: 'as cited in'", from: "R1 s7 #31", verified: false,
    sources: [okafor],
    limit: "ApaCite has no secondary-source field, so 'as cited in' cannot be formed from the card's input shape (found by AP-4; not in T1).",
    parens: [{ cites: [par("ok")], expect: "(Delacroix, 1998, as cited in Okafor, 2019)" }],
    refs: ["Okafor, T. (2019). Tidal pools as nurseries for juvenile crabs. *Journal of Coastal Ecology Notes*, *14*(2), 101–118. https://doi.org/10.5555/jcen.2019.0142"],
  },
  {
    id: 32, title: "block quote: citation after the closing punctuation", from: "R1 s7 #32; card: parenthetical only", verified: false,
    sources: [okafor],
    note: "Only the parenthetical is tested; the block-quote layout is AP-5 and AP-17.",
    parens: [{ cites: [par("ok", "104")], expect: "(Okafor, 2019, p. 104)" }],
  },
  {
    id: 33, title: "run-in quote: parenthetical only", from: "R1 s7 #33; card: parenthetical only", verified: false,
    sources: [okafor],
    note: "Only the parenthetical is tested; the sentence around it is AP-5.",
    parens: [{ cites: [par("ok", "104")], expect: "(Okafor, 2019, p. 104)" }],
  },
  {
    id: 34, title: "run-in quote ending in a question mark: parenthetical only", from: "R1 s7 #34; card: parenthetical only", verified: false,
    sources: [okafor],
    note: "Only the parenthetical is tested; the question mark is AP-5.",
    parens: [{ cites: [par("ok", "104")], expect: "(Okafor, 2019, p. 104)" }],
  },
  {
    id: 35, title: "page range typed with a hyphen", from: "R1 s7 #35", verified: false,
    sources: [okafor],
    parens: [{ cites: [par("ok", "104-106")], expect: "(Okafor, 2019, pp. 104–106)" }],
    narrative: [{ cites: [nar("ok", "104-106")], expect: "Okafor (2019, pp. 104–106)" }],
  },
  {
    id: 36, title: "paragraph locator", from: "R1 s7 #36", verified: false,
    sources: [src("wr2", "website", "Composting basics for small yards", {
      authors: ["Priya Raman"], publishedDate: "2023-05-11", website: "Garden Notes Online", url: "https://example.org/composting",
    })],
    parens: [{ cites: [par("wr2", "para 4")], expect: "(Raman, 2023, para. 4)" }],
    narrative: [{ cites: [nar("wr2", "para 4")], expect: "Raman (2023, para. 4)" }],
  },
  {
    id: 37, title: "chapter locator", from: "R1 s7 #37", verified: false,
    sources: [src("cs2", "book", "Principles of small-scale irrigation", {
      authors: ["Paolo Castellano"], year: "2016", edition: "3", publisher: "Fieldstone Books",
    })],
    parens: [{ cites: [par("cs2", "chapter 3")], expect: "(Castellano, 2016, Chapter 3)" }],
    narrative: [{ cites: [nar("cs2", "chapter 3")], expect: "Castellano (2016, Chapter 3)" }],
  },
  {
    id: 38, title: "journal article in press", from: "R1 s7 #38", verified: false,
    sources: [src("ip", "journal", "Compost heat in winter", {
      authors: ["Yuki Nakamura"], year: "in press", journal: "Journal of Garden Science", volume: "5", issue: "2",
    })],
    parens: [{ cites: [par("ip")], expect: "(Nakamura, in press)" }],
    narrative: [{ cites: [nar("ip")], expect: "Nakamura (in press)" }],
    refs: ["Nakamura, Y. (in press). Compost heat in winter. *Journal of Garden Science*, *5*(2)."],
  },
  {
    id: 39, title: "list order: author, no date, title-led entries", from: "R1 s7 #39; T1 s4 sorting", verified: false,
    sources: [
      src("a", "book", "One", { authors: ["Tunde Okafor", "Saga Lindqvist"], year: "2020" }),
      src("b", "book", "Two", { authors: ["Tunde Okafor"], year: "2019" }),
      src("c", "book", "Three", { authors: ["Paolo Castellano"], year: "2016" }),
      src("d", "book", "The tide book", { year: "2012" }),
      src("e", "book", "Four", { authors: ["Tunde Okafor"] }),
      src("f", "book", "Five", { authors: ["Tunde Okafor"], year: "2017" }),
    ],
    order: ["c", "e", "f", "b", "a", "d"],
  },
  {
    id: 40, title: "particle in the family name", from: "R1 s7 #40; T1 s4 particles", verified: false,
    sources: [src("vm", "journal", "Frost damage in pear blossoms", {
      creators: [{ role: "author", given: "Lucia", family: "van der Meer" }],
      year: "2019", journal: "Orchard Science", volume: "2", issue: "1", pages: "9-15",
    })],
    parens: [{ cites: [par("vm")], expect: "(van der Meer, 2019)" }],
    narrative: [{ cites: [nar("vm")], expect: "van der Meer (2019)" }],
    refs: ["van der Meer, L. (2019). Frost damage in pear blossoms. *Orchard Science*, *2*(1), 9–15."],
  },
  {
    id: 41, title: "hyphenated given name: initials with a hyphen", from: "R1 s7 #41", verified: false,
    sources: [src("dl", "journal", "Drip lines and soil salt", {
      authors: ["Jean-Pierre Dubois"], year: "2018", journal: "Orchard Science", volume: "1", issue: "3", pages: "20-31",
    })],
    parens: [{ cites: [par("dl")], expect: "(Dubois, 2018)" }],
    narrative: [{ cites: [nar("dl")], expect: "Dubois (2018)" }],
    refs: ["Dubois, J.-P. (2018). Drip lines and soil salt. *Orchard Science*, *1*(3), 20–31."],
  },
  {
    id: 42, title: "title ends with a question mark", from: "R1 s7 #42", verified: false,
    sources: [src("cl", "journal", "Can crabs learn?", {
      authors: ["Tunde Okafor"], year: "2019", journal: J, volume: "14", issue: "3", pages: "1-9",
    })],
    parens: [{ cites: [par("cl")], expect: "(Okafor, 2019)" }],
    narrative: [{ cites: [nar("cl")], expect: "Okafor (2019)" }],
    refs: ["Okafor, T. (2019). Can crabs learn? *Journal of Coastal Ecology Notes*, *14*(3), 1–9."],
  },
  {
    id: 43, title: "journal with no issue", from: "R1 s7 #43", verified: false,
    sources: [src("tn", "journal", "Tern nesting dates", {
      authors: ["Mira Brandt"], year: "2022", journal: "Marsh Notes", volume: "7", pages: "33-40",
    })],
    parens: [{ cites: [par("tn")], expect: "(Brandt, 2022)" }],
    narrative: [{ cites: [nar("tn")], expect: "Brandt (2022)" }],
    refs: ["Brandt, M. (2022). Tern nesting dates. *Marsh Notes*, *7*, 33–40."],
  },
  {
    id: 44, title: "DOI typed three ways: one prefix, letter case kept", from: "R1 s7 #44", verified: false,
    sources: [
      src("d1", "journal", "First doi form", { authors: ["Tunde Okafor"], year: "2020", journal: J, volume: "1", doi: "doi:10.5555/ABC.1" }),
      src("d2", "journal", "Second doi form", { authors: ["Mira Brandt"], year: "2020", journal: J, volume: "1", doi: "https://dx.doi.org/10.5555/ABC.1" }),
      src("d3", "journal", "Third doi form", { authors: ["Ana Rivera"], year: "2020", journal: J, volume: "1", doi: "10.5555/ABC.1" }),
    ],
    refEnds: ["https://doi.org/10.5555/ABC.1", "https://doi.org/10.5555/ABC.1", "https://doi.org/10.5555/ABC.1"],
  },
  {
    id: 45, title: "et al. disambiguation: list the authors that tell them apart", from: "R1 s7 #45; T1 s4 et al.", verified: false,
    sources: [
      src("s1", "journal", "Alpha pools study", { authors: ["Tunde Okafor", "Saga Lindqvist", "Mira Brandt", "Paolo Castellano"], year: "2021", journal: J }),
      src("s2", "journal", "Beta pools study", { authors: ["Tunde Okafor", "Saga Lindqvist", "Dana Whitlock", "Yuki Nakamura"], year: "2021", journal: J }),
    ],
    parens: [
      { cites: [par("s1")], expect: "(Okafor, Lindqvist, Brandt, et al., 2021)" },
      { cites: [par("s2")], expect: "(Okafor, Lindqvist, Whitlock, et al., 2021)" },
    ],
    narrative: [{ cites: [nar("s1")], expect: "Okafor, Lindqvist, Brandt, et al. (2021)" }],
    refStarts: [
      "Okafor, T., Lindqvist, S., Brandt, M., & Castellano, P. (2021).",
      "Okafor, T., Lindqvist, S., Whitlock, D., & Nakamura, Y. (2021).",
    ],
  },
  {
    id: 46, title: "title in title case: printed as typed", from: "R1 s7 #46; Defaults taken: sentence case", verified: false,
    sources: [src("rt", "journal", "The Effects of Rain on the Thames: A Study of Flooding in London", {
      authors: ["Tunde Okafor"], year: "2019", journal: J, volume: "14", issue: "1", pages: "1-9",
    })],
    refs: ["Okafor, T. (2019). The Effects of Rain on the Thames: A Study of Flooding in London. *Journal of Coastal Ecology Notes*, *14*(1), 1–9."],
  },
  {
    id: 47, title: "no-author page with a long title", from: "R1 s7 #47", verified: false,
    sources: [src("lb", "website", "A complete and practical guide to keeping bees in a small garden", {
      shortTitle: "A complete and practical guide", year: "2016", website: "Site Name", url: "https://example.org/bees",
    })],
    note: "Short title and URL as T1 typed them (T1 scripts/fixtures.mjs #47).",
    parens: [{ cites: [par("lb")], expect: "(*A Complete and Practical Guide*, 2016)" }],
    narrative: [{ cites: [nar("lb")], expect: "*A Complete and Practical Guide* (2016)" }],
    refs: ["*A complete and practical guide to keeping bees in a small garden*. (2016). Site Name. https://example.org/bees"],
  },
  {
    id: 48, title: "two undated works by one author: n.d.-a and n.d.-b", from: "R1 s7 #48", verified: false,
    sources: [
      src("pe", "website", "Pond edges", { authors: ["Ingrid Brandt"], website: "Cairn Hobby Guides" }),
      src("wl", "website", "Wall repair", { authors: ["Ingrid Brandt"], website: "Cairn Hobby Guides" }),
    ],
    parens: [{ cites: [par("pe")], expect: "(Brandt, n.d.-a)" }, { cites: [par("wl")], expect: "(Brandt, n.d.-b)" }],
    narrative: [{ cites: [nar("pe")], expect: "Brandt (n.d.-a)" }],
    refs: [
      "Brandt, I. (n.d.-a). *Pond edges*. Cairn Hobby Guides.",
      "Brandt, I. (n.d.-b). *Wall repair*. Cairn Hobby Guides.",
    ],
  },
  // T1 section 4: the list rules, as purpose-built cases (ids 49 on). Same shape, same `verified: false`.
  {
    id: 49, title: "list rule: a year letter appears only when needed", from: "T1 s4 suffix only when needed", verified: false,
    sources: [brandtBook],
    parens: [{ cites: [par("bb")], expect: "(Brandt, 2018)" }],
    narrative: [{ cites: [nar("bb")], expect: "Brandt (2018)" }],
    refs: ["Brandt, M. (2018). *A field guide to wave damping*. Tern Press."],
  },
  {
    id: 50, title: "list rule: same surname and same year, initials in text", from: "T1 s4 same-surname initials", verified: false,
    sources: [
      src("ra", "book", "Alpha", { authors: ["Ana Rivera"], year: "2020", publisher: "Tern Press" }),
      src("rm", "book", "Beta", { authors: ["Marco Rivera"], year: "2020", publisher: "Tern Press" }),
      src("za", "book", "Gamma", { authors: ["Zed Adams"], year: "2020", publisher: "Tern Press" }),
    ],
    parens: [
      { cites: [par("ra")], expect: "(A. Rivera, 2020)" },
      { cites: [par("rm")], expect: "(M. Rivera, 2020)" },
      { cites: [par("za")], expect: "(Adams, 2020)" },
    ],
    narrative: [{ cites: [nar("ra")], expect: "A. Rivera (2020)" }],
    order: ["za", "ra", "rm"],
  },
  {
    id: 51, title: "list rule: three-author twins print every name", from: "T1 s4 et al. disambiguation", verified: false,
    sources: [
      src("t3", "book", "Aaa", { authors: ["Ann One", "Ben Two", "Cal Three"], year: "2020", publisher: "Tern Press" }),
      src("t4", "book", "Bbb", { authors: ["Ann One", "Ben Two", "Dee Four"], year: "2020", publisher: "Tern Press" }),
    ],
    parens: [{ cites: [par("t3")], expect: "(One, Two, & Three, 2020)" }, { cites: [par("t4")], expect: "(One, Two, & Four, 2020)" }],
    narrative: [{ cites: [nar("t3")], expect: "One, Two, and Three (2020)" }],
  },
  {
    id: 52, title: "list rule: letter-by-letter sorting, apostrophes ignored", from: "T1 s4 sorting", verified: false,
    sources: [
      src("pv", "book", "One", { authors: ["Pia Vance"], year: "2020", publisher: "Tern Press" }),
      src("am", "book", "Three", { authors: ["Al Mcdonald"], year: "2020", publisher: "Tern Press" }),
      src("bm", "book", "Four", { authors: ["Bo MacDonald"], year: "2020", publisher: "Tern Press" }),
      src("co", "book", "Five", { authors: ["Cy O'Neil"], year: "2020", publisher: "Tern Press" }),
      src("do", "book", "Six", { authors: ["Di Oneal"], year: "2020", publisher: "Tern Press" }),
    ],
    order: ["bm", "am", "do", "co", "pv"],
  },
  {
    id: 53, title: "list rule: no author and no date, title first", from: "T1 s4 no-author and no-date", verified: false,
    sources: [
      src("zt", "book", "Zulu tides", { publisher: "Tern Press" }),
      src("at", "book", "Alpha tides", { publisher: "Tern Press" }),
    ],
    parens: [{ cites: [par("at")], expect: "(*Alpha Tides*, n.d.)" }],
    narrative: [{ cites: [nar("zt")], expect: "*Zulu Tides* (n.d.)" }],
    refs: ["*Alpha tides*. (n.d.). Tern Press.", "*Zulu tides*. (n.d.). Tern Press."],
  },
  {
    id: 54, title: "list rule: a leading article inside one author's same-year titles", from: "T1 s4 sorting (leading article)", verified: false,
    limit: "Recorded limit, Design D6 (T1 s4): a leading 'The' is not skipped when one author's same-year titles are sorted, so the year letters follow 'Moss', 'The', 'Zebra' instead of 'apple', 'Moss', 'Zebra'.",
    sources: [
      src("zg", "book", "Zebra grass", { authors: ["Mira Brandt"], year: "2020", publisher: "Tern Press" }),
      src("aw", "book", "The apple wall", { authors: ["Mira Brandt"], year: "2020", publisher: "Tern Press" }),
      src("mb", "book", "Moss beds", { authors: ["Mira Brandt"], year: "2020", publisher: "Tern Press" }),
    ],
    parens: [{ cites: [par("aw")], expect: "(Brandt, 2020a)" }, { cites: [par("mb")], expect: "(Brandt, 2020b)" }, { cites: [par("zg")], expect: "(Brandt, 2020c)" }],
    order: ["aw", "mb", "zg"],
  },
];
