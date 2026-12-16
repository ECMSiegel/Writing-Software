import { describe, expect, it } from "vitest";
import { formatCitation, footnoteText } from "../citations";
import { sourceKinds, type Source } from "../types";
import { referenceItems } from "../citationStyle";
import { formatApa } from "../apa/apaEngine";
import type { ApaInput } from "../apa/types";

const sourceFor = (kind: Source["kind"]): Source => ({
  id: kind,
  kind,
  title: "Computing Machinery and Intelligence",
  authors: [],
  creators: [{ role: "author", given: "Alan M.", family: "Turing" }],
  container: "Collected Studies",
  journal: "Journal of Computing",
  website: "Computing Archive",
  publisher: "University Press",
  institution: "University",
  event: "Computing Conference",
  year: "2020",
  publishedDate: "2020-01-01",
  pages: "1-12",
  volume: "1",
  issue: "1",
  url: "https://example.test/source",
  genre: "doctoral dissertation",
  medium: "book",
  reportNumber: "20-01",
  accessed: "2024-01-01",
});

describe("initials in bibliography author names", () => {
  it("does not double the full stop in Chicago entries, notes, or short notes for any source kind", () => {
    for (const kind of sourceKinds) {
      const source = sourceFor(kind);
      const data = { sources: [source], notes: [], footnotes: [] };
      for (const mode of ["bibliography", "full", "short"] as const) {
        const text = formatCitation(source, mode);
        expect(text, `${kind} ${mode}`).not.toContain("..");
      }
      expect(
        footnoteText({ id: `${kind}-note`, sourceId: kind, text: "", locator: "", shortened: false }, data),
        `${kind} note`,
      ).not.toContain("..");
      expect(
        footnoteText({ id: `${kind}-short`, sourceId: kind, text: "", locator: "", shortened: true }, data, "short"),
        `${kind} short note`,
      ).not.toContain("..");
    }
  });

  it("formats an APA chapter reference through the References page data path", () => {
    const source = sourceFor("chapter");
    const input: ApaInput = { sources: [source], listIds: [source.id], clusters: [], noteCites: [] };
    const apa = formatApa(input);
    const items = referenceItems(
      { order: [], entries: [], research: { citationStyle: "apa", sources: [source], notes: [], footnotes: [] } },
      undefined,
      apa,
    );
    expect(apa.failed).toBeUndefined();
    expect(items[0]?.text).not.toContain("..");
  });
});
