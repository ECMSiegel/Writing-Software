import { beforeEach, describe, expect, it } from "vitest";
import { useStorage, writeSetting } from "../settings/store";
import { lookId } from "../settings/defs/look";
import { applyAppearance, defaultAppearance, watchLook } from "../appearance";
import {
  LOOK_TOKENS, applyLook, customLooks, deleteCustomLook, parseLook, resolveLook, saveCustomLook,
  type Look,
} from "./looks";
import { BUILT_IN_LOOKS } from "./builtin";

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

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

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
  it("are default, Paper, Sepia, Night, High contrast, each valid", () => {
    expect(BUILT_IN_LOOKS.map((l) => l.name)).toEqual(["Default", "Paper", "Sepia", "Night", "High contrast"]);
    for (const look of BUILT_IN_LOOKS) expect(parseLook(look), look.id).toEqual(look);
  });
  it("the default look has no tokens and follows the system", () => {
    expect(BUILT_IN_LOOKS[0]).toMatchObject({ id: "default", base: "auto", tokens: {} });
  });
  it("every other look changes --paper", () => {
    for (const look of BUILT_IN_LOOKS.slice(1)) expect(look.tokens["--paper"], look.id).toBeTruthy();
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
  it("applyAppearance applies the chosen look last", () => {
    const root = fakeRoot();
    writeSetting(lookId, "night");
    applyAppearance(root, { ...defaultAppearance, theme: "light" });
    expect(root.dataset.theme).toBe("dark");
    expect(root.props.get("--paper")).toBe(BUILT_IN_LOOKS.find((l) => l.id === "night")!.tokens["--paper"]);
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
  it("the token list is the twelve named in the plan", () => {
    expect(LOOK_TOKENS).toHaveLength(12);
  });
});
