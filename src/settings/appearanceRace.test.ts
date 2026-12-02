import { describe, expect, it, vi } from "vitest";

// The Mac's light/dark change must not wipe personal appearance settings under a look that has a
// day and a night version (its follow-the-Mac listener removes every look token).
describe("personal appearance after the Mac switches light/dark", () => {
  it("re-applies accent, page, desk, text size and density after the look repaints", async () => {
    const listeners: Array<() => void> = [];
    const props = new Map<string, string>();
    const root = {
      dataset: {} as DOMStringMap,
      style: {
        setProperty: (k: string, v: string) => void props.set(k, v),
        removeProperty: (k: string) => { const old = props.get(k) ?? ""; props.delete(k); return old; },
        getPropertyValue: (k: string) => props.get(k) ?? "",
      },
    };
    const data = new Map<string, string>();
    const storage = {
      get length() { return data.size; }, clear: () => data.clear(), key: () => null,
      getItem: (k: string) => data.get(k) ?? null, removeItem: (k: string) => void data.delete(k),
      setItem: (k: string, v: string) => void data.set(k, v),
    } as Storage;
    let dark = false;
    Object.assign(globalThis, {
      document: { documentElement: root },
      matchMedia: () => ({ get matches() { return dark; }, addEventListener: (_: string, fn: () => void) => listeners.push(fn) }),
    });
    const store = await import("./store");
    store.useStorage(storage);
    const extra = await import("./defs/appearance-extra"); // registers its listener first
    const { lookId } = await import("./defs/look");
    store.writeSetting(lookId, "night");
    store.writeSetting(extra.accent, "#ffee00");
    store.writeSetting(extra.pageColour, "#eeddcc");
    store.writeSetting(extra.deskColour, "#112233");
    store.writeSetting(extra.textScale, 0.9);
    store.writeSetting(extra.density, "compact");
    await new Promise((r) => setTimeout(r, 0));

    dark = true;
    listeners.forEach((fn) => fn()); // the Mac goes dark; the look's own listener repaints
    await new Promise((r) => setTimeout(r, 0));

    expect(props.get("--accent-plain")).toBeTruthy();
    expect(props.get("--page")).toBe("#eeddcc");
    expect(props.get("--desk")).toBe("#112233");
    expect(props.get("--type-scale")).toBe("0.9");
    expect(props.get("--density")).toBe("0.9");
  });
});

describe("custom header colours after the Mac switches light/dark", () => {
  it("repaints a custom header tint for the new mode (Theme: System)", async () => {
    vi.resetModules();
    const listeners: Array<() => void> = [];
    const props = new Map<string, string>();
    const root = {
      dataset: {} as DOMStringMap,
      style: {
        setProperty: (k: string, v: string) => void props.set(k, v),
        removeProperty: (k: string) => { const old = props.get(k) ?? ""; props.delete(k); return old; },
        getPropertyValue: (k: string) => props.get(k) ?? "",
      },
    };
    let dark = false;
    Object.assign(globalThis, {
      document: { documentElement: root },
      matchMedia: () => ({ get matches() { return dark; }, addEventListener: (_: string, fn: () => void) => listeners.push(fn) }),
    });
    const store = await import("./store");
    const data = new Map<string, string>();
    store.useStorage({
      get length() { return data.size; }, clear: () => data.clear(), key: () => null,
      getItem: (k: string) => data.get(k) ?? null, removeItem: (k: string) => void data.delete(k),
      setItem: (k: string, v: string) => void data.set(k, v),
    } as Storage);
    const { applyAppearance } = await import("../appearance");
    const { contrastRatio } = await import("../looks/controls");
    // A very dark green: readable on white as it is, far under 4.5:1 on the dark paper.
    applyAppearance(root, { theme: "system", palette: "color", sections: { manuscript: "#1a3a1a", fragments: "green", research: "orange" } });
    expect(props.get("--tint-manuscript")).toBe("#1a3a1a");

    dark = true;
    listeners.forEach((fn) => fn());
    await new Promise((r) => setTimeout(r, 0));
    expect(contrastRatio(props.get("--tint-manuscript")!, "#202023")).toBeGreaterThanOrEqual(4.5);

    dark = false;
    listeners.forEach((fn) => fn());
    await new Promise((r) => setTimeout(r, 0));
    expect(props.get("--tint-manuscript")).toBe("#1a3a1a");
  });
});
