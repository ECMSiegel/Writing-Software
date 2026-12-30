import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./registry";
import { SETTINGS_MAP_KEY, allSettings, hasStoredSetting, readSetting, resetSetting, useStorage, writeSetting } from "./store";
import { launch } from "./defs/launch";
import { focusHideToolbar as hideToolbarSetting } from "./defs/focus";
import { exportSetup, importSetup, loadSetup, makeUndo, templatesLeftOut } from "./setupFile";
import { defaultDocumentSettings } from "../research/types";
import { setInterfaceFont } from "../fonts/registry";
import { current, finishNotice } from "../components/noticeQueue";
import { customLooks, saveCustomLook } from "../looks/looks";
import { exportLookFile, loadLookFile, readLookFile } from "../looks/lookFile";
import { getShortcutOverrides, setShortcutOverrides } from "../shortcuts/store";
import { applyNewProjectDefaults, newProjectDefaults, saveProjectAsDefaults, startsFromBlank } from "./defs/defaults";
import { writingTemplates } from "../templates";
import { scrollThroughSections } from "./defs/scrollThroughSections";
import { newProject } from "../model";
import { lookId } from "./defs/look";
import { backupFolder } from "./defs/backup";
import { fakeStorage } from "../test/fakeStorage";

let store: ReturnType<typeof fakeStorage>;
beforeEach(() => {
  store = fakeStorage({ "folio.project.secret": "WRITING", "personal-word.templates": "[]" });
  useStorage(store);
  setShortcutOverrides({});
});

const LOOK = {
  id: "my-look", name: "My look", base: "auto",
  tokens: { "--paper": "#fffaf0" }, darkTokens: { "--paper": "#111111" },
};
const file = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ format: "personal-word-setup", version: 1, settings: {}, shortcuts: {}, looks: [], ...over });

