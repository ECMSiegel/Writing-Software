import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { renderQuote } from "./panel/NotesTab";
import type { ResearchPanelValue } from "./panel/useResearchPanel";
import { ResearchPanel } from "./ResearchPanel";
import { addCitation, addLookedUpSource, blankSource, draftHasText, patchFootnote, patchSource, patchResearchNote, removeSource, sourceSummary, firstWords } from "./citationActions";
import type { ResearchData } from "./types";
const base: ResearchData = {
  sources: [{ id: "s1", kind: "book", title: "  Lamps  ", authors: ["Marguerite Halloway"], year: "2019" }],
  notes: [{ id: "n1", kind: "quote", text: "Quote", sourceId: "s1" }],
  footnotes: [{ id: "f1", text: "Text", sourceId: "s1" }],
};
describe("pure citation actions", () => {
  it("creates a blank book source with a fresh id each call", () => {
    const first = blankSource();
    const second = blankSource();
    expect(first.id).not.toBe("");
    expect(first.id).not.toBe(second.id);
    expect(first).toEqual({ id: first.id, kind: "book", title: "", authors: [] });
    expect(blankSource(() => "s3")).toEqual({ id: "s3", kind: "book", title: "", authors: [] });
  });
  it("tells typed text in a draft from a choice made in a list", () => {
    const draft = blankSource(() => "d");
    const thesis = { ...draft, kind: "thesis" as const };
    expect(draftHasText(draft, {})).toBe(false);
    expect(draftHasText(draft, { title: "" })).toBe(false);
    expect(draftHasText(draft, { authors: ["", ""] })).toBe(false);
    expect(draftHasText(draft, { kind: "journal" })).toBe(false);
    expect(draftHasText(draft, { medium: "video" })).toBe(false);
    expect(draftHasText(draft, { periodicalKind: "magazine" })).toBe(false);
    expect(draftHasText(draft, { unpublished: true })).toBe(false);
    expect(draftHasText(thesis, { genre: "PhD diss." })).toBe(false);
    expect(draftHasText(draft, { creators: [{ role: "editor", literal: "" }], authors: [] })).toBe(false);
    expect(draftHasText(draft, { title: " " })).toBe(true);
    expect(draftHasText(draft, { title: "S" })).toBe(true);
    expect(draftHasText(thesis, { genre: "B" })).toBe(true);
    expect(draftHasText({ ...draft, kind: "other" }, { genre: "unpublished manuscript" })).toBe(true);
    expect(draftHasText(draft, { authors: ["Ada"] })).toBe(true);
    expect(draftHasText(draft, { creators: [{ role: "editor", literal: "Jane" }] })).toBe(true);
  });
  it("lists an author with a suffix under the family name", () => {
    const listed = (author: string) => sourceSummary({ id: "s", kind: "book", title: "T", authors: [author] });
    expect(["John Smith III", "Martin Luther King Jr.", "Martin Luther King, Jr.", "Smith, John, Jr.", "Jane Doe"].map(listed))
      .toEqual(["Smith -- T", "King -- T", "King -- T", "Smith -- T", "Doe -- T"]);
  });
  it("adds looked-up sources and linked or text-only citations with injected ids", () => {
    const looked = addLookedUpSource(base, { kind: "website", title: "Site", authors: [] }, () => "s2");
    expect(looked.id).toBe("s2"); expect(looked.data.sources.at(-1)?.id).toBe("s2");
    expect(addCitation(base, "s1", () => "f2").data.footnotes.at(-1)).toEqual({ id: "f2", text: "", sourceId: "s1" });
    expect(addCitation(base, undefined, () => "f3").data.footnotes.at(-1)).toEqual({ id: "f3", text: "" });
  });
  it("never mutates its input", () => {
    const snapshot = JSON.stringify(base);
    addLookedUpSource(base, { kind: "website", title: "Site", authors: [] }, () => "s2");
    addCitation(base, "s1", () => "f2"); patchSource(base, "s1", { title: "x" }); patchFootnote(base, "f1", { text: "x" });
    removeSource({ ...base, footnotes: [], notes: [] }, "s1");
    expect(JSON.stringify(base)).toBe(snapshot);
  });
  it("patches immutably and preserves unrelated records", () => {
    const next = patchFootnote(patchSource(base, "s1", { title: "New" }), "f1", { text: "Updated" });
    expect(next.sources[0].title).toBe("New"); expect(next.footnotes[0].text).toBe("Updated");
    expect(patchResearchNote(base, "n1", { text: "Changed" }).notes[0].text).toBe("Changed");
  });
  it("keeps the linked-source refusal and removes an unlinked source", () => {
    expect(removeSource(base, "s1")).toEqual({ error: "Remove the quotes, notes and footnotes linked to this source before deleting it. Footnotes can be unlinked." });
    expect(removeSource({ ...base, footnotes: [], notes: [] }, "s1")).toEqual({ data: { ...base, footnotes: [], notes: [], sources: [] } });
  });
  it("retains display helpers", () => {
    expect(sourceSummary(base.sources[0])).toBe("Halloway -- Lamps (2019)");
    expect(firstWords("one two three four five six seven")).toBe("one two three four five six…");
  });
});

describe("a note of the writer's own, attached to a source", () => {
  const data: ResearchData = { sources: [{ id: "s1", kind: "book", title: "Lamps", authors: [] }], notes: [{ id: "n1", kind: "personal", text: "Ask about this", sourceId: "s1" }], footnotes: [] };

  it("is shown as a note, has no Insert quote and is not counted as a quote", () => {
    const panel = { onInsertNote: () => {}, patchNote: () => {}, deleteNote: () => {} } as unknown as ResearchPanelValue;
    const row = renderToStaticMarkup(renderQuote(panel, data.notes[0]));
    expect(row).toContain(">Note</span>"); // what the Kind box reads
    expect(row).not.toContain("Insert quote + cite");
    expect(row).not.toContain("Quote text");
    expect(row).toContain("Delete note");
    const list = renderToStaticMarkup(createElement(ResearchPanel, { data, onChange: () => {}, onDeleteSource: () => {} }));
    expect(list).toContain("0 footnotes, 0 quotes");
  });
});
