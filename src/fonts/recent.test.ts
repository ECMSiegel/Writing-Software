import { describe, expect, it } from "vitest";
import {
  RECENT_FONTS_KEY,
  loadRecentFonts,
  pushRecentFont,
  recentFontOptions,
  saveRecentFonts,
} from "./recent";
import { memoryStorage } from "../test/memoryStorage";

const fakeStorage = (initial?: string) => memoryStorage(initial === undefined ? {} : { [RECENT_FONTS_KEY]: initial });

describe("pushRecentFont", () => {
  it("puts the newest first", () => {
    expect(pushRecentFont(["Georgia"], "Arial")).toEqual(["Arial", "Georgia"]);
  });
  it("de-duplicates with sameFont and moves the font to the front", () => {
    expect(pushRecentFont(["Arial", '"Times New Roman", serif'], "Times New Roman")).toEqual([
      "Times New Roman",
      "Arial",
    ]);
  });
  it("keeps at most five", () => {
    let list: string[] = [];
    for (const f of ["A", "B", "C", "D", "E", "F", "G"]) list = pushRecentFont(list, f);
    expect(list).toEqual(["G", "F", "E", "D", "C"]);
  });
});

describe("load and save", () => {
  it("round-trips", () => {
    const s = fakeStorage();
    saveRecentFonts(["Arial", "Georgia"], s);
    expect(loadRecentFonts(s)).toEqual(["Arial", "Georgia"]);
  });
  it("is empty when nothing is stored", () => {
    expect(loadRecentFonts(fakeStorage())).toEqual([]);
  });
  it("tolerates bad stored data", () => {
    expect(loadRecentFonts(fakeStorage("{not json"))).toEqual([]);
    expect(loadRecentFonts(fakeStorage('{"a":1}'))).toEqual([]);
    expect(loadRecentFonts(fakeStorage('["Arial", 3, null, "", "Arial", "Georgia"]'))).toEqual([
      "Arial",
      "Georgia",
    ]);
  });
  it("caps oversized stored lists", () => {
    const many = JSON.stringify(["a", "b", "c", "d", "e", "f", "g"]);
    expect(loadRecentFonts(fakeStorage(many))).toHaveLength(5);
  });
  it("survives storage that throws", () => {
    const bad = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadRecentFonts(bad)).toEqual([]);
    expect(() => saveRecentFonts(["Arial"], bad)).not.toThrow();
  });
});

describe("recentFontOptions", () => {
  const options = [
    { value: "Arial", label: "Arial" },
    { value: '"Times New Roman", serif', label: "Times New Roman" },
    { value: "Georgia", label: "Georgia" },
  ];
  it("returns the available options in recent order", () => {
    expect(recentFontOptions(["Georgia", "Times New Roman"], options)).toEqual([
      options[2],
      options[1],
    ]);
  });
  it("drops recent fonts that are no longer available", () => {
    expect(recentFontOptions(["Gone Font", "Arial"], options)).toEqual([options[0]]);
  });
  it("is empty with no recents", () => {
    expect(recentFontOptions([], options)).toEqual([]);
  });
});