describe("setup file", () => {
  it("saves, resets everything, loads, and the values return", () => {
    writeSetting(launch, "tabs");
    writeSetting(hideToolbarSetting, false);
    saveCustomLook(LOOK as never);
    setShortcutOverrides({ focusMode: { key: "g", meta: true, shift: true } });
    const text = exportSetup();
    resetSetting(launch); resetSetting(hideToolbarSetting);
    setShortcutOverrides({});
    expect(readSetting(hideToolbarSetting)).toBe(true);
    expect(importSetup(text)).toMatchObject({ ok: true });
    expect(readSetting(launch)).toBe("tabs");
    expect(readSetting(hideToolbarSetting)).toBe(false);
    expect(getShortcutOverrides().focusMode).toEqual({ key: "g", meta: true, shift: true });
    expect(customLooks().map((l) => l.id)).toContain("my-look");
  });

  it("accepts the retired ids typing.smart and toolbar.mode, changes nothing else, and keeps stored values", () => {
    store.data.set("folio.workspace.settings", JSON.stringify({ "typing.smart": false, "toolbar.mode": "selection" }));
    const r = importSetup(file({ settings: { "typing.smart": false, "toolbar.mode": "selection", "general.launch": "tabs" } }));
    expect(r).toMatchObject({ ok: true });
    expect(readSetting(launch)).toBe("tabs");
    const map = JSON.parse(store.data.get("folio.workspace.settings") ?? "{}");
    expect(map["typing.smart"]).toBe(false);
    expect(map["toolbar.mode"]).toBe("selection");
    expect(importSetup(file({ settings: { "toolbar.mode": "bar" } }))).toMatchObject({ ok: true });
    expect(exportSetup()).not.toContain("typing.smart");
    expect(exportSetup()).not.toContain("toolbar.mode");
  });
  it("refuses a retired id with a value it never had, and still refuses an invented id", () => {
    expect(importSetup(file({ settings: { "typing.smart": "yes" } })).ok).toBe(false);
    expect(importSetup(file({ settings: { "toolbar.mode": "other" } })).ok).toBe(false);
    expect(importSetup(file({ settings: { "toolbar.mode": true } })).ok).toBe(false);
    expect(importSetup(file({ settings: { "no.such.setting": 1 } })).ok).toBe(false);
  });

  it("holds settings, shortcuts and looks only: no writing, no other folio key", () => {
    const parsed = JSON.parse(exportSetup());
    expect(Object.keys(parsed).sort()).toEqual(["format", "looks", "settings", "shortcuts", "version"]);
    expect(exportSetup()).not.toContain("WRITING");
    expect(parsed.settings).not.toHaveProperty("look.custom");
  });

  it("names no setting that only draws buttons", () => {
    const { settings } = JSON.parse(exportSetup()) as { settings: object };
    expect(allSettings().filter((def) => def.buttonsOnly && def.id in settings).map((def) => def.id)).toEqual([]);
  });
  it("loading never touches a key that is not a setting", () => {
    importSetup(file({ settings: { "focus.hideToolbar": false } }));
    expect(store.data.get("folio.project.secret")).toBe("WRITING");
    expect(store.data.get("personal-word.templates")).toBe("[]");
  });

  const refused: [string, string][] = [
    ["not JSON", "{nope"],
    ["wrong format", file({ format: "personal-word-look" })],
    ["a newer version", file({ version: 2 })],
    ["an unknown setting id", file({ settings: { "focus.hideToolbar": false, "no.such.setting": 1 } })],
    ["a value of the wrong kind", file({ settings: { "focus.hideToolbar": false, "general.launch": "yes" } })],
    ["an invalid look", file({ settings: { "focus.hideToolbar": false }, looks: [{ ...LOOK, tokens: { "--paper": "red; x" } }] })],
    ["a refused shortcut", file({ settings: { "focus.hideToolbar": false }, shortcuts: { focusMode: { key: "c", meta: true } } })],
    ["a project field", file({ projects: [{ id: "x" }] })],
  ];
  it.each(refused)("refuses %s and changes nothing", (_name, text) => {
    const before = JSON.stringify([...store.data]);
    const result = importSetup(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason.length).toBeGreaterThan(5);
    expect(JSON.stringify([...store.data])).toBe(before);
    expect(readSetting(hideToolbarSetting)).toBe(true);
    expect(getShortcutOverrides()).toEqual({});
  });
  it("says it is from a newer version", () => {
    const result = importSetup(file({ version: 2 }));
    expect(!result.ok && result.reason).toMatch(/newer/);
  });
});

describe("look file", () => {
  it("round trips a look with a night version through parseLook", () => {
    const text = exportLookFile(LOOK as never);
    const read = readLookFile(text);
    expect(read).toMatchObject({ ok: true });
    expect(read.ok && read.look.darkTokens).toEqual({ "--paper": "#111111" });
  });
  it("refuses bad tokens, a newer version and another format", () => {
    const body = (over: object) => JSON.stringify({ format: "personal-word-look", version: 1, look: LOOK, ...over });
    expect(readLookFile(body({ look: { ...LOOK, darkTokens: { "--paper": "url(x)" } } })).ok).toBe(false);
    expect(readLookFile(body({ version: 2 })).ok).toBe(false);
    expect(readLookFile(body({ format: "personal-word-setup" })).ok).toBe(false);
    expect(readLookFile("{").ok).toBe(false);
  });
});

describe("new project defaults", () => {
  it("do nothing until saved, then fill a new project's page and export settings", () => {
    const plain = newProject("A");
    expect(applyNewProjectDefaults(plain)).toEqual(plain);
    writeSetting(newProjectDefaults, {
      documentSettings: { fontSize: 14, lineSpacing: 1.5 },
      pageLayout: { mode: "pages", paper: "a4", margin: 72, zoom: 100 },
    });
    const next = applyNewProjectDefaults(newProject("B"));
    expect(next.documentSettings).toMatchObject({ fontSize: 14, lineSpacing: 1.5 });
    expect(next.pageLayout).toMatchObject({ paper: "a4", margin: 72 });
    expect(next.title).toBe("B");
  });
  it("a saved default must be shaped right", () => {
    store.data.set(SETTINGS_MAP_KEY, JSON.stringify({ "newProject.defaults": { pageLayout: "wide" } }));
    expect(readSetting(newProjectDefaults)).toEqual({});
  });
});

