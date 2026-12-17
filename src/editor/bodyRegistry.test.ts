import { describe, expect, it } from "vitest";
import type { Editor } from "@tiptap/react";
import { addBody, dropBody, setBody, type BodyMap } from "./bodyRegistry";

// SC-6: the shell's record of its live bodies, one slot per section, each owned by one mount (generation).
const fakeEditor = (name: string) => ({ name }) as unknown as Editor;

describe("bodyRegistry (SC-6)", () => {
  it("a new generation is registered explicitly, empty", () => {
    const map = addBody({}, "a", 1);
    expect(map.a).toEqual({ editor: null, mount: 1, sheets: 1, overlong: false });
  });
  it("setBody merges a patch only for the same generation", () => {
    const ed = fakeEditor("one");
    let map: BodyMap = addBody({}, "a", 1);
    map = setBody(map, "a", { mount: 1, editor: ed, sheets: 3 });
    expect(map.a).toEqual({ editor: ed, mount: 1, sheets: 3, overlong: false });
    const before = map;
    expect(setBody(map, "a", { mount: 2, overlong: true })).toBe(before); // another generation: nothing
    expect(setBody(map, "b", { mount: 1, sheets: 9 })).toBe(before); // never registered: nothing
  });
  it("setBody returns the same map when nothing changes", () => {
    const map = setBody(addBody({}, "a", 1), "a", { mount: 1, sheets: 2 });
    expect(setBody(map, "a", { mount: 1, sheets: 2 })).toBe(map);
  });
  it("a replacement generation starts empty; the old one cannot patch it", () => {
    let map: BodyMap = setBody(addBody({}, "a", 1), "a", { mount: 1, editor: fakeEditor("old"), sheets: 4 });
    map = addBody(map, "a", 2);
    expect(map.a).toEqual({ editor: null, mount: 2, sheets: 1, overlong: false });
    expect(setBody(map, "a", { mount: 1, editor: null, sheets: 7 })).toBe(map);
  });
  it("dropBody removes the slot only when it holds that mount: a retired body's late cleanup leaves its replacement", () => {
    const fresh = fakeEditor("new");
    let map: BodyMap = addBody({}, "a", 1);
    map = addBody(map, "a", 2); // same entry, project and epoch: a replacement
    map = setBody(map, "a", { mount: 2, editor: fresh });
    const kept = dropBody(map, "a", 1); // mount 1's cleanup arrives late
    expect(kept).toBe(map);
    expect(kept.a.editor).toBe(fresh);
    const gone = dropBody(map, "a", 2);
    expect(gone.a).toBeUndefined();
    expect(dropBody(gone, "a", 2)).toBe(gone); // a repeated cleanup is ignored
  });
  it("other sections are untouched", () => {
    let map: BodyMap = addBody(addBody({}, "a", 1), "b", 2);
    map = setBody(map, "a", { mount: 1, sheets: 5 });
    map = dropBody(map, "a", 1);
    expect(Object.keys(map)).toEqual(["b"]);
    expect(map.b).toEqual({ editor: null, mount: 2, sheets: 1, overlong: false });
  });
});
