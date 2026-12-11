import { describe, expect, it } from "vitest";
import { createExportFixture } from "../export/export-fixtures";
import { footnoteParts } from "./citations";
import { citationStyleOf, inlineParts, listTitle, markKind, noteParts } from "./citationStyle";

describe("citationStyle seam", () => {
  const project = createExportFixture();
  const data = project.research!;
  const note = data.footnotes[0];

  it("a project that never chose a style is Chicago", () => {
    expect(citationStyleOf()).toBe("chicago");
    expect(citationStyleOf(data)).toBe("chicago");
    expect(citationStyleOf({})).toBe("chicago");
    expect(citationStyleOf({ citationStyle: "chicago" })).toBe("chicago");
  });
  it("only the exact value apa reads as APA", () => {
    expect(citationStyleOf({ citationStyle: "apa" })).toBe("apa");
    expect(citationStyleOf({ ...data, citationStyle: "apa" })).toBe("apa");
    expect(citationStyleOf({ citationStyle: "APA" })).toBe("chicago");
    expect(citationStyleOf({ citationStyle: "mla" })).toBe("chicago");
  });
  it("marks are notes and the list is the Bibliography", () => {
    expect(markKind(note, data)).toBe("note");
    expect(markKind(undefined)).toBe("note");
    expect(listTitle(data)).toBe("Bibliography");
    expect(listTitle()).toBe("Bibliography");
  });
  it("noteParts equals footnoteParts for the export fixture's note", () => {
    expect(noteParts(note, data)).toEqual(footnoteParts(note, data));
    expect(noteParts(note, data, "full", "42")).toEqual(footnoteParts(note, data, "full", "42"));
    expect(noteParts(note, data, "short")).toEqual(footnoteParts(note, data, "short"));
  });
  it("noteParts equals footnoteParts for an Ibid. form", () => {
    const ibid = noteParts(note, data, "ibid", "45");
    expect(ibid).toEqual(footnoteParts(note, data, "ibid", "45"));
    expect(ibid.map((p) => p.text).join("")).toContain("Ibid., 45.");
    expect(noteParts(note, data, "ibid", "")).toEqual(footnoteParts(note, data, "ibid", ""));
  });
  it("under APA a source note with no text is an in-text mark and everything else a footnote", () => {
    const apa = { ...data, citationStyle: "apa" as const };
    expect(markKind({ id: "x", text: "", sourceId: "s" }, apa)).toBe("inline");
    expect(markKind({ id: "x", text: "   ", sourceId: "s" }, apa)).toBe("inline");
    expect(markKind({ id: "x", text: "See also", sourceId: "s" }, apa)).toBe("note");
    expect(markKind({ id: "x", text: "A remark." }, apa)).toBe("note");
    expect(markKind({ id: "x", text: "" }, apa)).toBe("note");
    expect(markKind(undefined, apa)).toBe("note");
  });
  it("under Chicago every mark stays a note, whatever the record", () => {
    expect(markKind({ id: "x", text: "", sourceId: "s" }, data)).toBe("note");
    expect(markKind({ id: "x", text: "", sourceId: "s" }, { ...data, citationStyle: "chicago" })).toBe("note");
    expect(markKind({ id: "x", text: "", sourceId: "s" })).toBe("note");
  });
  it("APA: the list is References", () => {
    expect(listTitle({ ...data, citationStyle: "apa" })).toBe("References");
  });
  describe("APA note and inline parts", () => {
    const apa = { ...data, citationStyle: "apa" as const };
    const formatted = { key: "k", inText: { c1: [{ text: "(Smith, 2026)" }], c2: [] }, inNote: { n1: [{ text: "(Smith, 2026, p. 4)" }] }, references: [] };
    it("a free-text note is its text", () => {
      expect(noteParts({ id: "n0", text: "A remark." }, apa, undefined, undefined, formatted)).toEqual([{ text: "A remark." }]);
    });
    it("a text+source note is the text, a space, then the parenthetical", () => {
      const n = { id: "n1", text: "See also", sourceId: "fixture-book" };
      expect(noteParts(n, apa, undefined, undefined, formatted)).toEqual([{ text: "See also " }, { text: "(Smith, 2026, p. 4)" }]);
    });
    it("a text+source note with no result yet shows (…)", () => {
      const n = { id: "n1", text: "See also", sourceId: "fixture-book" };
      expect(noteParts(n, apa, undefined, undefined, undefined)).toEqual([{ text: "See also " }, { text: "(…)" }]);
    });
    it("a Chicago project ignores a formatted result", () => {
      expect(noteParts(note, data, "full", "42", formatted)).toEqual(footnoteParts(note, data, "full", "42"));
    });
    it("inlineParts reads the formatted result, a placeholder before it, nothing for an unknown id", () => {
      expect(inlineParts("c1", formatted)).toEqual([{ text: "(Smith, 2026)" }]);
      expect(inlineParts("c2", formatted)).toEqual([]);
      expect(inlineParts("zz", formatted)).toBeUndefined();
      expect(inlineParts("c1", undefined)).toEqual([{ text: "(…)" }]);
    });
  });
});