describe("saved defaults must leave a project that opens", () => {
  const stored = (v: unknown) => store.data.set(SETTINGS_MAP_KEY, JSON.stringify({ "newProject.defaults": v }));
  const layout = { mode: "pages", paper: "letter", margin: 96, zoom: 100 };
  it.each([
    ["a blank font", { documentSettings: { font: "  " } }],
    ["a negative margin", { documentSettings: { margins: { top: -1, right: 1, bottom: 1, left: 1 } } }],
    ["a page margin below zero", { pageLayout: { ...layout, margin: -5 } }],
    ["zoom above 200", { pageLayout: { ...layout, zoom: 9999 } }],
    ["zoom below 25", { pageLayout: { ...layout, zoom: 5 } }],
    ["a negative line length", { pageLayout: { ...layout, lineLength: -3 } }],
    ["prototype keys", { documentSettings: JSON.parse('{"__proto__":{"a":1}}') }],
  ])("refuses %s", (_n, value) => {
    stored(value);
    expect(readSetting(newProjectDefaults)).toEqual({});
  });
  it("drops page-layout keys it does not know", () => {
    stored({ pageLayout: { ...layout, junk: { a: 1 } } });
    expect(readSetting(newProjectDefaults).pageLayout).toEqual(layout);
  });
  it("a setup file with such a value is refused and changes nothing", () => {
    const before = JSON.stringify([...store.data]);
    const r = importSetup(file({ settings: { "newProject.defaults": { documentSettings: { font: " " } } } }));
    expect(r.ok).toBe(false);
    expect(JSON.stringify([...store.data])).toBe(before);
  });
  it.each(["__proto__", "hasOwnProperty", "constructor"])("a setup file with the document key %s is refused without throwing", (key) => {
    const text = `{"format":"personal-word-setup","version":1,"settings":{"newProject.defaults":{"documentSettings":{"${key}":1}}},"shortcuts":{},"looks":[]}`;
    let r: ReturnType<typeof importSetup> | undefined;
    expect(() => { r = importSetup(text); }).not.toThrow();
    expect(r?.ok).toBe(false);
  });
  it("refuses a file over 10 MB", () => {
    expect(importSetup(file() + " ".repeat(10_000_001)).ok).toBe(false);
    expect(importSetup(file()).ok).toBe(true);
  });
});

describe("defaults and templates", () => {
  it("apply to a Blank project and to one made from the saved template, never to another template", () => {
    writeSetting(newProjectDefaults, { documentSettings: { lineSpacing: 1.5 }, templateId: "essay" });
    const blank = { ...newProject("A"), templateId: "blank" };
    expect(applyNewProjectDefaults(blank).documentSettings).toMatchObject({ lineSpacing: 1.5 });
    const saved = { ...newProject("B"), templateId: "essay" };
    expect(applyNewProjectDefaults(saved).documentSettings).toMatchObject({ lineSpacing: 1.5 });
    const chosen = { ...newProject("C"), templateId: "chicago", documentSettings: { lineSpacing: 2 } as never };
    expect(applyNewProjectDefaults(chosen)).toEqual(chosen);
  });
  const blankLook = writingTemplates.find((t) => t.id === "blank")!.settings;
  const scrollOf = (p: ReturnType<typeof newProject>) => p.settings?.[scrollThroughSections.id];
  it("a project that brings no look starts with Blank's, Scroll on", () => {
    const got = startsFromBlank(newProject("A"));
    expect(got.documentSettings).toEqual(blankLook);
    expect(scrollOf(got)).toBe(true);
  });
  it("Blank's look never changes a key the project holds", () => {
    const own = { ...newProject("A"), documentSettings: { font: "mono" } as never, settings: { [scrollThroughSections.id]: false } };
    const got = startsFromBlank(own);
    expect(got.documentSettings).toEqual({ ...blankLook, font: "mono" });
    expect(scrollOf(got)).toBe(false);
    expect(own.documentSettings).toEqual({ font: "mono" });
  });
  it("a new Blank project has Scroll on unless the saved choice is off", () => {
    const blank = { ...newProject("A"), templateId: "blank" };
    expect(scrollOf(applyNewProjectDefaults(blank))).toBe(true);
    writeSetting(newProjectDefaults, { scrollThroughSections: false });
    expect(scrollOf(applyNewProjectDefaults(blank))).toBe(false);
  });
  it("a template the person saved takes only a saved Scroll choice", () => {
    writeSetting(newProjectDefaults, { templateId: "essay" });
    const saved = { ...newProject("B"), templateId: "essay" };
    expect(scrollOf(applyNewProjectDefaults(saved))).toBeUndefined();
  });
  it("saved margins keep their four sides unlinked", () => {
    const margins = { top: 96, right: 72, bottom: 96, left: 144 };
    saveProjectAsDefaults({}, { mode: "pages", paper: "letter", margin: 96, zoom: 100, margins, marginsLinked: false });
    const blank = applyNewProjectDefaults({ ...newProject("A"), templateId: "blank" });
    expect(blank.pageLayout).toMatchObject({ margins, marginsLinked: false });
  });
});

