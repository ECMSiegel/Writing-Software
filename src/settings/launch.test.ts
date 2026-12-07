import { beforeEach, describe, expect, it } from "vitest";
import "./registry";
import { readSetting, useStorage, writeSetting } from "./store";
import { launch } from "./defs/launch";
import { importSetup } from "./setupFile";

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}
beforeEach(() => useStorage(fakeStorage()));

describe("the Launch setting after 'Resume where I stopped' was removed", () => {
  it("reads the old value 'resume' as the Projects page, from a typed value and from stored text", () => {
    expect(launch.parse("resume")).toBe("projects");
    expect(launch.legacy!.read(JSON.stringify("resume"))).toBe("projects");
  });
  it("writes only true or false to the old key", () => {
    expect(launch.legacy!.write("tabs", null)).toBe("true");
    expect(launch.legacy!.write("projects", null)).toBe("false");
  });
  it("offers two choices", () => {
    const control = launch.control as { options: { value: string }[] };
    expect(control.options.map((o) => o.value)).toEqual(["projects", "tabs"]);
  });
  it("loads a setup file carrying 'resume' as the Projects page", () => {
    writeSetting(launch, "tabs");
    const file = JSON.stringify({ format: "personal-word-setup", version: 1, settings: { "general.launch": "resume" }, shortcuts: {}, looks: [] });
    expect(importSetup(file)).toMatchObject({ ok: true });
    expect(readSetting(launch)).toBe("projects");
  });
});
