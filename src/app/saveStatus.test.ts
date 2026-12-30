import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { newProject, type Project } from "../model";
import { SaveQueue, type SaveStatus } from "../save-queue";
import { errorAlone, onSaveStatus, saveStatusNow, setSaveStatus } from "./saveStatus";

beforeEach(() => {
  vi.useFakeTimers();
  setSaveStatus({ state: "saved" });
});
afterEach(() => vi.useRealTimers());

const shown = (s: SaveStatus) => s.state + (s.message ? ": " + s.message : "");
/** Everything a listener is told from now on, the status it starts with first. */
function heard(seen?: (s: SaveStatus) => SaveStatus) {
  const list: string[] = [];
  return { list, stop: onSaveStatus((s) => void list.push(shown(s)), seen) };
}

it("saying the same twice tells nobody; an error with other words does", () => {
  const all = heard();
  for (const s of [{ state: "saved" }, { state: "error", message: "full" }, { state: "error", message: "full" }, { state: "error", message: "gone" }] as SaveStatus[])
    setSaveStatus(s);
  expect(all.list).toEqual(["saved", "error: full", "error: gone"]);
  all.stop();
  setSaveStatus({ state: "saved" });
  expect(all.list).toHaveLength(3);
  expect(saveStatusNow()).toEqual({ state: "saved" });
});

it("who hears errors alone is not told of a save that works, and is told when an error is over", () => {
  const app = heard(errorAlone);
  const say = (...states: SaveStatus["state"][]) => states.forEach((state) => setSaveStatus({ state, ...(state === "error" && { message: "full" }) }));
  say("pending", "saving", "saved", "pending", "saving", "saved");
  expect(app.list).toEqual(["saved"]);
  say("pending", "saving", "error", "saving", "error", "pending", "saving", "saved");
  expect(app.list).toEqual(["saved", "error: full", "saved", "error: full", "saved"]);
  app.stop();
});

/** The same numbers for the same seed. */
const numbers = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 2 ** 24;

it("whatever the store does, the mark is told each state the queue says, in order, and App each error and its end", async () => {
  const met = new Set<string>();
  for (let seed = 1; seed <= 300; seed++) {
    const next = numbers(seed);
    const said: SaveStatus[] = [{ state: "saved" }];
    setSaveStatus({ state: "saved" });
    const mark = heard();
    const app = heard(errorAlone);
    const kept = new Map<string, string>();
    let noRoom = false;
    const queue = new SaveQueue(
      () => new Promise((done, fail) => {
        const refused = next() < 0.35 ? ["database or disk is full", "locked"][Math.floor(next() * 2)] : "";
        setTimeout(() => (refused ? fail(refused) : done()), [0, 40, 2_000][Math.floor(next() * 3)]);
      }),
      {
        getItem: (k) => kept.get(k) ?? null,
        setItem: (k, v) => { if (noRoom) throw new Error("full"); kept.set(k, v); },
        removeItem: (k) => void kept.delete(k),
        keys: () => [...kept.keys()],
      },
      (s) => { said.push(s); setSaveStatus(s); expect(saveStatusNow()).toEqual(s); },
    );
    const projects: Project[] = [newProject("One"), newProject("Two")];
    for (const p of projects) queue.open(p.id, p);
    for (let step = 0; step < 12; step++) {
      const at = next() < 0.8 ? 0 : 1;
      if (next() < 0.1) noRoom = !noRoom;
      if (next() < 0.3) void queue.flush().catch(() => {}); // the window is left, or Retry
      else {
        const p = projects[at];
        projects[at] = { ...p, revision: p.revision + 1, entries: p.entries.map((e, i) => (i ? e : { ...e, text: e.text + "x" })) };
        queue.enqueue(projects[at]);
      }
      await vi.advanceTimersByTimeAsync([0, 30, 260, 2_500][Math.floor(next() * 4)]);
    }
    await vi.advanceTimersByTimeAsync(20_000);
    const once = (list: string[]) => list.filter((s, i) => s !== list[i - 1]);
    expect(mark.list, `seed ${seed}`).toEqual(once(said.map(shown)));
    expect(app.list, `seed ${seed}`).toEqual(once(said.map((s) => (s.state === "error" ? shown(s) : "saved"))));
    said.forEach((s) => met.add(shown(s)));
    mark.stop();
    app.stop();
  }
  expect([...met].sort()).toEqual([
    "error: Recovery journal is full or unavailable. Saving directly to disk…", "error: database or disk is full", "error: locked", "pending", "saved", "saving",
  ]);
});
