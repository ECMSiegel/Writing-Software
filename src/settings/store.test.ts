import { afterEach, beforeEach, describe, expect, it } from "vitest";
import settingsPageSource from "./SettingsPage.tsx?raw";
import { allSettings } from "./registry";
import {
  SETTINGS_MAP_KEY, bindProject, defineSetting, readSetting, resetSetting, useStorage, writeSetting,
} from "./store";
import { interfaceFont } from "./defs/general";
import { launch } from "./defs/launch";
import { goals } from "./defs/goals";
import { appearance } from "./defs/appearance";
import { sidebarFloating, sidebarHover, sidebarHidden } from "./defs/sidebar";
import { focusMode, proseCheck } from "./defs/writing";
import { reader } from "./defs/reader";
import { focusDim } from "./defs/focus";
import { asideWidth, documentSettings, pageLayout, rulerSide, rulerTop, splitRatio } from "./defs/page";
import { noteNumbering, notePlacement } from "./defs/notes";
import { scrollThroughSections } from "./defs/scrollThroughSections";
import { paragraphLook } from "./defs/paragraphLook";
import { proseProjectIgnore } from "./defs/prose";
import type { Project } from "../model";

function fakeStorage(initial: Record<string, string> = {}): Storage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}
let store: ReturnType<typeof fakeStorage>;
const use = (initial: Record<string, string> = {}) => { store = fakeStorage(initial); useStorage(store); };
beforeEach(() => use());

// Raw strings below are what today's code writes (App.tsx, Writer.tsx, sidebarPreferences.ts) for these keys.
describe("legacy keys keep today's stored text", () => {
  it("launch (old restoreTabs key), focus mode, prose check: JSON booleans", () => {
    use({ "personal-word.restoreTabs": "true", "personal-word.focus-mode": "true", "personal-word.prose-check": "false" });
    expect(readSetting(launch)).toBe("tabs");
    expect(readSetting(focusMode)).toBe(true);
    expect(readSetting(proseCheck)).toBe(false);
    writeSetting(proseCheck, true);
    expect(store.data.get("personal-word.prose-check")).toBe("true");
    expect(readSetting(proseCheck)).toBe(true);
  });
  it("appearance keeps sections and the same JSON", () => {
    const raw = '{"theme":"dark","palette":"color","sections":{"manuscript":"red","fragments":"green","research":"orange"}}';
    use({ "folio.workspace.appearance": raw });
    expect(readSetting(appearance)).toMatchObject({ theme: "dark", palette: "color", sections: { manuscript: "red" } });
    writeSetting(appearance, { ...readSetting(appearance), theme: "light" as const });
    expect(store.data.get("folio.workspace.appearance")).toBe(raw.replace('"dark"', '"light"'));
  });
  it("sidebar hover rewrites the whole object, floating merges, width and pinned survive", () => {
    const raw = '{"width":300,"pinned":false,"hover":false}';
    use({ "folio.workspace.sidebar": raw });
    expect(readSetting(sidebarHover)).toBe(false);
    expect(readSetting(sidebarFloating)).toBe(false);
    writeSetting(sidebarHover, true);
    expect(store.data.get("folio.workspace.sidebar")).toBe('{"width":300,"pinned":false,"hover":true,"floating":false}');
    use({ "folio.workspace.sidebar": raw });
    writeSetting(sidebarFloating, true);
    expect(store.data.get("folio.workspace.sidebar")).toBe('{"width":300,"pinned":false,"hover":false,"floating":true}');
  });
  it("defaults when nothing is stored", () => {
    expect(readSetting(sidebarHover)).toBe(true);
    expect(readSetting(launch)).toBe("projects");
    expect(readSetting(reader)).toEqual({ font: "var(--ui-font)", size: 18, spacing: 1.6, paged: true });
    expect(readSetting(splitRatio)).toBe(0.5);
    expect(readSetting(asideWidth)).toBe(390);
    expect(readSetting(rulerSide)).toBeNull();
  });
  it("reader: old Futura font becomes the interface font, page view on unless off, key order kept", () => {
    use({ "personal-word.reader": '{"font":"Futura, Avenir, sans-serif","size":20,"spacing":1.5}' });
    expect(readSetting(reader)).toEqual({ font: "var(--ui-font)", size: 20, spacing: 1.5, paged: true });
    writeSetting(reader, { ...readSetting(reader), paged: false });
    expect(store.data.get("personal-word.reader")).toBe('{"font":"var(--ui-font)","size":20,"spacing":1.5,"paged":false}');
  });
  it("rulers are raw true/false text; an absent side key reads as null (follows top)", () => {
    use({ "folio.workspace.ruler": "true" });
    expect(readSetting(rulerTop)).toBe(true);
    expect(readSetting(rulerSide)).toBeNull();
    writeSetting(rulerTop, false);
    writeSetting(rulerSide, true);
    expect(store.data.get("folio.workspace.ruler")).toBe("false");
    expect(store.data.get("folio.workspace.side-ruler")).toBe("true");
  });
  it("split ratio is plain text kept between 0.25 and 0.75; aside width is a JSON number", () => {
    use({ "personal-word.splitRatio": "0.6", "personal-word.asidePanelWidth": "420" });
    expect(readSetting(splitRatio)).toBe(0.6);
    expect(readSetting(asideWidth)).toBe(420);
    writeSetting(splitRatio, 0.9);
    expect(store.data.get("personal-word.splitRatio")).toBe("0.75");
    writeSetting(asideWidth, 500);
    expect(store.data.get("personal-word.asidePanelWidth")).toBe("500");
  });
});

