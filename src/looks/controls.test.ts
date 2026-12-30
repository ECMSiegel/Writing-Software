import { describe, expect, it } from "vitest";
import { applyAppearanceControls, caretOn, contrastRatio, readableColour, type AppearanceControls } from "./controls";
import { newProject, validateProject } from "../model";
import { isSwatch, parseAppearance } from "../appearance";

const defaults: AppearanceControls = {
  accent: "default", page: "default", desk: "default", whiteInDark: false,
  scale: 1, density: "regular",
};
function root() {
  const values = new Map<string, string>();
  return {
    values,
    style: {
      setProperty: (key: string, value: string) => { values.set(key, value); },
      removeProperty: (key: string) => { const old = values.get(key) ?? ""; values.delete(key); return old; },
    },
  };
}

describe("appearance control tokens", () => {
  it("accepts custom hex colours for app and project headers", () => {
    expect(isSwatch("#12aB34")).toBe(true);
    expect(isSwatch("#12ab3g")).toBe(false);
    expect(parseAppearance(JSON.stringify({ sections: { manuscript: "#12ab34" } })).sections.manuscript).toBe("#12ab34");
    const project = newProject("Custom colour");
    project.groups = [{ id: "notes", title: "Notes", colour: "#12ab34" }];
    project.headerColours = { manuscript: "#abcdef" };
    validateProject(project);
    expect(project.groups[0]?.colour).toBe("#12ab34");
    expect(project.headerColours?.manuscript).toBe("#abcdef");
  });

  it("leaves accent, page and desk on look defaults unless overridden", () => {
    const target = root();
    target.values.set("--accent-plain", "look-accent");
    target.values.set("--page", "look-page");
    target.values.set("--desk", "look-desk");
    applyAppearanceControls(target, defaults, false);
    expect(target.values.get("--accent-plain")).toBe("look-accent");
    expect(target.values.get("--page")).toBe("look-page");
    expect(target.values.get("--desk")).toBe("look-desk");
    expect(target.values.has("--type-scale")).toBe(false);
    expect(target.values.has("--density")).toBe(false);
  });

  it("keeps a look's own text size and density unless the person picks one", () => {
    const target = root();
    target.values.set("--type-scale", "1.2");
    target.values.set("--density", "1.1");
    applyAppearanceControls(target, defaults, false);
    expect(target.values.get("--type-scale")).toBe("1.2");
    expect(target.values.get("--density")).toBe("1.1");
    applyAppearanceControls(target, { ...defaults, scale: 0.9, density: "compact" }, false);
    expect(target.values.get("--type-scale")).toBe("0.9");
    expect(target.values.get("--density")).toBe("0.9");
  });

  it("maps system accent, colours, size and density to look tokens", () => {
    const target = root();
    applyAppearanceControls(target, {
      ...defaults, accent: "system", page: "#eeddcc", desk: "#112233", scale: 1.2, density: "roomy",
    }, false);
    expect(target.values.get("--accent-plain")).toBe("AccentColor");
    expect(target.values.get("--page")).toBe("#eeddcc");
    expect(target.values.get("--desk")).toBe("#112233");
    expect(target.values.get("--type-scale")).toBe("1.2");
    expect(target.values.get("--density")).toBe("1.1");
  });

  it("leaves a light desk out in dark mode, and keeps a dark one", () => {
    const desk = (value: string, dark: boolean) => {
      const target = root();
      target.values.set("--desk", "look-desk");
      applyAppearanceControls(target, { ...defaults, desk: value }, dark);
      return target.values.get("--desk");
    };
    expect(desk("#e0e0e0", true)).toBe("look-desk");
    expect(desk("#e0e0e0", false)).toBe("#e0e0e0");
    expect(desk("#112233", true)).toBe("#112233");
  });

  it("leaves a chosen caret out on a page where it would vanish", () => {
    expect(caretOn("#000000", "#232327")).toBe("");
    expect(caretOn("#ffffff", "#ffffff")).toBe("");
    expect(caretOn("#000000", "#ffffff")).toBe("#000000");
    expect(caretOn("#ff0000", "#232327")).toBe("#ff0000");
    expect(caretOn("", "#ffffff")).toBe("");
  });

  it("can keep the page white in dark mode", () => {
    const target = root();
    applyAppearanceControls(target, { ...defaults, whiteInDark: true }, true);
    expect(target.values.get("--page")).toBe("#ffffff");
    expect(target.values.get("--page-text")).toBe("#1d1d1f");
    expect(target.values.get("--page-muted")).toBe("#6e6e73");
    expect(target.values.get("--page-scheme")).toBe("light");
  });

  it("gives a dark custom page light text, and never sets color-scheme on the root", () => {
    const target = root();
    applyAppearanceControls(target, { ...defaults, page: "#222222" }, false);
    expect(target.values.has("color-scheme")).toBe(false);
    expect(target.values.get("--page-text")).toBe("#ededf0");
    expect(target.values.get("--page-muted")).toBe("#a5a5af");
    expect(target.values.get("--page-scheme")).toBe("dark");
    expect(target.values.get("--comment-hl-selected")).toBe("#ffd60a58");
    const light = root();
    applyAppearanceControls(light, { ...defaults, page: "#eeddcc" }, true);
    expect(light.values.get("--page-text")).toBe("#1d1d1f");
  });

  it("paints a custom accent at 4.5:1 against the paper and keeps the stored hex", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#ff0000", "#ffffff")).toBeCloseTo(4, 2);
    expect(readableColour("#123456", "#202023", true)).not.toBe("#123456");
    expect(contrastRatio(readableColour("#123456", "#202023", true), "#202023")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(readableColour("#ffee00", "#ffffff", false), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(readableColour("#0069d9", "#ffffff", false)).toBe("#0069d9");
    const target = root();
    applyAppearanceControls(target, { ...defaults, accent: "#123456" }, true);
    expect(contrastRatio(target.values.get("--accent-plain")!, "#202023")).toBeGreaterThanOrEqual(4.5);
  });
});
