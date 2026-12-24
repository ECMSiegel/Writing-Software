import { describe, it, expect } from "vitest";
import { mergeMissingResearch } from "./operations";

describe("restoring a section merges research", () => {
  it("section restore preserves the project automatic-note preference", () => {
    const current = { sources: [], notes: [], footnotes: [], autoShortNotes: true };
    expect(mergeMissingResearch(current, undefined).autoShortNotes).toBe(true);
    expect(mergeMissingResearch(undefined, current).autoShortNotes).toBeUndefined();
  });
  it("section restore keeps newly added research", () => {
    expect(
      mergeMissingResearch(
        { sources: [], notes: [], footnotes: [{ id: "new", text: "New" }] },
        { sources: [], notes: [], footnotes: [{ id: "old", text: "Old" }] },
      ).footnotes.map((n) => n.id),
    ).toEqual(["new", "old"]);
  });
});

describe("restoring a section keeps PDF highlights", () => {
  const hl = (id: string) => ({
    id, v: 1, assetId: "asset-1", holderId: "s1", page: 0, start: 0, end: 3, text: "abc", before: "", after: "",
    rects: [], createdAt: "2026-12-10T10:00:00.000Z",
  });
  const base = { sources: [], notes: [], footnotes: [] };
  it("keeps current highlights and adds the snapshot's that are missing by id", () => {
    const merged = mergeMissingResearch(
      { ...base, highlights: [hl("a"), hl("b")] },
      { ...base, highlights: [hl("b"), hl("c")] },
    );
    expect(merged.highlights?.map((h) => h.id)).toEqual(["a", "b", "c"]);
  });
  it("takes the snapshot's highlights when the current research has none", () => {
    expect(mergeMissingResearch({ ...base }, { ...base, highlights: [hl("c")] }).highlights?.map((h) => h.id)).toEqual(["c"]);
    expect(mergeMissingResearch(undefined, { ...base, highlights: [hl("c")] }).highlights?.map((h) => h.id)).toEqual(["c"]);
  });
  it("does not duplicate, and does not change the inputs", () => {
    const current = { ...base, highlights: [hl("a")] };
    const snapshot = { ...base, highlights: [hl("a")] };
    const merged = mergeMissingResearch(current, snapshot);
    expect(merged.highlights).toHaveLength(1);
    expect(current.highlights).toHaveLength(1);
    expect(snapshot.highlights).toHaveLength(1);
  });
  it("returns no highlights key when neither side has one", () => {
    expect("highlights" in mergeMissingResearch({ ...base }, { ...base })).toBe(false);
    expect("highlights" in mergeMissingResearch(undefined, undefined)).toBe(false);
  });
});