describe("a full store", () => {
  const full = () => {
    store.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
  };
  it("a loaded setup, a loaded look and new-project defaults are in use", () => {
    writeSetting(launch, "tabs");
    saveCustomLook(LOOK as never);
    const text = exportSetup();
    useStorage((store = fakeStorage()));
    full();
    expect(loadSetup(text)).toMatchObject({ ok: true });
    expect(readSetting(launch)).toBe("tabs");
    expect(customLooks().map((l) => l.id)).toEqual(["my-look"]);
    expect(loadLookFile(exportLookFile({ ...LOOK, id: "later", name: "Later" } as never)).ok).toBe(true);
    expect(customLooks().map((l) => l.id)).toEqual(["my-look", "later"]);
    expect(saveProjectAsDefaults({ lineSpacing: 1 }, undefined)).toEqual({ ok: true });
    expect(readSetting(newProjectDefaults)).toEqual({ documentSettings: { lineSpacing: 1 } });
  });
  it("the interface font chosen then is the one a setup file saves and its Undo puts back", () => {
    vi.stubGlobal("localStorage", store);
    vi.stubGlobal("document", { documentElement: { style: { setProperty: () => {} } } });
    full();
    while (current()) finishNotice(current()!.id);
    setInterfaceFont("Georgia, serif");
    expect(current()?.text).toMatch(/^Settings could not be saved/);
    const saved = () => JSON.parse(exportSetup()).settings["general.interfaceFont"];
    expect(saved()).toBe("Georgia, serif");
    const loaded = loadSetup(file({ settings: { "general.interfaceFont": "Verdana, sans-serif" } }));
    expect(loaded.ok && loaded.undo()).toEqual({ ok: true });
    expect(saved()).toBe("Georgia, serif");
    vi.unstubAllGlobals();
  });
});

describe("setup looks with taken ids", () => {
  it("keeps the person's own look and gives the file's different look a fresh id; the chosen look follows", () => {
    saveCustomLook({ ...LOOK, id: "mine", name: "Mine" } as never);
    const text = file({
      settings: { "look.id": "mine" },
      looks: [{ ...LOOK, id: "mine", name: "From a friend", tokens: { "--paper": "#eeeeee" } }],
    });
    expect(importSetup(text)).toMatchObject({ ok: true });
    const looks = customLooks();
    expect(looks.find((l) => l.id === "mine")?.name).toBe("Mine");
    const added = looks.find((l) => l.name === "From a friend");
    expect(added && added.id).not.toBe("mine");
    expect(readSetting(lookId)).toBe(added!.id);
  });
  it("skips a look identical to one already there", () => {
    saveCustomLook({ ...LOOK, id: "mine" } as never);
    importSetup(file({ looks: [{ ...LOOK, id: "mine" }] }));
    expect(customLooks().filter((l) => l.id.startsWith("mine"))).toHaveLength(1);
  });
});

