import { describe, expect, it } from "vitest";
import { leftoverJournals, wipeKeys } from "./wipe";

/** Like the real one, Object.keys() of it gives the stored keys and nothing else. */
function memoryStorage(data: Record<string, string>): Storage {
  return Object.defineProperties({ ...data }, {
    getItem: { value(this: Record<string, string>, k: string) { return this[k] ?? null; } },
  }) as unknown as Storage;
}

describe("wipeKeys", () => {
  it("removes journals, last-copy records and settings, and keeps what is not ours", () => {
    const ours = [
      "folio.recovery.p", "folio.recovery-entry.p.a.x", "folio.web.lastCopy.p", "folio.workspace.settings",
      "personal-word.templates",
    ];
    const theirs = ["other", "xfolio.recovery.p", "folio", "personal-word", "writing.scrollThroughSections"];
    expect(wipeKeys([...theirs, ...ours])).toEqual(ours);
  });
});

describe("leftoverJournals", () => {
  it("finds one copy per project, sections with no header among them", () => {
    const found = leftoverJournals(memoryStorage({
      "folio.recovery.one": "not JSON at all",
      "folio.recovery-entry.one.a": "A",
      "folio.recovery-entry.one.b.x": "B",
      "folio.recovery-entry.two.a": "stray",
      "folio.web.lastCopy.one": "{}",
      "folio.recoveryother": "not a journal",
    }));
    expect(found.map(({ projectId, header, entries }) => ({ projectId, header, entries }))).toEqual([
      { projectId: "one", header: "not JSON at all",
        entries: { "folio.recovery-entry.one.a": "A", "folio.recovery-entry.one.b.x": "B" } },
      { projectId: "two", header: "", entries: { "folio.recovery-entry.two.a": "stray" } },
    ]);
  });
  it("is empty without a journal", () => {
    expect(leftoverJournals(memoryStorage({ "folio.workspace.settings": "{}" }))).toEqual([]);
  });
});
