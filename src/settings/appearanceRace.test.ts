import { describe, expect, it, vi } from "vitest";

// A page, the Mac's light/dark switch and a storage, in place before the app's modules are imported.
function fakeMac() {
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
  const setDark = (on: boolean) => { dark = on; listeners.forEach((fn) => fn()); };
  return { props, root, storage, setDark };
}

// The Mac's light/dark change must not wipe personal appearance settings under a look that has a
// day and a night version (painting the look again removes every look token).
describe("personal appearance after the Mac switches light/dark", () => {
  it("re-applies accent, page, desk, text size and density after the look repaints", async () => {
    const { props, storage, setDark } = fakeMac();
    const store = await import("./store");
    store.useStorage(storage);
    const extra = await import("./defs/appearance-extra"); // registers the listener
    const { lookId } = await import("./defs/look");
    store.writeSetting(lookId, "night");
    store.writeSetting(extra.accent, "#ffee00");
    store.writeSetting(extra.pageColour, "#eeddcc");
    store.writeSetting(extra.deskColour, "#112233");
    store.writeSetting(extra.textScale, 0.9);
    store.writeSetting(extra.density, "compact");
    await new Promise((r) => setTimeout(r, 0));

    setDark(true); // the Mac goes dark; the look is painted again
    await new Promise((r) => setTimeout(r, 0));

    expect(props.get("--paper")).toBe("#14161c"); // Night's dark paper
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
    const { props, root, storage, setDark } = fakeMac();
    const store = await import("./store");
    store.useStorage(storage);
    const { applyAppearance } = await import("../appearance");
    const { contrastRatio } = await import("../looks/controls");
    // A very dark green: readable on white as it is, far under 4.5:1 on the dark paper.
    applyAppearance(root, { theme: "system", palette: "color", sections: { manuscript: "#1a3a1a", fragments: "green", research: "orange" } });
    expect(props.get("--tint-manuscript")).toBe("#1a3a1a");

    setDark(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(contrastRatio(props.get("--tint-manuscript")!, "#202023")).toBeGreaterThanOrEqual(4.5);

    setDark(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(props.get("--tint-manuscript")).toBe("#1a3a1a");
  });
});

describe("custom header colours under a change of Look", () => {
  it("are painted for the light or dark that shows, whatever the Theme choice says", async () => {
    vi.resetModules();
    const { props, root, storage, setDark } = fakeMac();
    const store = await import("./store");
    store.useStorage(storage);
    const { applyAppearance } = await import("../appearance");
    const { appearance } = await import("./defs/appearance");
    const { lookId } = await import("./defs/look");
    const { saveCustomLook } = await import("../looks/looks");
    const { contrastRatio } = await import("../looks/controls");
    const settle = () => new Promise((r) => setTimeout(r, 0));
    // Dark green has to be lightened for the dark paper, pale blue darkened for the white one.
    const chosen = { theme: "dark" as const, palette: "color" as const, sections: { manuscript: "#1a3a1a" as const, fragments: "#e8f0ff" as const, research: "orange" as const } };
    const theme = (next: "system" | "light" | "dark") => {
      store.writeSetting(appearance, { ...chosen, theme: next });
      applyAppearance(root, { ...chosen, theme: next });
    };
    const look = async (id: string) => { store.writeSetting(lookId, id); await settle(); };
    const forDark = (after: string) => {
      expect(contrastRatio(props.get("--tint-manuscript")!, "#202023"), after).toBeGreaterThanOrEqual(4.5);
      expect(props.get("--tint-fragments"), after).toBe("#e8f0ff");
    };
    const forLight = (after: string) => {
      expect(props.get("--tint-manuscript"), after).toBe("#1a3a1a");
      expect(contrastRatio(props.get("--tint-fragments")!, "#ffffff"), after).toBeGreaterThanOrEqual(4.5);
    };
    saveCustomLook({ id: "ink", name: "Ink", base: "dark", tokens: {} });

    theme("dark");
    forDark("Theme Dark");
    await look("paper");
    forLight("to Paper");
    theme("dark");
    forLight("painted again under Paper");
    await look("default");
    forDark("back from Paper");
    theme("light");
    forLight("Theme Light");
    await look("ink");
    forDark("to a look that is always dark");
    await look("default");
    forLight("back from it");
    theme("system");
    await look("paper");
    setDark(true);
    await settle();
    forLight("the Mac goes dark under Paper");
    await look("default");
    forDark("Default with the Mac dark");
    setDark(false);
    await settle();
    forLight("the Mac goes light");
  });
});

describe("custom header colours right after a restart", () => {
  it("are painted for the mode a fixed Look shows, not for the Theme choice stored beside it", async () => {
    vi.resetModules();
    const { props, root, storage } = fakeMac();
    storage.setItem("folio.workspace.settings", JSON.stringify({ "look.id": "paper" }));
    const store = await import("./store");
    store.useStorage(storage);
    const { applyAppearance } = await import("../appearance");
    applyAppearance(root, { theme: "dark", palette: "color", sections: { manuscript: "#1a3a1a", fragments: "green", research: "orange" } });
    await new Promise((r) => setTimeout(r, 0));
    expect(props.get("--tint-manuscript")).toBe("#1a3a1a");
  });
});