describe("shortcut sets are checked as a whole", () => {
  const swap = { save: { key: "s", meta: true, alt: true }, snapshot: { key: "s", meta: true } };
  it("a swapped pair round trips", () => {
    setShortcutOverrides(swap);
    const text = exportSetup();
    setShortcutOverrides({});
    expect(importSetup(text)).toMatchObject({ ok: true });
    expect(getShortcutOverrides()).toEqual(swap);
  });
  it("order does not matter", () => {
    const reversed = { snapshot: swap.snapshot, save: swap.save };
    expect(importSetup(file({ shortcuts: reversed }))).toMatchObject({ ok: true });
    expect(getShortcutOverrides()).toEqual(swap);
  });
  it("a set that clashes once complete is still refused", () => {
    const r = importSetup(file({ shortcuts: { save: swap.save } }));
    expect(r.ok).toBe(false);
  });
});

describe("undo a setup load", () => {
  const seed = () => {
    writeSetting(hideToolbarSetting, false);
    saveCustomLook({ ...LOOK, id: "mine", name: "Mine" } as never);
    writeSetting(lookId, "mine");
    setShortcutOverrides({ save: { key: "s", meta: true, alt: true }, snapshot: { key: "s", meta: true } });
  };
  const incoming = () => file({
    settings: { "focus.hideToolbar": true, "look.id": "mine" },
    shortcuts: { focusMode: { key: "g", meta: true, shift: true } },
    looks: [{ ...LOOK, id: "mine", name: "From a friend", tokens: { "--paper": "#eeeeee" } }],
  });
  it("restores settings, shortcuts, looks and the chosen look exactly", () => {
    seed();
    const before = exportSetup();
    const looksBefore = JSON.stringify(customLooks());
    const r = loadSetup(incoming());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(readSetting(hideToolbarSetting)).toBe(true);
    expect(readSetting(lookId)).not.toBe("mine");
    expect(getShortcutOverrides()).toEqual({ focusMode: { key: "g", meta: true, shift: true } });
    expect(r.undo()).toMatchObject({ ok: true });
    expect(exportSetup()).toBe(before);
    expect(readSetting(lookId)).toBe("mine");
    expect(JSON.stringify(customLooks())).toBe(looksBefore);
  });
  it("deletes only the looks this load added", () => {
    seed();
    const r = loadSetup(incoming());
    if (!r.ok) throw new Error(r.reason);
    const later = loadLookFile(exportLookFile({ ...LOOK, id: "later", name: "Later" } as never));
    expect(later.ok).toBe(true);
    r.undo();
    const ids = customLooks().map((l) => l.id);
    expect(ids).toContain("later");
    expect(ids).toContain("mine");
    expect(ids).toHaveLength(2);
  });
  it("an Undo that cannot put things back changes nothing more and says so", () => {
    saveCustomLook({ ...LOOK, id: "added" } as never);
    const before = JSON.stringify([...store.data]);
    const r = makeUndo("{not a setup", ["added"])();
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/Undo could not put/);
    expect(JSON.stringify([...store.data])).toBe(before);
  });
  it("a look.id naming no look falls back to Default", () => {
    writeSetting(lookId, "mine-old");
    expect(importSetup(file({ settings: { "look.id": "ghost" } }))).toMatchObject({ ok: true });
    expect(readSetting(lookId)).toBe("default");
  });
});

