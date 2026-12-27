import { beforeEach, describe, expect, it } from "vitest";
import { useStorage, writeSetting } from "../settings/store";
import { lookId } from "../settings/defs/look";
import { appearance } from "../settings/defs/appearance";
import { applyAppearance, defaultAppearance, watchLook } from "../appearance";
import {
  applyLook, customLooks, deleteCustomLook, lookSetsTheme, lookWindowTheme, parseLook, resolveLook, saveCustomLook,
  type Look,
} from "./looks";
import { BUILT_IN_LOOKS } from "./builtin";
import { loadLookFile } from "./lookFile";
import { contrastRatio as ratio } from "./controls";
import { fakeStorage } from "../test/fakeStorage";

function fakeRoot() {
  const props = new Map<string, string>();
  return {
    props,
    dataset: {} as DOMStringMap,
    style: {
      setProperty: (k: string, v: string) => void props.set(k, v),
      removeProperty: (k: string) => { const old = props.get(k) ?? ""; props.delete(k); return old; },
    },
  };
}
beforeEach(() => useStorage(fakeStorage()));

const good = { id: "mine", name: "Mine", base: "light", tokens: { "--paper": "#fffaf0", "--type-scale": "1.1" } };

describe("parseLook", () => {
  it("accepts a good look", () => {
    expect(parseLook(good)).toEqual(good);
  });
  it("refuses an unknown token", () => {
    expect(parseLook({ ...good, tokens: { "--paper": "#fff", "--nope": "#000" } })).toBeNull();
  });
  it("refuses values that are not a colour, a number or a listed keyword", () => {
    for (const bad of ["url(x)", "red; color: blue", "var(--text)", "#12", "expression(1)", ""]) {
      expect(parseLook({ ...good, tokens: { "--paper": bad } }), bad).toBeNull();
    }
    expect(parseLook({ ...good, tokens: { "--type-scale": "huge" } })).toBeNull();
    expect(parseLook({ ...good, tokens: { "--density": "9" } })).toBeNull();
  });
  it("refuses bad shapes", () => {
    for (const bad of [null, 4, [], { ...good, id: "" }, { ...good, name: "" }, { ...good, base: "blue" }, { ...good, tokens: [] }]) {
      expect(parseLook(bad)).toBeNull();
    }
  });
});

