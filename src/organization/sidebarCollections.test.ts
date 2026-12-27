import { describe, expect, it } from "vitest";
// First: the action list and its definitions import each other, and only this way round loads.
import "../actions/registry";
import { useSidebarFind } from "../components/sidebar/useSidebarFind";
import { newProject } from "../model";
import type { Project } from "../model";
import { sidebarCollections } from "./sidebarCollections";

const fixture = (templateId: string | undefined, withResearch = true): Project => ({
  ...newProject("Rows"),
  templateId,
  annotations: [
    { id: "a1", entryId: "e", quote: "q", text: "Open one", resolved: false, createdAt: "2026-01-01", kind: "comment" },
    { id: "a2", entryId: "e", quote: "q", text: "Done one", resolved: true, createdAt: "2026-01-01", kind: "comment" },
  ],
  research: withResearch
    ? {
        sources: [
          { id: "s1", kind: "book", title: "Notes", authors: ["Ada Lovelace"], year: "1843", pdf: { assetId: "as1", name: "notes.pdf", byteLength: 10 } },
          { id: "s2", kind: "book", title: "", authors: [] },
        ],
        notes: [
          { id: "n1", kind: "quote", text: "" },
          { id: "n2", kind: "personal", text: "x".repeat(100) },
        ],
        footnotes: [],
        pdfs: [{ id: "p1", name: "loose.pdf", assetId: "as2", byteLength: 5 }],
      }
    : undefined,
});

describe("sidebarCollections", () => {
  it("lists the research rows in order", () => {
    const rows = sidebarCollections(fixture("chicago")).research;
    expect(rows).toEqual([
      { id: "bibliography", title: "Bibliography" },
      { id: "s1", title: "Lovelace -- Notes (1843)" },
      { id: "pdf:s1", title: "notes.pdf", depth: 1, beside: { kind: "pdf", sourceId: "s1" } },
      { id: "s2", title: "Untitled source" },
      { id: "pdf:p1", title: "loose.pdf", beside: { kind: "pdf", sourceId: "p1" } },
      { id: "n1", title: "Research note", detail: "quote" },
      { id: "n2", title: rows[6].title, detail: "personal" },
    ]);
    expect(rows[6].title.length).toBeLessThanOrEqual(75);
    expect(rows[6].title.startsWith("xxxxxxxx")).toBe(true);
  });

  // Sources, PDFs and the Bibliography have no `detail`, which was read as the word "undefined" (BUG031).
  it("the sidebar search finds no row by a word the row does not contain", () => {
    const project = fixture("chicago");
    const collectionItems = sidebarCollections(project);
    for (const query of ["fine", "und", "def"]) {
      const found = useSidebarFind(project, query, { collectionItems });
      expect(found.shownSources.flatMap((u) => u.rows), query).toEqual([]);
      expect(found.shownLoose, query).toEqual([]);
      expect(found.shownNotes, query).toEqual([]);
      expect(found.shownItem(found.bibliographyRow!), query).toBe(false);
    }
    expect(useSidebarFind(project, "quote", { collectionItems }).shownNotes.map((n) => n.id)).toEqual(["n1"]);
  });

  it("has no Bibliography row for a non-Chicago project with no sources", () => {
    expect(sidebarCollections(fixture("plain", false)).research).toEqual([]);
  });
});