describe("the backup folder never travels in a setup file", () => {
  const stored = () => store.data.get("folio.workspace.settings");

  it("is left out of an export, chosen or turned off", () => {
    for (const folder of ["/Mine", ""]) {
      writeSetting(backupFolder, folder);
      expect(Object.keys(JSON.parse(exportSetup()).settings)).not.toContain("backup.folder");
    }
  });

  it.each(["/Somewhere", null])("accepts %j and changes nothing", (value) => {
    expect(importSetup(file({ settings: { "backup.folder": value } }))).toEqual({ ok: true });
    expect(hasStoredSetting(backupFolder)).toBe(false);
    writeSetting(backupFolder, "/Mine");
    const before = stored();
    expect(importSetup(file({ settings: { "backup.folder": value } }))).toEqual({ ok: true });
    expect(stored()).toBe(before);
  });

  it("refuses a value that is not a folder", () => {
    expect(importSetup(file({ settings: { "backup.folder": 7 } }))).toEqual({
      ok: false,
      reason: "The value for Automatic backups (backup.folder) is not usable.",
    });
  });

  it("loads a setup saved by 0.7.0 and leaves the stored folder alone", () => {
    const old = readFileSync("tests/fixtures/before-rename/setup.pwsetup", "utf8");
    expect(JSON.parse(old).settings["backup.folder"]).toBe("");
    writeSetting(backupFolder, "/Mine");
    expect(importSetup(old)).toMatchObject({ ok: true });
    expect(readSetting(backupFolder)).toBe("/Mine");
  });

  it("is as it was after a load and its Undo", () => {
    writeSetting(backupFolder, "/Mine");
    const r = loadSetup(file({ settings: { "backup.folder": "/Theirs", "general.launch": "tabs" } }));
    if (!r.ok) throw new Error(r.reason);
    expect(readSetting(backupFolder)).toBe("/Mine");
    expect(r.undo()).toEqual({ ok: true });
    expect(readSetting(backupFolder)).toBe("/Mine");
  });
});

describe("use this project's settings for new projects", () => {
  const layout = { mode: "pages" as const, paper: "letter", margin: 96, zoom: 100 };
  it("writes nothing and says why when the margin is out of range", () => {
    const before = JSON.stringify([...store.data]);
    const r = saveProjectAsDefaults({ lineSpacing: 1 }, { ...layout, margin: 288 } as never);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/margin/);
    expect(JSON.stringify([...store.data])).toBe(before);
  });
  it("writes nothing for an export setting a project cannot open with", () => {
    const r = saveProjectAsDefaults({ font: " " }, layout as never);
    expect(r.ok).toBe(false);
    expect(readSetting(newProjectDefaults)).toEqual({});
  });
  it("asks for a project when none is open", () => {
    expect(saveProjectAsDefaults({}, undefined).ok).toBe(false);
  });
  it("keeps no page setup of an earlier project when this one has none of its own", () => {
    saveProjectAsDefaults({ lineSpacing: 1 }, { ...layout, paper: "a4" } as never);
    expect(saveProjectAsDefaults({ lineSpacing: 2 }, undefined)).toEqual({ ok: true });
    expect(readSetting(newProjectDefaults)).toEqual({ documentSettings: { lineSpacing: 2 } });
    expect(applyNewProjectDefaults(newProject("C")).pageLayout).toBeUndefined();
  });
  it("saves good settings", () => {
    expect(saveProjectAsDefaults({ lineSpacing: 1 }, layout as never)).toMatchObject({ ok: true });
    expect(readSetting(newProjectDefaults)).toMatchObject({ documentSettings: { lineSpacing: 1 }, pageLayout: layout });
  });
});

describe("new project defaults never carry header words, and keep the Scroll choice", () => {
  const layout = { mode: "pages" as const, paper: "letter", margin: 96, zoom: 100 };
  it("saving from a project with header, footer and front-matter words stores none of them", () => {
    const r = saveProjectAsDefaults(
      { lineSpacing: 1, pageHeaderText: "Siegel", pageFooterText: "Draft", frontMatterEnd: "Contents", screenFont: "Georgia" } as never,
      layout as never,
    );
    expect(r.ok).toBe(true);
    expect(readSetting(newProjectDefaults).documentSettings).toEqual({ lineSpacing: 1 });
  });
  it("an old saved value that still holds header words is read without them", () => {
    const got = newProjectDefaults.parse({ documentSettings: { lineSpacing: 1, pageHeaderText: "Siegel", frontMatterEnd: "Contents" } });
    expect(got?.documentSettings).toEqual({ lineSpacing: 1 });
  });
  it("saving stamps the Scroll choice; a Scroll value that is not a boolean is refused", () => {
    expect(saveProjectAsDefaults({ lineSpacing: 1 }, layout as never, true)).toMatchObject({ ok: true });
    expect(readSetting(newProjectDefaults)).toMatchObject({ scrollThroughSections: true });
    expect(newProjectDefaults.parse({ scrollThroughSections: "yes" })).toBeUndefined();
  });
});

