import { describe, expect, it } from "vitest";
import { newProject, type Project } from "../model";
import { addPastedNotes, markerIdsIn, notesRider } from "./pastedNotes";
import { emptyResearch } from "./types";

const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
const para = (...content: object[]) => ({ type: "paragraph", content });

describe("the records of pasted notes", () => {
  it("are added in order after the ones there, never twice", () => {
    const had = { ...emptyResearch(), footnotes: [{ id: "a", text: "mine" }] };
    expect(addPastedNotes(had, [{ id: "a", text: "other" }, { id: "c", text: "C" }, { id: "b", text: "B" }]).footnotes)
      .toEqual([{ id: "a", text: "mine" }, { id: "c", text: "C" }, { id: "b", text: "B" }]);
    expect(had.footnotes).toHaveLength(1);
    expect(addPastedNotes(undefined, [{ id: "a", text: "A" }])).toEqual({ ...emptyResearch(), footnotes: [{ id: "a", text: "A" }] });
  });

  it("markers are found in nested lists and in table cells", () => {
    const list = { type: "bulletList", content: [{ type: "listItem", content: [para(mark("a")), { type: "orderedList", content: [{ type: "listItem", content: [para(mark("b"))] }] }] }] };
    const table = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [para(mark("c"))] }] }] };
    expect(markerIdsIn({ type: "doc", content: [list, table] })).toEqual(new Set(["a", "b", "c"]));
  });

  it("the rider adds a note whose marker is in its section and leaves out one whose marker is gone", () => {
    const base = newProject("T");
    const [first] = base.entries;
    const p: Project = { ...base, entries: [{ ...first, content: { type: "doc", content: [para(mark("here"))] } }, { ...first, id: "other", content: { type: "doc", content: [para(mark("there"))] } }] };
    const rider = notesRider(first.id, [{ id: "here", text: "H" }, { id: "there", text: "T" }, { id: "gone", text: "G" }]);
    expect(rider.label).toBe("Paste");
    expect(rider.amend(p, (pos) => pos).research!.footnotes).toEqual([{ id: "here", text: "H" }]);
    expect(notesRider(first.id, [{ id: "gone", text: "G" }]).amend(p, (pos) => pos)).toBe(p);
  });
});
