import { describe, expect, it } from "vitest";
import { registerSaveSource, saveEverything } from "./app/saveGate";
import { newProject } from "./model";
import { journalKey, SaveQueue, scanJournals, wordsOf } from "./save-queue";

/** What a browser throws when it has no room, in its own words. */
const full = () => new DOMException("The quota has been exceeded.", "QuotaExceededError");
const journal = () => {
  const held = new Map<string, string>();
  return {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
    removeItem: (key: string) => void held.delete(key),
    keys: () => [...held.keys()],
  };
};

describe("what a writer is told is in plain words", () => {
  it("a damaged journal says no program text", () => {
    const [damaged] = scanJournals([[journalKey("corrupt-key"), "{not json"]]).damaged;
    expect(wordsOf(damaged)).toBe("This journal cannot be read. Export keeps a copy of it.");
    // The program's own account stays on the error, off the screen.
    expect(damaged.message).toContain("SyntaxError");
  });

  it("a full browser is told in the app's own sentence, not the browser's", () => {
    expect(wordsOf(full())).toMatch(/^This browser has no room left to save\./);
    expect(wordsOf(full())).not.toContain("quota");
  });

  it("... also in what another tab is told when its writing could not be saved", async () => {
    const queue = new SaveQueue(async () => {
      throw full();
    }, journal(), () => {});
    const project = newProject("Tides");
    queue.enqueue({ ...project, revision: project.revision + 1 });
    const stop = registerSaveSource({ queue, open: () => [{ id: project.id, title: project.title }] });
    const answer = await saveEverything();
    stop();
    expect(answer).toMatchObject({ saved: false });
    const message = (answer as { message: string }).message;
    expect(message).toMatch(/^Your writing in “Tides” could not be saved: This browser has no room left to save\./);
    expect(message).not.toContain("quota");
  });
});