describe("a custom look shown under a free name (native fixes, 2026-12-07)", () => {
  it("a setup file holding a stored look named like a built-in one imports without adding a copy", () => {
    saveCustomLook({ id: "default-2", name: "Default", base: "auto", tokens: {} });
    expect(customLooks().map((l) => l.name)).toEqual(["Default 2"]);
    const text = exportSetup();
    expect(JSON.parse(text).looks[0].name).toBe("Default");
    expect(loadSetup(text).ok).toBe(true);
    expect(customLooks().map((l) => l.id)).toEqual(["default-2"]);
  });
});

describe("own templates travel in a setup file", () => {
  const T = (name: string, title = "One") => ({ id: `id-${name}`, name, description: "Mine.", custom: true, settings: defaultDocumentSettings, sections: [{ title, content: { type: "doc", content: [{ type: "paragraph" }] } }] });
  const own = () => JSON.parse(store.data.get("personal-word.templates")!) as { id: string; name: string; sections: { title: string }[] }[];
  const keep = (...templates: unknown[]) => store.data.set("personal-word.templates", JSON.stringify(templates));
  beforeEach(() => { vi.stubGlobal("localStorage", store); return () => vi.unstubAllGlobals(); });

  it("the file holds them, and has no such part when there are none", () => {
    expect(JSON.parse(exportSetup())).not.toHaveProperty("templates");
    keep(T("Thesis"));
    expect(JSON.parse(exportSetup()).templates.map((t: { name: string }) => t.name)).toEqual(["Thesis"]);
  });
  it("one already there is skipped, a different one of the same name gets a number, also when it is loaded twice", () => {
    keep(T("Thesis"));
    const text = exportSetup();
    expect(loadSetup(text).ok).toBe(true);
    expect(own().map((t) => t.name)).toEqual(["Thesis"]);
    keep(T("Thesis", "Other"));
    for (let i = 0; i < 2; i++) expect(loadSetup(text).ok).toBe(true);
    expect(own().map((t) => [t.name, t.sections[0].title])).toEqual([["Thesis", "Other"], ["Thesis 2", "One"]]);
    expect(own()[0].id).not.toBe(own()[1].id);
  });
  it("Undo takes back the ones it added and no other", () => {
    keep(T("Thesis"), T("Letter"));
    const text = exportSetup();
    keep(T("Letter"));
    const loaded = loadSetup(text);
    expect(own().map((t) => t.name)).toEqual(["Letter", "Thesis"]);
    keep(...own(), T("Later"));
    expect(loaded.ok && loaded.undo()).toEqual({ ok: true });
    expect(own().map((t) => t.name)).toEqual(["Letter", "Later"]);
  });
  it("one bad template refuses the whole file and changes nothing", () => {
    for (const templates of [[T("Good"), { ...T("Bad"), sections: [] }], ["text"], [null], {}]) {
      const before = JSON.stringify([...store.data]);
      expect(importSetup(file({ settings: { "general.launch": "tabs" }, templates })).ok).toBe(false);
      expect(JSON.stringify([...store.data])).toBe(before);
    }
  });
  it("one this version cannot read is left out and named, so the file still loads", () => {
    keep(T("Good"), { ...T("Broken"), sections: [] });
    expect(templatesLeftOut()).toEqual(["Broken"]);
    const text = exportSetup();
    expect(JSON.parse(text).templates.map((t: { name: string }) => t.name)).toEqual(["Good"]);
    expect(importSetup(text).ok).toBe(true);
  });
  it("a store with no room for them refuses the whole file", () => {
    keep(T("Thesis"));
    const text = exportSetup();
    keep();
    store.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
    const before = JSON.stringify([...store.data]);
    expect(importSetup(text)).toMatchObject({ ok: false });
    expect(JSON.stringify([...store.data])).toBe(before);
  });
});
