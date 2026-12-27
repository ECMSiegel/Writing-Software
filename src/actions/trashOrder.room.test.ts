import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerSaveSource } from "../app/saveGate";
import { type Project, entry, newProject } from "../model";
import { type Change, SaveQueue, journalKey } from "../save-queue";
import { trashInOrder } from "./trashOrder";

// Review round 2: with no room left in a browser, the move to Recently deleted goes on without its safety version, but
// never for a project with writing that is not stored.

let kind = "web";
vi.mock("../storeHomes/home", () => ({ home: () => ({ kind }) }));

const noRoom = () => new Error("no room", { cause: { name: "QuotaExceededError" } });
const project = (title: string): Project => {
  const p = newProject(title);
  p.entries = [entry("section", "One")];
  p.order = [p.entries[0].id];
  return p;
};
const kept = new Map<string, string>();
const storageFake = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
  keys: () => [...kept.keys()],
};

let release: () => void;
beforeEach(() => {
  kind = "web";
  kept.clear();
  vi.stubGlobal("localStorage", new Proxy(storageFake, { ownKeys: () => [...kept.keys()],
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
});
afterEach(() => {
  release?.();
  vi.unstubAllGlobals();
});

/** A queue whose saves of `full` find no room, with one edit of it waiting; `error` is what they are refused with. */
function setup(error: () => Error = noRoom, journal = storageFake) {
  const writing = project("Writing");
  const old = project("Old");
  const queue = new SaveQueue(async (change: Change) => {
    if (change.header.id === writing.id) throw error();
  }, journal, () => {});
  release = registerSaveSource({ queue, open: () => [writing] });
  queue.enqueue(writing);
  return { writing, old, queue };
}

/** The steps as App gives them; the safety version finds no room either. */
async function trash(id: string, queue: SaveQueue) {
  const setAside = vi.fn(async () => true);
  const done = trashInOrder(id, {
    flush: () => queue.flush(),
    snapshot: async () => { throw noRoom(); },
    setAside,
    afterSetAside: () => {},
  });
  await done.catch(() => {});
  return setAside.mock.calls.length;
}

describe("trashInOrder with no room", () => {
  it("moves another project, though one has writing that cannot be saved", async () => {
    const { old, queue } = setup();
    expect(await trash(old.id, queue)).toBe(1);
  });

  it("never moves the project whose writing is not stored", async () => {
    const { writing, queue } = setup();
    expect(await trash(writing.id, queue)).toBe(0);
  });

  it("never moves it either when the journal took nothing and the words are only in memory", async () => {
    const { writing, queue } = setup(noRoom, { ...storageFake, setItem: () => { throw noRoom(); } });
    expect(kept.size).toBe(0);
    expect(await trash(writing.id, queue)).toBe(0);
  });

  it("never moves a project with a recovery journal left from before", async () => {
    const { old, queue } = setup();
    kept.set(journalKey(old.id), "{}");
    expect(await trash(old.id, queue)).toBe(0);
  });

  it("stops as before at any other fault, and in the Mac app", async () => {
    const other = setup(() => new Error("broken"));
    expect(await trash(other.old.id, other.queue)).toBe(0);
    release();
    kind = "mac";
    const mac = setup();
    expect(await trash(mac.old.id, mac.queue)).toBe(0);
  });
});
