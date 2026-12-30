import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "../model";

// The Mac app, stood in for: what the page paints and every theme the Mac is told.
const { told } = vi.hoisted(() => ({ told: [] as (string | null)[] }));
vi.mock("../storage", () => ({ desktop: true, storage: {} }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ setTheme: async (theme: string | null) => void told.push(theme) }) }));

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}
function fakeRoot() {
  const props = new Map<string, string>(), attributes = new Map<string, string>();
  return {
    props, attributes, dataset: {} as DOMStringMap,
    setAttribute: (k: string, v: string) => void attributes.set(k, v),
    removeAttribute: (k: string) => void attributes.delete(k),
    style: {
      setProperty: (k: string, v: string) => void props.set(k, v),
      removeProperty: (k: string) => { const had = props.get(k) ?? ""; props.delete(k); return had; },
      getPropertyValue: (k: string) => props.get(k) ?? "",
    },
  };
}
const root = fakeRoot();
let macDark = false;
const macListeners = new Set<() => void>();
vi.stubGlobal("localStorage", fakeStorage());
vi.stubGlobal("document", { documentElement: root, addEventListener() {}, removeEventListener() {} });
vi.stubGlobal("matchMedia", () => ({ get matches() { return macDark; }, addEventListener: (_: string, f: () => void) => macListeners.add(f) }));
afterAll(() => vi.unstubAllGlobals());

// Imported after the stand-ins: the appearance code paints and starts listening as it loads.
const { allSettings } = await import("./registry");
const { bindProject, onSettingsChange, readSetting, resetSetting, writeSetting } = await import("./store");
const { applyAppearanceExtras, accent, density, deskColour, pageColour, pageWhiteInDark, textScale } = await import("./defs/appearance-extra");
const { lookId } = await import("./defs/look");
const { focusDim } = await import("./defs/focus");
const { notePlacement } = await import("./defs/notes");
const { goals } = await import("./defs/goals");
const { sidebarHidden } = await import("./defs/sidebar");
const { pageLayout } = await import("./defs/page");
const { scrollThroughSections } = await import("./defs/scrollThroughSections");
const { proseProjectIgnore } = await import("./defs/prose");
const { applyAppearance, defaultAppearance } = await import("../appearance");
await import("../editor/writingAids");

/** Lets the painting and the message to the Mac, each a few microtasks away, come through. */
const settle = async () => { for (let i = 0; i < 2; i++) await new Promise((done) => setTimeout(done)); await vi.dynamicImportSettled(); };
const project = (id = "p1") => ({
  id, title: "One", revision: 1, order: ["e1"], entries: [{ id: "e1", kind: "section", title: "One", text: "", content: { type: "doc", content: [] } }],
}) as unknown as Project;
let open: Project | null;
const show = (p: Project | null) => { open = p; bindProject(open, mutate); };
const mutate = (change: (p: Project) => Project) => { show({ ...change(open!), revision: open!.revision + 1 }); return open!.revision; };
/** A key press as App makes it: a new project object with one entry changed. */
const key = () => void mutate((p) => ({ ...p, entries: p.entries.map((e) => ({ ...e, text: `${e.text}x` })) }));
let runs = 0;
onSettingsChange(() => runs++);
const painted = () => JSON.stringify([[...root.props].sort(), Object.entries(root.dataset).sort(), [...root.attributes].sort()]);

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem("folio.workspace.settings", "{}");
  macDark = false;
  show(project());
  applyAppearance(root, defaultAppearance);
  resetSetting(lookId);
  await settle();
  runs = told.length = 0;
});

describe("typing tells the settings listeners nothing", () => {
  it("100 keys: no listener runs, nothing is painted, the Mac is not told the theme", async () => {
    writeSetting(proseProjectIgnore, ["Eze"]); // read as a new list from every project object
    await settle();
    runs = told.length = 0;
    const before = painted();
    for (let i = 0; i < 100; i++) { key(); await settle(); }
    expect({ runs, told: told.length }).toEqual({ runs: 0, told: 0 });
    expect(painted()).toBe(before);
  });
});

