import { afterEach, describe, expect, it, vi } from "vitest";
import { entry, newProject, type Project } from "../model";
import { storage } from "../storage";
import { useEntryActions, type EntryActions } from "./useEntryActions";

afterEach(() => void vi.restoreAllMocks());

/** The actions on an open project. `refused`: edits are held from the safety snapshot on, as when Quit begins then. */
function setUp(refused: boolean) {
  const [one, two, three] = ["One", "Two", "Three"].map((title) => entry("section", title));
  const start: Project = {
    ...newProject("Book"), entries: [one, two, three], order: [one.id, two.id, three.id],
    groups: [{ id: "g", title: "Part" }], research: { sources: [{ id: "s", kind: "book", title: "Birds", authors: [] }], notes: [], footnotes: [] },
  };
  const current: { current: Project | null } = { current: start };
  const said: string[] = [], moved: string[] = [], steps: unknown[] = [];
  vi.spyOn(storage, "snapshot").mockResolvedValue("key");
  let done = Promise.resolve();
  const actions = useEntryActions({
    current, queue: { flush: async () => {} } as never,
    mutate: (change, _edit, undo) => {
      if (refused) return null;
      current.current = change(current.current!);
      return steps.push(undo?.discrete);
    },
    notifyUndo: (text) => said.push(text), run: (action) => (done = done.then(action)), setNotice: (text) => said.push(text),
    setNameDialog: () => {}, sectionScrollRef: { current: null }, splitRef: { current: null },
    setSplit: () => moved.push("split"), setActive: () => moved.push("active"), activeRef: { current: one.id }, survivingEntry: () => two.id,
  });
  const settled = async () => { for (let last; last !== done; ) await (last = done); };
  return { actions, start, current, said, moved, steps, settled };
}

const deletions: [string, (a: EntryActions, p: Project) => void, string][] = [
  ["a section", (a, p) => a.remove(p.entries[0]), "Deleted \u201cOne\u201d"],
  ["two sections", (a, p) => a.removeMany(p.entries.slice(0, 2)), "Deleted 2 sections"],
  ["a header", (a) => a.deleteTopSection("g"), "Deleted header \u201cPart\u201d. Its entries are in Manuscript."],
  ["a source", (a) => a.deleteSource("s"), "Deleted source \u201cBirds\u201d"],
];

describe("deleting", () => {
  it.each(deletions)("%s: says so, as a step of its own", async (_what, press, text) => {
    const { actions, start, said, steps, settled } = setUp(false);
    press(actions, start);
    await settled();
    expect(said).toEqual([text]);
    expect(steps).toEqual([true]);
  });

  it.each(deletions)("%s: a refused change is not said to be done, and the page stays where it is", async (_what, press) => {
    const { actions, start, current, said, moved, settled } = setUp(true);
    press(actions, start);
    await settled();
    expect(current.current).toBe(start);
    expect(said).toEqual([]);
    expect(moved).toEqual([]);
  });
});
