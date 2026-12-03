import { beforeEach, describe, expect, it } from "vitest";
import { clearRecent, forgetRecent, noteOpened, pruneRecent, recentProjects } from "./recent";

function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}

describe("recent projects", () => {
  let s: Storage;
  beforeEach(() => { s = fakeStorage(); });

  it("starts empty and puts the newest first", () => {
    expect(recentProjects(s)).toEqual([]);
    noteOpened("a", "Alpha", s);
    noteOpened("b", "Beta", s);
    expect(recentProjects(s)).toEqual([{ id: "b", title: "Beta" }, { id: "a", title: "Alpha" }]);
  });

  it("moves a reopened project to the front, once, with its latest title", () => {
    noteOpened("a", "Alpha", s);
    noteOpened("b", "Beta", s);
    noteOpened("a", "Alpha 2", s);
    expect(recentProjects(s)).toEqual([{ id: "a", title: "Alpha 2" }, { id: "b", title: "Beta" }]);
  });

  it("keeps the last eight", () => {
    for (let i = 1; i <= 10; i++) noteOpened(`p${i}`, `P${i}`, s);
    const list = recentProjects(s);
    expect(list).toHaveLength(8);
    expect(list[0].id).toBe("p10");
    expect(list[7].id).toBe("p3");
  });

  it("forgets one project and prunes ids that are no longer listed (Trash)", () => {
    noteOpened("a", "A", s);
    noteOpened("b", "B", s);
    noteOpened("c", "C", s);
    forgetRecent("b", s);
    expect(recentProjects(s).map((r) => r.id)).toEqual(["c", "a"]);
    pruneRecent(new Set(["a"]), s);
    expect(recentProjects(s).map((r) => r.id)).toEqual(["a"]);
  });

  it("Clear Menu empties only the list and leaves other keys alone", () => {
    s.setItem("folio.lastProject", "a");
    noteOpened("a", "A", s);
    clearRecent(s);
    expect(recentProjects(s)).toEqual([]);
    expect(s.getItem("folio.lastProject")).toBe("a");
  });

  it("ignores damaged stored data", () => {
    s.setItem("personal-word.recentProjects", "{not json");
    expect(recentProjects(s)).toEqual([]);
    s.setItem("personal-word.recentProjects", JSON.stringify([{ id: 5 }, { id: "ok", title: "Ok" }, null]));
    expect(recentProjects(s)).toEqual([{ id: "ok", title: "Ok" }]);
  });
});
