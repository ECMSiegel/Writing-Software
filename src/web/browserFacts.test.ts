import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ONLY_COPY, webWarnings } from "./warnings";

const stored = { revision: 5 };
let sync: { originId: string; revision: number; receivedFp?: string } | null = null;
let cameIn: number | null = null;
let journal = false;
let last: { at: string; revision: number; outcome: "handed" } | null = null;
vi.mock("../storage", () => ({
  storage: { list: async () => ({ projects: [{ id: "p", title: "Book", updatedAt: "2026-12-01T00:00:00.000Z" }] }) },
}));
vi.mock("../storeHomes/home", () => ({ home: () => ({ kind: "web", loadRaw: async () => stored }) }));
vi.mock("../carry/sync", () => ({ readSync: () => sync }));
vi.mock("../carry/lastCopy", () => ({ readLastCopy: () => last, readCameIn: () => cameIn }));
vi.mock("../app/sessionState", () => ({ hasJournal: () => journal }));
vi.mock("./persist", () => ({ persisted: async () => true, storageEstimate: async () => null }));

const { readBrowserFacts } = await import("./browserFacts");
const said = async () => webWarnings(await readBrowserFacts(), Date.parse("2026-12-24T00:00:00.000Z"));
const BARE = "“Book” has changes with no copy.";

beforeEach(() => {
  vi.stubGlobal("navigator", { onLine: true, userAgent: "test" });
  stored.revision = 5;
  sync = last = cameIn = null;
  journal = false;
});

describe("a project brought in from a file", () => {
  it("is not called the only copy while it is as it was brought in", async () => {
    sync = { originId: "o", revision: 5, receivedFp: "f" };
    expect(await said()).toEqual([]);
    // Replace, when the last copy this browser made is over a week old.
    last = { at: "2026-11-01T00:00:00.000Z", revision: 2, outcome: "handed" };
    expect(await said()).toEqual([]);
  });

  it("is told of as before once it has been changed", async () => {
    sync = { originId: "o", revision: 4, receivedFp: "f" };
    expect(await said()).toEqual([ONLY_COPY, BARE]);
  });

  it("is told of when what was changed waits in the recovery journal", async () => {
    sync = { originId: "o", revision: 5, receivedFp: "f" };
    journal = true;
    expect(await said()).toEqual([ONLY_COPY, BARE]);
  });

  it("is the same for a .json file and a backup folder, which leave no sync record", async () => {
    cameIn = 5;
    expect(await said()).toEqual([]);
    stored.revision = 6;
    expect(await said()).toEqual([ONLY_COPY, BARE]);
  });

  it("is told of as before when it came from no file", async () => {
    sync = { originId: "o", revision: 5 };
    expect(await said()).toEqual([ONLY_COPY, BARE]);
    sync = null;
    expect(await said()).toEqual([ONLY_COPY, BARE]);
  });
});

describe("a project Drive holds", () => {
  const drive = (revision: number) => vi.stubGlobal("localStorage", {
    getItem: () => JSON.stringify({ "writer@example.com": { fileId: "f", head: "h", revision, sentAt: Date.parse("2026-11-01T00:00:00.000Z") } }),
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is not called the only copy while Drive holds it as it is", async () => {
    drive(5);
    expect(await said()).toEqual([]);
  });

  it("is not called so of writing Drive has not confirmed", async () => {
    drive(4);
    expect(await said()).not.toEqual([]);
  });
});

describe("the Welcome project", () => {
  const welcome = () => {
    sync = { originId: "o", revision: 5, receivedFp: "f" };
    vi.stubGlobal("localStorage", { getItem: (key: string) => (key === "folio.web.welcomed" ? "p" : null) });
  };
  afterEach(() => vi.unstubAllGlobals());

  it("is nothing of the writer's own while it is as it was brought in", async () => {
    welcome();
    expect((await readBrowserFacts()).projects).toEqual([]);
  });

  it("is the writer's once it is changed", async () => {
    welcome();
    stored.revision = 6;
    expect(await said()).toEqual([ONLY_COPY, BARE]);
  });
});