describe("built-in looks", () => {
  it("are each valid", () => {
    for (const look of BUILT_IN_LOOKS) expect(parseLook(look), look.id).toEqual(look);
  });
  it("the default look has no tokens and follows the system", () => {
    expect(BUILT_IN_LOOKS[0]).toMatchObject({ id: "default", base: "auto", tokens: {} });
  });
  it("High contrast meets 7:1 for text on its surfaces", () => {
    const hc = BUILT_IN_LOOKS.find((l) => l.id === "high-contrast")!;
    for (const text of ["--text", "--muted"] as const) {
      for (const surface of ["--paper", "--surface", "--sidebar", "--selection"] as const) {
        expect(ratio(hc.tokens[text]!, hc.tokens[surface]!), `${text} on ${surface}`).toBeGreaterThanOrEqual(7);
      }
    }
  });
  it("every look keeps body text readable (4.5:1) on its paper and sidebar", () => {
    for (const look of BUILT_IN_LOOKS.slice(1)) {
      for (const text of ["--text", "--muted"] as const) {
        for (const surface of ["--paper", "--surface", "--sidebar"] as const) {
          expect(ratio(look.tokens[text]!, look.tokens[surface]!), `${look.id} ${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});

describe("custom looks", () => {
  it("save, list, replace and delete", () => {
    expect(customLooks()).toEqual([]);
    expect(saveCustomLook(good as Look)).toBe(true);
    expect(customLooks()).toEqual([good]);
    expect(saveCustomLook({ ...(good as Look), name: "Renamed" })).toBe(true);
    expect(customLooks().map((l) => l.name)).toEqual(["Renamed"]);
    deleteCustomLook("mine");
    expect(customLooks()).toEqual([]);
  });
  it("refuse a built-in id or an invalid look, keep what is stored", () => {
    expect(saveCustomLook({ ...(good as Look), id: "sepia" })).toBe(false);
    expect(saveCustomLook({ ...(good as Look), tokens: { "--bogus": "1" } } as unknown as Look)).toBe(false);
    expect(customLooks()).toEqual([]);
  });
  it("resolveLook finds built-in and custom, else default", () => {
    saveCustomLook(good as Look);
    expect(resolveLook("sepia").id).toBe("sepia");
    expect(resolveLook("mine").id).toBe("mine");
    expect(resolveLook("gone").id).toBe("default");
  });
});

describe("applyLook", () => {
  it("sets inline tokens and the mode, and clears them when the default returns", () => {
    const root = fakeRoot();
    const sepia = BUILT_IN_LOOKS.find((l) => l.id === "sepia")!;
    applyLook(root, sepia, "system");
    expect(root.props.get("--paper")).toBe(sepia.tokens["--paper"]);
    expect(root.dataset.theme).toBe("light");
    applyLook(root, BUILT_IN_LOOKS[0], "system");
    expect(root.props.size).toBe(0);
    expect(root.dataset.theme).toBeUndefined();
    applyLook(root, BUILT_IN_LOOKS[0], "dark");
    expect(root.dataset.theme).toBe("dark");
  });
  it("marks the painted built-in look and clears its night marker when the tokens change", () => {
    const root = fakeRoot();
    const night = BUILT_IN_LOOKS.find((item) => item.id === "night")!;
    applyLook(root, night, "dark");
    expect(root.dataset.look).toBe("night");
    expect(root.dataset.lookNight).toBe("");

    applyLook(root, night, "light");
    expect(root.dataset.look).toBe("night");
    expect(root.dataset.lookNight).toBeUndefined();

    applyLook(root, BUILT_IN_LOOKS[0], "dark");
    expect(root.dataset.look).toBe("default");
    expect(root.dataset.lookNight).toBeUndefined();
  });
  it("applyAppearance applies the chosen look last", () => {
    const root = fakeRoot();
    writeSetting(lookId, "sepia");
    applyAppearance(root, { ...defaultAppearance, theme: "dark" });
    expect(root.dataset.theme).toBe("light");
    expect(root.props.get("--paper")).toBe(BUILT_IN_LOOKS.find((l) => l.id === "sepia")!.tokens["--paper"]);
  });
  it("watchLook paints the Theme choice in use, also one the store would not take", () => {
    const store = fakeStorage();
    store.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
    useStorage(store);
    writeSetting(appearance, { ...defaultAppearance, theme: "dark" as const });
    const root = fakeRoot();
    const stop = watchLook(root);
    writeSetting(lookId, "night");
    expect(root.dataset.theme).toBe("dark");
    expect(root.props.get("--paper")).toBe(BUILT_IN_LOOKS.find((l) => l.id === "night")!.darkTokens!["--paper"]);
    stop();
  });
  it("watchLook re-applies when the look setting changes", () => {
    const root = fakeRoot();
    const stop = watchLook(root);
    writeSetting(lookId, "sepia");
    expect(root.props.has("--paper")).toBe(true);
    writeSetting(lookId, "default");
    expect(root.props.size).toBe(0);
    stop();
  });
});

const look = (id: string) => BUILT_IN_LOOKS.find((l) => l.id === id)!;
function systemIsDark(dark: boolean) {
  (globalThis as { matchMedia?: unknown }).matchMedia = () => ({
    matches: dark, addEventListener: () => {}, removeEventListener: () => {},
  });
}

describe("looks with a day and a night version", () => {
  it("Night and High contrast keep their approved dark colours", () => {
    expect(look("night").darkTokens).toMatchObject({
      "--paper": "#14161c", "--surface": "#1b1e26", "--sidebar": "#181b22", "--line": "#2f3440",
      "--text": "#e6e8ee", "--muted": "#9ca3b4", "--accent-plain": "#86b6ff", "--selection": "#26395c",
      "--page": "#1a1d25", "--desk": "#0e1014",
    });
    expect(look("high-contrast").darkTokens).toMatchObject({
      "--paper": "#000000", "--surface": "#141414", "--sidebar": "#0a0a0a", "--line": "#ffffff",
      "--text": "#ffffff", "--muted": "#d6d6d6", "--accent-plain": "#6cb6ff", "--selection": "#17305e",
      "--page": "#000000", "--desk": "#1f1f1f",
    });
  });
  it("both follow the Theme choice; Paper and Sepia are fixed", () => {
    for (const id of ["night", "high-contrast"]) expect(look(id).base).toBe("auto");
    for (const id of ["night", "high-contrast"]) expect(lookSetsTheme(look(id)), id).toBe(false);
    for (const id of ["paper", "sepia"]) expect(lookSetsTheme(look(id)), id).toBe(true);
    expect(lookSetsTheme(look("default"))).toBe(false);
  });
  it("each day version is light and has the same tokens as the night version", () => {
    for (const id of ["night", "high-contrast"]) {
      expect(Object.keys(look(id).tokens).sort(), id).toEqual(Object.keys(look(id).darkTokens!).sort());
      expect(ratio(look(id).tokens["--paper"]!, "#000000"), id).toBeGreaterThan(11);
      expect(ratio(look(id).tokens["--page"]!, "#000000"), id).toBeGreaterThan(11);
    }
  });
  it("High contrast day is black on white with at least the night contrast", () => {
    const hc = look("high-contrast");
    expect(hc.tokens["--paper"]).toBe("#ffffff");
    expect(hc.tokens["--text"]).toBe("#000000");
    const floor = (t: Look["tokens"]) => Math.min(
      ...(["--text", "--muted"] as const).flatMap((k) => (["--paper", "--surface", "--sidebar", "--selection"] as const)
        .map((s) => ratio(t[k]!, t[s]!))));
    expect(floor(hc.tokens)).toBeGreaterThanOrEqual(floor(hc.darkTokens!));
  });
  it("applyLook picks the version the Theme choice names", () => {
    const night = look("night");
    const root = fakeRoot();
    applyLook(root, night, "light");
    expect(root.props.get("--paper")).toBe(night.tokens["--paper"]);
    expect(root.dataset.theme).toBe("light");
    applyLook(root, night, "dark");
    expect(root.props.get("--paper")).toBe(night.darkTokens!["--paper"]);
    expect(root.dataset.theme).toBe("dark");
  });
  it("System follows the Mac, and the mode stays the stylesheet's own", () => {
    const night = look("night");
    systemIsDark(true);
    const root = fakeRoot();
    applyLook(root, night, "system");
    expect(root.props.get("--paper")).toBe(night.darkTokens!["--paper"]);
    expect(root.dataset.theme).toBeUndefined();
    systemIsDark(false);
    applyLook(root, night, "system");
    expect(root.props.get("--paper")).toBe(night.tokens["--paper"]);
  });
  it("the title bar follows: a fixed look names its mode, others hand it to Theme", () => {
    expect(lookWindowTheme(look("sepia"), "dark")).toBe("light");
    expect(lookWindowTheme(look("night"), "dark")).toBe("dark");
    expect(lookWindowTheme(look("night"), "system")).toBeNull();
    expect(lookWindowTheme(look("default"), "light")).toBe("light");
  });
  it("parseLook keeps darkTokens and refuses a bad one", () => {
    const dual = { ...good, base: "auto", darkTokens: { "--paper": "#000000" } };
    expect(parseLook(dual)).toEqual(dual);
    expect(parseLook({ ...dual, darkTokens: { "--paper": "url(x)" } })).toBeNull();
    expect(parseLook({ ...dual, darkTokens: { "--bogus": "#000" } })).toBeNull();
  });
});

describe("custom looks never show a name that is already used", () => {
  it("reads a stored custom look named like a built-in one as \"<name> 2\", and leaves the stored name alone", () => {
    // An older app could keep a second "Default" (owner's screenshot, 2026-12-07).
    const store = fakeStorage();
    useStorage(store);
    expect(saveCustomLook({ id: "default-2", name: "Default", base: "auto", tokens: {} })).toBe(true);
    expect(customLooks().map((l) => l.name)).toEqual(["Default 2"]);
    expect(resolveLook("default-2").name).toBe("Default 2");
    expect(JSON.parse(store.getItem("folio.workspace.looks") ?? "[]")[0].name).toBe("Default");
  });
  it("renames a later custom look that repeats an earlier one, in any case", () => {
    saveCustomLook(good as Look);
    saveCustomLook({ ...(good as Look), id: "again", name: "MINE" });
    expect(customLooks().map((l) => l.name)).toEqual(["Mine", "MINE 2"]);
    deleteCustomLook("again");
    expect(customLooks().map((l) => l.name)).toEqual(["Mine"]);
  });
});

describe("loading a look file gives it a free name", () => {
  const file = (name: string) => JSON.stringify({ format: "personal-word-look", version: 1, look: { ...good, name } });
  const names = () => customLooks().map((l) => l.name);
  it("adds 2 when the name is taken once, then 3 when taken twice", () => {
    loadLookFile(file("Mine"));
    loadLookFile(file("Mine"));
    loadLookFile(file("Mine"));
    expect(names()).toEqual(["Mine", "Mine 2", "Mine 3"]);
  });
});
