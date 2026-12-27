import { describe, expect, it } from "vitest";
import { formatCitation } from "../citations";
import type { Source } from "../types";

// What is typed in Page stands in the note, full and short, of every kind of source.
const base = { id: "s", title: "A Page", authors: ["Ann Lee"], url: "https://example.org/a" };
const person = (role: string) => [{ role, given: "Ann", family: "Lee" }];
const sources: Record<string, Source> = {
  website: { ...base, kind: "website", website: "Site", year: "2020-05-02" },
  "website, title only": { ...base, kind: "website" },
  "website, a question": { ...base, kind: "website", title: "Why?" },
  podcast: { ...base, kind: "media", medium: "podcast", container: "The Show", publishedDate: "2021-02-03", creators: person("host") },
  film: { ...base, kind: "media", medium: "film", year: "1999", publisher: "Studio", creators: person("director") },
  talk: { ...base, kind: "media", medium: "video", event: "TED", eventDate: "2019-05-01", duration: "9 min., 15 sec." },
  "own interview": { ...base, kind: "interview", unpublished: true, publishedDate: "2020-01-05", eventPlace: "Boston" },
  "broadcast interview": { ...base, kind: "interview", container: "Radio", publishedDate: "2020-01-05", medium: "audio", creators: [...person("author"), { role: "interviewer", given: "Bo", family: "Ray" }] },
  "conference paper": { ...base, kind: "conference", event: "Annual Meeting", eventDate: "2020-01-05" },
  book: { ...base, kind: "book", year: "2020", publisher: "Press" },
  journal: { ...base, kind: "journal", journal: "Journal", year: "2020" },
  chapter: { ...base, kind: "chapter", container: "A Book", year: "2020" },
  thesis: { ...base, kind: "thesis", institution: "MIT", genre: "PhD diss.", year: "2020" },
  report: { ...base, kind: "report", year: "2020" },
  newspaper: { ...base, kind: "newspaper", container: "Times", publishedDate: "2020-01-05" },
  other: { ...base, kind: "other", year: "2020" },
};

describe("the place typed in Page", () => {
  it.each(Object.entries(sources))("%s", (_, source) => {
    expect(formatCitation(source, "full", "under History")).toMatch(/[ “]under History\b/);
    expect(formatCitation(source, "short", "under History")).toMatch(/ under History\.$/);
    expect(formatCitation(source, "bibliography")).not.toContain("under History");
  });

  it("stands before the web address", () => {
    const lines = Object.fromEntries(["website", "website, title only", "website, a question", "podcast", "film", "own interview", "conference paper"].map((kind) =>
      [kind, [formatCitation(sources[kind], "full", "under History"), formatCitation(sources[kind], "short", "under History")]]));
    expect(lines).toEqual({
      website: ["Ann Lee, “A Page,” Site, May 2, 2020, under History, https://example.org/a.", "Lee, “A Page,” under History."],
      "website, title only": ["Ann Lee, “A Page,” under History, https://example.org/a.", "Lee, “A Page,” under History."],
      "website, a question": ["Ann Lee, “Why?” under History, https://example.org/a.", "Lee, “Why?” under History."],
      podcast: ["Ann Lee, host, The Show, podcast, “A Page,” February 3, 2021, under History, https://example.org/a.", "Lee, “A Page,” under History."],
      film: ["Ann Lee, dir., A Page (Studio, 1999), under History, https://example.org/a.", "Lee, A Page, under History."],
      "own interview": ["Ann Lee, interview by author, Boston, January 5, 2020, under History.", "Lee, interview, under History."],
      "conference paper": ["Ann Lee, “A Page,” paper presented at the Annual Meeting, January 5, 2020, under History, https://example.org/a.", "Lee, “A Page,” under History."],
    });
  });
});
