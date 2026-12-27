import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newProject, type Project } from "../model";
import {
  adoptTimeline, clearRedo, dropMarksOf, dropTimeline, endTypingVisit, findStep, marksToSteps, moveItem, newestEligible, onStepApplied,
  onTimelineDropped, pushMark, pushStep, redoAvailable, setKnownRevision, setMarkPort, timelineOf, trimMarks, undoAvailable, type Item, type Step,
} from "./timeline";

let p: Project;
let time = 0;
beforeEach(() => {
  p = newProject("Doc");
  time = 10_000;
  adoptTimeline(p);
});
afterEach(() => {
  setMarkPort(null);
  dropTimeline(p.id);
});

/** One change of the title, as a step. */
function push(label: string, { group, discrete, wait = 0 }: { group?: string; discrete?: boolean; wait?: number } = {}): number | null {
  time += wait;
  const before = p;
  p = { ...p, title: `${p.title}.`, revision: p.revision + 1 };
  setKnownRevision(p);
  return pushStep({ before, afterProject: p, label, at: time, group, discrete });
}
/** A typing step of an editor. Each is a turn of its own. */
async function type(editorId: string, sectionId = "s") {
  p = { ...p, revision: p.revision + 1 };
  setKnownRevision(p);
  pushMark(p.id, { sectionId, editorId, at: time });
  await null;
}
const labels = (items: Item[]) => items.map((item) => (item.kind === "step" ? item.label : item.editorId));
const done = () => labels(timelineOf(p.id).done);
const undone = () => labels(timelineOf(p.id).undone);
/** One press of undo or redo; `blocked` are the labels of the steps that cannot be done now. */
function press(blocked: string[] = [], dir: "undo" | "redo" = "undo"): string {
  const next = newestEligible(p.id, dir, (step) => (blocked.includes(step.label) ? "in the way" : null));
  if (!next) return "nothing";
  const [name] = labels([next.item]);
  if (next.why) return `${name}: ${next.why}${next.more ? ", more" : ""}`;
  moveItem(p.id, next.item, dir);
  return name;
}
const screen = (...ids: string[]) =>
  setMarkPort({ onScreen: (id) => ids.includes(id), canStep: () => true, undo: () => true, redo: () => true, syncContent: () => [] });

describe("folding", () => {
  it("fold: same group joins with no time limit only for footnote and lookup groups", () => {
    const first = push("Edit note", { group: "footnote:a" });
    expect(push("Edit note", { group: "footnote:a", wait: 60_000 })).toBe(first);
    expect(done()).toEqual(["Edit note"]);
    push("Edit note", { group: "note:a" });
    push("Edit note", { group: "note:a", wait: 900 });
    expect(done()).toHaveLength(2);
    push("Edit note", { group: "note:a", wait: 1001 });
    expect(done()).toHaveLength(3);
    push("Edit note", { group: "footnote:b" });
    expect(done()).toHaveLength(4);
    const source = push("Add source", { group: "lookup:a" });
    expect(push("Add source", { group: "lookup:a", wait: 60_000 })).toBe(source);
    expect(push("Add source", { group: "lookup:b" })).not.toBe(source);
  });

  it("two visits to one note are two steps", () => {
    push("Edit note", { group: "footnote:a" });
    endTypingVisit();
    push("Edit note", { group: "footnote:a" });
    push("Edit note", { group: "footnote:a" });
    expect(done()).toEqual(["Edit note", "Edit note"]);
  });

  it("a folded step goes back to the project before its first change", () => {
    push("Ruler: top");
    push("Ruler: top", { wait: 500 });
    expect((timelineOf(p.id).done[0] as Step).patch.changes).toEqual([{ kind: "field", path: "title", before: "Doc", after: "Doc.." }]);
  });

  it("a step after a mark does not fold into the step before the mark", async () => {
    push("Edit note", { group: "footnote:a" });
    await type("e");
    push("Edit note", { group: "footnote:a" });
    expect(done()).toEqual(["Edit note", "e", "Edit note"]);
  });

  it("a change without a step in between keeps two changes apart", () => {
    push("Ruler: top");
    p = { ...p, revision: p.revision + 1 };
    push("Ruler: top");
    expect(done()).toHaveLength(2);
  });

  it("a discrete step folds with nothing, and a change that changed nothing is no step", () => {
    push("Move to Fragments", { discrete: true });
    push("Move to Fragments", { discrete: true });
    push("Move to Fragments");
    expect(done()).toHaveLength(3);
    expect(pushStep({ before: p, afterProject: { ...p, revision: p.revision + 1 }, label: "Nothing", at: time })).toBeNull();
    expect(done()).toHaveLength(3);
  });
});

