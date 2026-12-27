import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDate } from "../dates";
import { describeLastCopy, type LastCopy, readCameIn, readLastCopy, writeCameIn, writeLastCopy } from "./lastCopy";
import { readSync, writeSync } from "./sync";

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const web = () => vi.stubEnv("VITE_FOLIO_HOME", "web");
const full = () => vi.stubGlobal("localStorage", {
  getItem: () => null,
  setItem: () => {
    throw new Error("quota");
  },
});

describe("the sync record", () => {
  it("is kept under the project's own key", () => {
    const record = { originId: "o", revision: 4, receivedFp: "fp1:abc" };
    writeSync("p", record);
    expect([...stored.keys()]).toEqual(["folio.carry.sync.p"]);
    expect(readSync("p")).toEqual(record);
    expect(readSync("q")).toBeNull();
  });

  it.each(["not json", '{"originId":1,"revision":2}', '{"originId":"o","revision":"2"}',
    '{"originId":"o","revision":2,"receivedFp":5}'])("counts as none when it reads %s", (text) => {
    stored.set("folio.carry.sync.p", text);
    expect(readSync("p")).toBeNull();
  });

  it("is given up quietly when storage is full", () => {
    full();
    expect(() => writeSync("p", { originId: "o", revision: 1 })).not.toThrow();
  });
});

describe("the last copy", () => {
  const at = "2026-03-04T12:00:00.000Z";
  const on = formatDate(new Date(at));
  const copy = (outcome: LastCopy["outcome"]): LastCopy => ({ at, revision: 4, outcome });

  it("is noted in the web version only", () => {
    writeLastCopy("p", copy("handed"));
    expect(stored.size).toBe(0);
    web();
    writeLastCopy("p", copy("handed"));
    expect([...stored.keys()]).toEqual(["folio.web.lastCopy.p"]);
    expect(readLastCopy("p")).toEqual(copy("handed"));
  });

  it("counts as none when it cannot be read", () => {
    stored.set("folio.web.lastCopy.p", '{"at":"yesterday","revision":4,"outcome":"saved"}');
    expect(readLastCopy("p")).toBeNull();
  });

  it("is given up quietly when storage is full", () => {
    web();
    full();
    expect(() => writeLastCopy("p", copy("saved"))).not.toThrow();
  });

  it("says what happened, and whether the project changed since", () => {
    expect(describeLastCopy(null, 4)).toBe("No copy has been saved.");
    expect(describeLastCopy(copy("handed"), 4)).toBe(`A copy was handed to your browser on ${on}.`);
    expect(describeLastCopy(copy("saved"), 4)).toBe(`A copy was saved on ${on}.`);
    expect(describeLastCopy(copy("handed"), 5))
      .toBe(`A copy was handed to your browser on ${on}. You have changed the project since.`);
  });

  it("never calls the writing safe, backed up or protected", () => {
    for (const record of [null, copy("handed"), copy("saved")])
      for (const revision of [4, 5]) expect(describeLastCopy(record, revision)).not.toMatch(/safe|backed up|protected/i);
  });
});

describe("the revision a project came in at", () => {
  it("is noted in the web version only", () => {
    writeCameIn("p", 1);
    expect(stored.size).toBe(0);
    web();
    writeCameIn("p", 1);
    expect([...stored.keys()]).toEqual(["folio.web.cameIn.p"]);
    expect(readCameIn("p")).toBe(1);
    expect(readCameIn("q")).toBeNull();
  });

  it("counts as none when it cannot be read, and is given up quietly when storage is full", () => {
    stored.set("folio.web.cameIn.p", "one");
    expect(readCameIn("p")).toBeNull();
    web();
    full();
    expect(() => writeCameIn("p", 1)).not.toThrow();
  });
});
