import { describe, expect, it } from "vitest";
import { clampBrightness, readBrightness, writeBrightness } from "./brightness";

/** One storage that can be filled, blocked or damaged, as a browser's localStorage can. */
class MemoryStore {
  data = new Map<string, string>();
  throwsOnRead = false;
  throwsOnWrite = false;
  getItem(key: string): string | null {
    if (this.throwsOnRead) throw new Error("blocked");
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  setItem(key: string, value: string) {
    if (this.throwsOnWrite) throw new Error("full");
    this.data.set(key, value);
  }
}

const KEY = "folio.pdf.brightness";
const store = () => new MemoryStore();
const asRead = (s: MemoryStore) => s as Pick<Storage, "getItem">;
const asWrite = (s: MemoryStore) => s as Pick<Storage, "getItem" | "setItem">;

describe("clampBrightness", () => {
  it("keeps the slider's own values as they are", () => {
    for (const n of [25, 30, 60, 95, 100]) expect(clampBrightness(n)).toBe(n);
  });
  it("clamps into 25 to 100", () => {
    expect(clampBrightness(-5)).toBe(25);
    expect(clampBrightness(0)).toBe(25);
    expect(clampBrightness(24)).toBe(25);
    expect(clampBrightness(101)).toBe(100);
    expect(clampBrightness(1000)).toBe(100);
  });
  it("snaps to the 5-step grid", () => {
    expect(clampBrightness(63)).toBe(65);
    expect(clampBrightness(58)).toBe(60);
    expect(clampBrightness(97)).toBe(95);
  });
  it("never throws on a value that is not a number", () => {
    expect(clampBrightness(Number.NaN)).toBe(100);
    expect(clampBrightness(Number.POSITIVE_INFINITY)).toBe(100);
  });
});

describe("readBrightness", () => {
  it("reads 100 when nothing is stored", () => {
    expect(readBrightness(asRead(store()), "a1")).toBe(100);
  });
  it("reads what writeBrightness wrote", () => {
    const s = store();
    writeBrightness(asWrite(s), "a1", 60);
    expect(readBrightness(asRead(s), "a1")).toBe(60);
  });
  it("keeps one value per PDF", () => {
    const s = store();
    writeBrightness(asWrite(s), "a1", 60);
    writeBrightness(asWrite(s), "b2", 80);
    expect(readBrightness(asRead(s), "a1")).toBe(60);
    expect(readBrightness(asRead(s), "b2")).toBe(80);
  });
  it("reads 100 from damaged text and never throws", () => {
    const s = store();
    s.data.set(KEY, "{ this is not json");
    expect(readBrightness(asRead(s), "a1")).toBe(100);
    s.data.set(KEY, "[1, 2, 3]");
    expect(readBrightness(asRead(s), "a1")).toBe(100);
    s.data.set(KEY, "42");
    expect(readBrightness(asRead(s), "a1")).toBe(100);
  });
  it("reads 100 from an entry that is not a percent", () => {
    const s = store();
    s.data.set(KEY, JSON.stringify({ a1: "blue", a2: null, a3: 0, a4: 10, a5: 200, a6: true }));
    for (const id of ["a1", "a2", "a3", "a4", "a5", "a6", "toString", "__proto__", "constructor"]) {
      expect(readBrightness(asRead(s), id), id).toBe(100);
    }
  });
  it("reads 100 when the store itself throws", () => {
    const s = store();
    s.throwsOnRead = true;
    expect(readBrightness(asRead(s), "a1")).toBe(100);
  });
});

describe("writeBrightness", () => {
  it("stores a map of asset id to percent", () => {
    const s = store();
    writeBrightness(asWrite(s), "a1", 60);
    expect(JSON.parse(s.data.get(KEY)!)).toEqual({ a1: 60 });
  });
  it("clamps and snaps what it stores", () => {
    const s = store();
    writeBrightness(asWrite(s), "a1", 200);
    expect(readBrightness(asRead(s), "a1")).toBe(100);
    writeBrightness(asWrite(s), "a1", 63);
    expect(readBrightness(asRead(s), "a1")).toBe(65);
  });
  it("removes the entry at 100", () => {
    const s = store();
    writeBrightness(asWrite(s), "a1", 60);
    writeBrightness(asWrite(s), "a1", 100);
    expect(readBrightness(asRead(s), "a1")).toBe(100);
    expect(JSON.parse(s.data.get(KEY) ?? "{}")).toEqual({});
  });
  it("recovers from damaged text by writing a fresh map", () => {
    const s = store();
    s.data.set(KEY, "not json at all");
    writeBrightness(asWrite(s), "a1", 60);
    expect(readBrightness(asRead(s), "a1")).toBe(60);
    expect(JSON.parse(s.data.get(KEY)!)).toEqual({ a1: 60 });
  });
  it("keeps every other entry when one PDF changes", () => {
    const s = store();
    writeBrightness(asWrite(s), "a1", 60);
    writeBrightness(asWrite(s), "b2", 80);
    writeBrightness(asWrite(s), "a1", 40);
    expect(JSON.parse(s.data.get(KEY)!)).toEqual({ b2: 80, a1: 40 });
  });
  it("never throws when the store is full, and stores nothing", () => {
    const s = store();
    s.throwsOnWrite = true;
    expect(() => writeBrightness(asWrite(s), "a1", 60)).not.toThrow();
    expect(s.data.has(KEY)).toBe(false);
  });
  it("never throws when reading back what it means to change fails", () => {
    const s = store();
    s.throwsOnRead = true;
    expect(() => writeBrightness(asWrite(s), "a1", 60)).not.toThrow();
  });
  it("keeps at most 200 PDFs, dropping the oldest", () => {
    const s = store();
    for (let i = 1; i <= 205; i++) writeBrightness(asWrite(s), `a${i}`, 60);
    const kept = JSON.parse(s.data.get(KEY)!) as Record<string, number>;
    expect(Object.keys(kept)).toHaveLength(200);
    expect(kept.a1).toBeUndefined();
    expect(kept.a5).toBeUndefined();
    expect(kept.a6).toBe(60);
    expect(kept.a205).toBe(60);
  });
  it("a PDF dimmed again becomes the newest, so a different one is dropped", () => {
    const s = store();
    for (let i = 1; i <= 200; i++) writeBrightness(asWrite(s), `a${i}`, 60);
    writeBrightness(asWrite(s), "a1", 60);
    writeBrightness(asWrite(s), "a201", 80);
    const kept = JSON.parse(s.data.get(KEY)!) as Record<string, number>;
    expect(Object.keys(kept)).toHaveLength(200);
    expect(kept.a1).toBe(60);
    expect(kept.a2).toBeUndefined();
    expect(kept.a201).toBe(80);
  });
});
