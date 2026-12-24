import { describe, expect, it } from "vitest";
import { entry, newProject } from "../model";
import { footnoteLocations, placeLine } from "./footnoteLocations";

function fixture() {
  const p = newProject("Locations");
  const first = { ...entry("section", "Chapter one"), content: {type: "doc", content: [{type: "paragraph", content: [{type: "text", text: "plain"}]}]} };
  const second = { ...entry("section", "Chapter two"), content: {type: "doc", content: [{type: "paragraph", content: [{type: "footnoteReference", attrs: {id: "in-section"}}]}]} };
  const fragment = { ...entry("fragment", "Loose idea"), content: {type: "doc", content: [{type: "paragraph", content: [{type: "footnoteReference", attrs: {id: "in-fragment"}}]}]} };
  return { ...p, entries: [first, second, fragment], order: [first.id, second.id] };
}

describe("footnote locations", () => {
  it("maps a footnote to the manuscript section that holds its marker", () => {
    const p = fixture();
    expect(footnoteLocations(p).get("in-section")).toEqual({ entryId: p.entries[1].id, title: "Chapter two", nth: 1, count: 1 });
  });

  it("maps a footnote in a fragment to the fragment", () => {
    const p = fixture();
    expect(footnoteLocations(p).get("in-fragment")).toEqual({ entryId: p.entries[2].id, title: "Loose idea", nth: 1, count: 1 });
  });

  it("leaves out a footnote that no entry references", () => {
    expect(footnoteLocations(fixture()).has("orphan")).toBe(false);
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