describe("note settings", () => {
  it("defaults to footnotes with continuous numbering and saves project changes", () => {
    expect(notePlacement.default).toBe("foot");
    expect(noteNumbering.default).toBe("continuous");
    let current = {
      id: "A",
      entries: [],
      order: [],
      documentSettings: { fontSize: 14 },
    } as unknown as Project;
    bindProject(current, (change) => { current = change(current); return null; });

    expect(readSetting(notePlacement)).toBe("foot");
    expect(readSetting(noteNumbering)).toBe("continuous");
    writeSetting(notePlacement, "end");
    writeSetting(noteNumbering, "per-section");
    expect(current.documentSettings).toEqual({
      fontSize: 14,
      notes: "end",
      noteNumbering: "per-section",
    });
    bindProject(null, null);
  });
});

describe("the list", () => {
  it("collects every declared setting once, with unique ids", () => {
    const ids = allSettings().map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["general.launch", "appearance.main", "sidebar.hover", "sidebar.floating", "sidebar.hidden",
      "writing.focusMode", "writing.proseCheck", "reader.main", "page.ruler.top", "page.splitRatio", "page.asideWidth",
      "page.layout", "page.documentSettings", "goals.main"]) expect(ids).toContain(id);
  });
  it("a new setting is kept in the settings map by id, and reset removes it", () => {
    const def = defineSetting<number>({
      id: "test.number", reach: "app", default: 3, parse: (r) => (typeof r === "number" ? r : undefined),
      label: "n", tab: "general", group: "g", control: { kind: "number", min: 0, max: 9, step: 1 },
    });
    expect(readSetting(def)).toBe(3);
    writeSetting(def, 7);
    expect(JSON.parse(store.data.get(SETTINGS_MAP_KEY)!)).toEqual({ "test.number": 7 });
    expect(readSetting(def)).toBe(7);
    resetSetting(def);
    expect(readSetting(def)).toBe(3);
  });
  it("a project setting writes through the bound change function", () => {
    const p = { id: "p1", entries: [], order: [] } as unknown as Project;
    let current = p;
    bindProject(current, (change) => { current = change(current); return null; });
    writeSetting(sidebarHidden, ["history", "read"]);
    expect(current.sidebarHidden).toEqual(["history", "read"]);
    expect(readSetting(sidebarHidden, current)).toEqual(["history", "read"]);
    bindProject(null, null);
  });
});