describe("a real change is told once and at once", () => {
  const inProject: [string, () => void, () => unknown, unknown][] = [
    ["note placement", () => writeSetting(notePlacement, "end"), () => readSetting(notePlacement), "end"],
    ["page layout", () => writeSetting(pageLayout, { zoom: 1.5 } as never), () => readSetting(pageLayout), { zoom: 1.5 }],
    ["goals", () => writeSetting(goals, { words: 500 } as never), () => readSetting(goals), { words: 500 }],
    ["hidden rows", () => writeSetting(sidebarHidden, ["history"]), () => readSetting(sidebarHidden), ["history"]],
    ["Scroll through sections", () => writeSetting(scrollThroughSections, true), () => readSetting(scrollThroughSections), true],
    ["ignored words", () => writeSetting(proseProjectIgnore, ["Eze"]), () => readSetting(proseProjectIgnore), ["Eze"]],
  ];
  it.each(inProject)("a setting kept in the project, and its undo: %s", (_name, change, read, value) => {
    const old = open!, before = read();
    let heard: unknown;
    const stop = onSettingsChange(() => { heard = read(); });
    change();
    expect(runs).toBe(1);
    expect(heard).toEqual(value);
    show({ ...old, revision: open!.revision + 1 });
    expect(runs).toBe(2);
    expect(heard).toEqual(before);
    stop();
  });

  it("opening, switching and closing a project", () => {
    const p2 = project("p2");
    show(p2);
    expect(runs).toBe(1);
    bindProject(p2, mutate); // a redraw with the same project
    expect(runs).toBe(1);
    show(null);
    show(project());
    expect(runs).toBe(3);
  });

  const looks: [string, () => void, [string, string], string | null][] = [
    ["look", () => writeSetting(lookId, "sepia"), ["--paper", ""], "light"],
    ["accent colour", () => writeSetting(accent, "#884400"), ["--accent-plain", "#884400"], null],
    ["page colour", () => writeSetting(pageColour, "#112233"), ["--page", "#112233"], null],
    ["desk colour", () => writeSetting(deskColour, "#445566"), ["--desk", "#445566"], null],
    ["text size", () => writeSetting(textScale, 1.2), ["--type-scale", "1.2"], null],
    ["density", () => writeSetting(density, "roomy"), ["--density", "1.1"], null],
    ["focus dimming", () => writeSetting(focusDim, 0.3), ["--focus-dim", "0.3"], null],
  ];
  it.each(looks)("an app-wide choice is painted, also between key presses: %s", async (_name, change, [token, value], theme) => {
    key();
    change();
    key();
    await settle();
    expect(runs).toBe(1);
    expect(root.props.get(token)).toBeTruthy();
    if (value) expect(root.props.get(token)).toBe(value);
    expect(told.at(-1)).toBe(theme);
    const now = painted();
    applyAppearanceExtras(root as unknown as HTMLElement); // painting it all again changes nothing
    expect(painted()).toBe(now);
  });

  it("Theme, and the Mac going dark while the app is open", async () => {
    applyAppearance(root, { ...defaultAppearance, theme: "dark" });
    await settle();
    expect(root.dataset.theme).toBe("dark");
    expect(told.at(-1)).toBe("dark");
    applyAppearance(root, defaultAppearance);
    writeSetting(lookId, "night");
    writeSetting(pageColour, "#112233");
    writeSetting(pageWhiteInDark, true);
    await settle();
    expect(root.props.get("--page")).toBe("#112233");
    const day = root.props.get("--paper");
    macDark = true;
    macListeners.forEach((l) => l());
    await settle();
    expect(root.props.get("--paper")).not.toBe(day);
    expect(root.props.get("--page")).toBe("#ffffff");
    expect(told.at(-1)).toBeNull();
  });
});

it("no setting is ever left behind: whatever the listeners last saw still holds, over 5,000 made-up changes", () => {
  let seed = 11;
  const pick = <T>(list: T[]): T => list[(seed = (seed * 16807) % 2147483647) % list.length]!;
  const all = () => JSON.stringify(allSettings().map((def) => [def.id, readSetting(def) ?? null]));
  let seen = all();
  const stop = onSettingsChange(() => { seen = all(); });
  const odd: unknown[] = [undefined, null, {}, [], "", "apa", 0, true, "x".repeat(9_000), ["a", "a", " "], { notes: "end" }, { notes: "foot", noteNumbering: "section" }, { "writing.scrollThroughSections": true, "prose.projectIgnore": ["Eze", "Eze "] }, { "prose.projectIgnore": [1] }, { citationStyle: "apa", sources: [], footnotes: [] }];
  for (let i = 0; i < 5_000; i++) {
    const field = pick(["entries", "title", "settings", "documentSettings", "pageLayout", "goals", "sidebarHidden", "research", "project", "copy", "app"]);
    if (field === "project") show(pick([null, project("p1"), project("p2"), { id: "p3" } as Project]));
    else if (field === "copy") show(open && JSON.parse(JSON.stringify(open)));
    else if (field === "app") writeSetting(pick([accent, pageColour]), pick(["default", "#112233"]));
    else if (field === "entries") { if (open?.entries) key(); }
    else if (open) show({ ...open, [field]: pick(odd) });
    expect(all()).toBe(seen);
  }
  stop();
});
