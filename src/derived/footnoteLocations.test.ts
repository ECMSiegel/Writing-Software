import { describe, expect, it } from "vitest";
import { entry, newProject } from "../model";
import { footnoteLocations, footnotePlace, placeLine, refuseLostMarks } from "./footnoteLocations";

function fixture() {
  const p = newProject("Locations");
  const first = { ...entry("section", "Chapter one"), content: {type: "doc", content: [{type: "paragraph", content: [{type: "text", text: "plain"}]}]} };
  const second = { ...entry("section", "Chapter two"), content: {type: "doc", content: [{type: "paragraph", content: [{type: "footnoteReference", attrs: {id: "in-section"}}]}]} };
  const fragment = { ...entry("fragment", "Loose idea"), content: {type: "doc", content: [{type: "paragraph", content: [{type: "footnoteReference", attrs: {id: "in-fragment"}}]}]} };
  return { ...p, entries: [first, second, fragment], order: [first.id, second.id] };
}

describe("a mark without a note", () => {
  it("stops an export and says where to delete it; one in a fragment is not printed, so it stops nothing", () => {
    const p = fixture();
    const research = { sources: [], notes: [], footnotes: [{ id: "in-section", text: "" }] };
    expect(() => refuseLostMarks({ ...p, research })).not.toThrow();
    expect(() => refuseLostMarks(p)).toThrow("A footnote mark in “Chapter two” has no matching note (mark 1 of 1 there). Delete that mark in the text, then export again.");
  });
});

describe("footnote locations", () => {
  it("maps a footnote in a fragment to the fragment", () => {
    const p = fixture();
    expect(footnoteLocations(p).get("in-fragment")).toEqual({ entryId: p.entries[2].id, title: "Loose idea", nth: 1, count: 1 });
  });

  it("numbers three markers in one entry in document order, counting each id once", () => {
    const p = newProject("Places");
    const marker = (id: string) => ({ type: "footnoteReference", attrs: { id } });
    const main = { ...entry("section", "Main text"), content: { type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "a" }, marker("a"), { type: "text", text: "b" }, marker("b")] },
      { type: "paragraph", content: [marker("c"), marker("b")] },
    ] } };
    const end = { ...entry("section", "Conclusion"), content: { type: "doc", content: [{ type: "paragraph", content: [marker("d")] }] } };
    const q = { ...p, entries: [main, end], order: [main.id, end.id] };
    const where = footnoteLocations(q);
    expect(["a", "b", "c", "d"].map((id) => where.get(id))).toEqual([
      { entryId: main.id, title: "Main text", nth: 1, count: 3 },
      { entryId: main.id, title: "Main text", nth: 2, count: 3 },
      { entryId: main.id, title: "Main text", nth: 3, count: 3 },
      { entryId: end.id, title: "Conclusion", nth: 1, count: 1 },
    ]);
  });

  it("names the manuscript before a fragment, in the order of the sidebar, and the asked section when one is asked for", () => {
    const p = newProject("Repeats");
    const holding = (kind: "section" | "fragment", title: string, ...ids: string[]) => ({ ...entry(kind, title), content: { type: "doc", content: [
      { type: "paragraph", content: ids.map((id) => ({ type: "footnoteReference", attrs: { id } })) },
    ] } });
    const scraps = holding("fragment", "Scraps", "a"), late = holding("section", "Late", "b", "a"), early = holding("section", "Early", "a");
    const q = { ...p, entries: [scraps, late, early], order: [early.id, late.id] };
    expect(footnoteLocations(q).get("a")).toEqual({ entryId: early.id, title: "Early", nth: 1, count: 1 });
    expect(footnotePlace(q, "a", late.id)).toEqual({ entryId: late.id, title: "Late", nth: 2, count: 2 });
    expect(footnotePlace(q, "a", scraps.id)?.title).toBe("Scraps");
    expect(footnotePlace(q, "a")?.title).toBe("Early");
    expect(footnotePlace(q, "b", early.id)).toBeUndefined();
    expect(footnotePlace(q, "a", "gone")).toBeUndefined();
  });

  it("returns the same map object for the same project object", () => {
    const p = fixture();
    expect(footnoteLocations(p)).toBe(footnoteLocations(p));
  });

  it("formats place lines for single and multiple markers and both words", () => {
    expect(placeLine({ entryId: "e1", title: "Chapter 2", nth: 1, count: 1 }, "note")).toBe("in Chapter 2");
    expect(placeLine({ entryId: "e1", title: "Chapter 2", nth: 1, count: 1 }, "citation")).toBe("in Chapter 2");
    expect(placeLine({ entryId: "e1", title: "Chapter 2", nth: 2, count: 3 }, "note")).toBe("in Chapter 2 -- note 2 of 3");
    expect(placeLine({ entryId: "e1", title: "Chapter 2", nth: 2, count: 3 }, "citation")).toBe("in Chapter 2 -- citation 2 of 3");
  });
});