describe("repair 1 (T349 review)", () => {
  it("every def file's settings are in the list, and the app loads the registry", () => {
    const files = import.meta.glob("./defs/*.ts", { eager: true }) as Record<string, Record<string, unknown>>;
    const ids = allSettings().map((s) => s.id);
    expect(Object.keys(files).length).toBeGreaterThan(5);
    for (const [file, mod] of Object.entries(files)) {
      const defs = Object.values(mod).filter((v): v is { id: string } => !!v && typeof v === "object" && "reach" in v && "id" in v);
      expect(defs.length, file).toBeGreaterThan(0);
      for (const d of defs) expect(ids, file).toContain(d.id);
    }
    // The app only sees the registry if something the app loads imports it.
    expect(settingsPageSource).toMatch(/from "\.\/registry"|import "\.\/registry"/);
  });
  it("resetting a setting whose default is null removes its key (side ruler follows the top again)", () => {
    use({ "folio.workspace.ruler": "true", "folio.workspace.side-ruler": "false" });
    expect(readSetting(rulerSide)).toBe(false);
    resetSetting(rulerSide);
    expect(store.data.has("folio.workspace.side-ruler")).toBe(false);
    expect(readSetting(rulerSide)).toBeNull();
  });
  it("resetting a setting with a real default writes that default in its own format", () => {
    use({ "personal-word.splitRatio": "0.6" });
    resetSetting(splitRatio);
    expect(readSetting(splitRatio)).toBe(0.5);
  });
  it("a project updater works on the project current at the moment of the write", () => {
    const a = { id: "A", entries: [], order: [], sidebarHidden: ["read"] } as unknown as Project;
    const b = { id: "B", entries: [], order: [], sidebarHidden: ["history"] } as unknown as Project;
    let current = a;
    const mutate = (change: (p: Project) => Project) => { current = change(current); return null; };
    bindProject(a, mutate);
    current = b; // the app switched project; the binding still shows A
    writeSetting(sidebarHidden, (prev) => [...prev, "comments"]);
    expect(current.id).toBe("B");
    expect(current.sidebarHidden).toEqual(["history", "comments"]);
    bindProject(null, null);
  });
  it("a project updater starts from the default when the project has no value", () => {
    let current = { id: "A", entries: [], order: [] } as unknown as Project;
    bindProject(current, (change) => { current = change(current); return null; });
    writeSetting(goals, (prev) => ({ ...prev, dailyWords: 500 } as typeof prev));
    expect(current.goals).toMatchObject({ dailyWords: 500 });
    bindProject(null, null);
  });
  it("sidebar hover label is the text on screen today", () => {
    expect(sidebarHover.label).toBe("Reveal sidebar on hover");
  });
  it("goals, page layout and document settings read and write through the project", () => {
    let current = { id: "A", entries: [], order: [] } as unknown as Project;
    bindProject(current, (change) => { current = change(current); return null; });
    expect(readSetting(goals, current)).toEqual({});
    expect(readSetting(pageLayout, current)).toBeUndefined();
    expect(readSetting(documentSettings, current)).toEqual({});
    writeSetting(goals, { dailyWords: 300 } as never);
    writeSetting(pageLayout, { zoom: 1.25 } as never);
    writeSetting(documentSettings, { fontSize: 12 } as never);
    expect(current.goals).toEqual({ dailyWords: 300 });
    expect(current.pageLayout).toEqual({ zoom: 1.25 });
    expect(current.documentSettings).toEqual({ fontSize: 12 });
    expect(readSetting(goals, current)).toEqual({ dailyWords: 300 });
    expect(readSetting(pageLayout, current)).toEqual({ zoom: 1.25 });
    expect(readSetting(documentSettings, current)).toEqual({ fontSize: 12 });
    bindProject(null, null);
  });
  it("interface font: nothing stored gives the System stack, stored text comes back as is", () => {
    expect(readSetting(interfaceFont)).toBe("-apple-system, BlinkMacSystemFont, sans-serif");
    use({ "folio.workspace.interfaceFont": "Georgia, serif" });
    expect(readSetting(interfaceFont)).toBe("Georgia, serif");
  });
});

// MY60f: a range control is a slider with the same bounds and step as the number box it replaces.
describe("range control kind (MY60f)", () => {
  it("Dimmed text opacity is a range from 0.1 to 0.6 in steps of 0.05, default 0.35", () => {
    expect(focusDim.control).toEqual({ kind: "range", min: 0.1, max: 0.6, step: 0.05 });
    expect(focusDim.default).toBe(0.35);
    expect(focusDim.parse(0.05)).toBe(0.1);
    expect(focusDim.parse(0.9)).toBe(0.6);
  });
});

describe("project settings and undo", () => {
  const bind = () => {
    const calls: { undo: unknown; changed: boolean }[] = [];
    let current = {} as Project;
    bindProject(current, (change, _edit, undo) => {
      const next = change(current);
      calls.push({ undo, changed: next !== current });
      current = next;
      return null;
    });
    return calls;
  };
  afterEach(() => bindProject(null, null));

  it("a project setting is a step named after its row, and its nudges fold by its id", () => {
    const calls = bind();
    writeSetting(paragraphLook, "space");
    resetSetting(paragraphLook);
    const step = { label: "Paragraph look", undo: true, group: "page.paragraphLook" };
    expect(calls).toEqual([{ undo: step, changed: true }, { undo: step, changed: true }]);
  });
  it("a setting that only changes how the writing is shown is no step", () => {
    const calls = bind();
    writeSetting(scrollThroughSections, true);
    expect(calls).toEqual([{ undo: { label: "Scroll through sections", undo: false }, changed: true }]);
  });
  it("a setting for the whole app never reaches the project", () => {
    const calls = bind();
    writeSetting(focusMode, true);
    resetSetting(focusMode);
    expect(calls).toEqual([]);
  });
  it("writing the value a project setting already has changes nothing", () => {
    const calls = bind();
    writeSetting(proseProjectIgnore, []);
    expect(calls.map((c) => c.changed)).toEqual([false]);
  });
});
