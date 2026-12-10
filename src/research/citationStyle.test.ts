import { describe, expect, it } from "vitest";
import { createExportFixture } from "../export/export-fixtures";
import { footnoteParts } from "./citations";
import { citationStyleOf, listTitle, markKind, noteParts } from "./citationStyle";

describe("citationStyle seam (Chicago only)", () => {
  const project = createExportFixture();
  const data = project.research!;
  const note = data.footnotes[0];

  it("every project is Chicago", () => {
    expect(citationStyleOf()).toBe("chicago");
    expect(citationStyleOf(data)).toBe("chicago");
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
});
