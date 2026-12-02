import { describe, expect, it } from "vitest";
import { trashInOrder } from "./trashOrder";

describe("trashInOrder", () => {
  it("saves first, then snapshots, sets aside, and only then cleans up", async () => {
    const log: string[] = [];
    const dated = await trashInOrder("p1", {
      flush: async () => { log.push("flush"); },
      snapshot: async () => { log.push("snapshot"); },
      setAside: async () => { log.push("setAside"); return true; },
      afterSetAside: () => { log.push("after"); },
    });
    expect(log).toEqual(["flush", "snapshot", "setAside", "after"]);
    expect(dated).toBe(true);
  });

  it("trashes nothing when the save fails", async () => {
    const log: string[] = [];
    await expect(trashInOrder("p1", {
      flush: async () => { throw new Error("disk full"); },
      snapshot: async () => { log.push("snapshot"); },
      setAside: async () => { log.push("setAside"); return true; },
      afterSetAside: () => { log.push("after"); },
    })).rejects.toThrow("disk full");
    expect(log).toEqual([]);
  });

  it("keeps the journal and tabs when setting aside fails", async () => {
    const log: string[] = [];
    await expect(trashInOrder("p1", {
      flush: async () => {},
      snapshot: async () => {},
      setAside: async () => { throw new Error("busy"); },
      afterSetAside: () => { log.push("after"); },
    })).rejects.toThrow("busy");
    expect(log).toEqual([]);
  });
});
