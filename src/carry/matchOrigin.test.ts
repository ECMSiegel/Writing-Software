import { describe, expect, it } from "vitest";
import { classify, type Local } from "./matchOrigin";

const file = { fingerprint: "fp1:theirs", manifest: { originId: "line", basedOn: "fp1:mine" } as never };
/** The one project of the line, unchanged since the file was made from it: everything Replace needs. */
const mine = (change: Partial<Local> = {}): Local => ({
  id: "here", revision: 4, fingerprint: "fp1:mine", memory: { originId: "line", revision: 4 },
  hasJournal: false, isOpen: false, ...change,
});
const asked = (locals: Local[], canReplace = true) => classify(file, locals, { canReplace });
const keepBoth = { kind: "fork", ids: ["here"] };

describe("what a returning file is to the projects here", () => {
  it("is unrelated where nothing came from the same place", () => {
    expect(asked([])).toEqual({ kind: "unrelated" });
  });

  it("is the same where a project's writing is the file's", () => {
    expect(asked([mine({ fingerprint: "fp1:theirs" })])).toEqual({ kind: "same", id: "here" });
    // Even where it could not be replaced.
    expect(asked([mine({ fingerprint: "fp1:theirs", hasJournal: true, isOpen: true, memory: null })], false))
      .toEqual({ kind: "same", id: "here" });
  });

  it("is newer where the one project of the line has not moved since the file was made from it", () => {
    expect(asked([mine()])).toEqual({ kind: "newer", id: "here" });
  });

  it.each<[string, Partial<Local>]>([
    ["its writing changed here", { fingerprint: "fp1:changed" }],
    ["it cannot be read", { fingerprint: null, revision: null }],
    ["it was saved since", { revision: 5 }],
    ["writing of it waits in a journal", { hasJournal: true }],
    ["the memory of it is lost", { memory: null }],
    ["the memory is of another line", { memory: { originId: "other", revision: 4 } }],
  ])("keeps both where %s", (_why, change) => {
    expect(asked([mine(change)])).toEqual(keepBoth);
  });

  it("keeps both where two projects are of the line, whichever could be replaced", () => {
    expect(asked([mine(), mine({ id: "copy", fingerprint: "fp1:other", memory: null })]))
      .toEqual({ kind: "fork", ids: ["here", "copy"] });
  });

  it("says an open tab is in the way only when it is the only thing", () => {
    expect(asked([mine({ isOpen: true })])).toEqual({ ...keepBoth, openTab: true });
    expect(asked([mine({ isOpen: true, hasJournal: true })])).toEqual(keepBoth);
  });

  it("never answers newer where this home cannot replace", () => {
    expect(asked([mine()], false)).toEqual(keepBoth);
    expect(asked([mine({ isOpen: true })], false)).toEqual(keepBoth);
  });

  it("keeps both for a file made from no file", () => {
    const first = { ...file, manifest: { originId: "line" } as never };
    expect(classify(first, [mine({ fingerprint: null })], { canReplace: true })).toEqual(keepBoth);
  });
});