describe("which item a press takes", () => {
  it("a refused step takes one press, the next press takes the older step, and the refused one works once its way is clear", () => {
    push("old");
    push("older one", { wait: 1 });
    push("new", { wait: 1 });
    expect(press(["new"])).toBe("new: in the way, more");
    expect(press(["new"])).toBe("older one");
    expect(done()).toEqual(["old", "new"]);
    expect(press()).toBe("new");
    expect(undone()).toEqual(["older one", "new"]);
    expect(press([], "redo")).toBe("new");
  });

  it("with only refused steps left the reason is given again", () => {
    push("a");
    push("b");
    expect(press(["a", "b"])).toBe("b: in the way");
    expect(press(["a", "b"])).toBe("a: in the way");
    expect(press(["a", "b"])).toBe("b: in the way");
    expect(press(["a", "b"])).toBe("b: in the way");
    expect(done()).toEqual(["a", "b"]);
  });

  it("an off-screen mark stays in place and is passed", async () => {
    screen("left");
    await type("left");
    await type("right");
    expect(press()).toBe("left");
    expect(press()).toBe("nothing");
    expect(done()).toEqual(["right"]);
    expect(undoAvailable(p.id)).toBe(false);
    screen("left", "right");
    expect(undoAvailable(p.id)).toBe(true);
    expect(press()).toBe("right");
  });

  it("without the editors' port there are only steps", async () => {
    push("a");
    await type("e");
    expect(press()).toBe("a");
    expect(undoAvailable(p.id)).toBe(false);
    expect(redoAvailable(p.id)).toBe(true);
  });

  it("a step that holds an editor's change waits for what that editor did since", async () => {
    screen("e", "other");
    pushMark(p.id, { sectionId: "s", editorId: "e", at: time });
    const id = push("Delete footnote")!;
    expect(done()).toEqual(["Delete footnote"]);
    expect((timelineOf(p.id).done[0] as Step).events).toEqual([{ sectionId: "s", editorId: "e" }]);
    await type("e");
    expect(findStep(p.id, id)).toMatchObject({ waits: true });
    await type("other");
    expect(press()).toBe("other");
    expect(press()).toBe("e");
    expect(findStep(p.id, id)).toMatchObject({ waits: false });
    expect(press()).toBe("Delete footnote");
    expect(findStep(p.id, id)).toBeNull();
  });
});

describe("what a history keeps", () => {
  it("adopt keeps the list at the same revision and empties it at another", () => {
    push("a");
    adoptTimeline(p);
    expect(done()).toEqual(["a"]);
    adoptTimeline({ ...p, revision: p.revision + 1 });
    expect(done()).toEqual([]);
  });

  it("undoStep of a step that is gone returns false", () => {
    const id = push("a")!;
    expect(findStep(p.id, id)).not.toBeNull();
    press();
    expect(findStep(p.id, id)).toBeNull();
    dropTimeline(p.id);
    expect(findStep(p.id, id)).toBeNull();
  });

  it("a hundred steps; the marks an old step stood on leave with it, other editors' marks stay", async () => {
    await type("e");
    await type("other");
    pushMark(p.id, { sectionId: "s", editorId: "e", at: time });
    push("first");
    for (let i = 0; i < 99; i++) push(`step ${i}`);
    expect(done()).toHaveLength(102);
    push("one more");
    expect(done().slice(0, 2)).toEqual(["other", "step 0"]);
    expect(done().filter((label) => label !== "other")).toHaveLength(100);
  });

  it("an editor keeps its own number of typing steps", async () => {
    for (let i = 0; i < 4; i++) await type("e");
    await type("other");
    trimMarks(p.id, "s", "e", 2);
    expect(done()).toEqual(["e", "e", "other"]);
  });

  it("an editor that closes takes its marks and its share of the steps, and the steps stay", async () => {
    screen("e");
    await type("e");
    pushMark(p.id, { sectionId: "s", editorId: "e", at: time });
    push("Delete footnote");
    dropMarksOf("e");
    expect(done()).toEqual(["Delete footnote"]);
    expect((timelineOf(p.id).done[0] as Step).events).toBeUndefined();
  });

  it("a new step and typing end redo", async () => {
    push("a");
    press();
    push("b");
    expect(undone()).toEqual([]);
    press();
    await type("e");
    expect(undone()).toEqual([]);
    push("c");
    press();
    clearRedo(p.id);
    expect(redoAvailable(p.id)).toBe(false);
  });

  it("tells what happened to a step, and that a history is gone", () => {
    const seen: string[] = [];
    const offs = [onStepApplied((e) => seen.push(`${e.kind} ${e.stepId}`)), onTimelineDropped((id) => seen.push(`dropped ${id === p.id}`))];
    const id = push("a");
    press();
    press([], "redo");
    dropTimeline(p.id);
    offs.forEach((off) => off());
    expect(seen).toEqual([`push ${id}`, `undo ${id}`, `redo ${id}`, "dropped true"]);
  });
});

describe("typing whose editor a step takes away", () => {
  const patch = { changes: [{ kind: "field" as const, path: "title", before: "", after: "x" }], places: { before: new Map(), after: new Map() } };
  const items = () => [done(), undone()];

  it("becomes steps in the same places where it is known what it changed; the rest goes with the editor", async () => {
    await type("a");
    await type("b");
    await type("a");
    push("Rename");
    await type("a");
    const t = timelineOf(p.id);
    [t.done, t.undone] = [t.done.slice(0, 3).map((item, i) => (i && item.kind === "mark" ? { ...item, patch } : item)),
      t.done.slice(3).map((item) => (item.kind === "mark" ? { ...item, patch } : item))];
    marksToSteps(p.id, (mark) => mark.editorId === "a");
    dropMarksOf("a");
    expect(items()).toEqual([["b", "Typing"], ["Rename", "Typing"]]);
  });

  it("counts for the limit of 100 steps from the next step on", async () => {
    for (let i = 0; i < 130; i++) await type("a");
    const t = timelineOf(p.id);
    t.done = t.done.map((item) => (item.kind === "mark" ? { ...item, patch } : item));
    marksToSteps(p.id, () => true);
    push("Rename");
    expect(items()[0]).toEqual([...Array(99).fill("Typing"), "Rename"]);
  });
});
