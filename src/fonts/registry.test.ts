import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDocumentFontOptions, initFonts, refreshFonts, setInterfaceFont } from "./registry";
import { listUserFonts, userFontBytes } from "./store";
import { listSystemFamilies } from "./system";
import type { UserFont } from "./types";

vi.mock("./store", () => ({ listUserFonts: vi.fn(), userFontBytes: vi.fn() }));
vi.mock("./system", () => ({ listSystemFamilies: vi.fn() }));

const KEY = "folio.workspace.interfaceFont";
const MENLO = '"Menlo", sans-serif';
const store = new Map<string, string>();
const vars = new Map<string, string>();
const uiFont = () => vars.get("--ui-font") ?? "";

describe("initFonts saved interface font", () => {
  beforeEach(() => {
    store.clear();
    vars.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
    vi.stubGlobal("document", {
      documentElement: { style: { setProperty: (name: string, value: string) => void vars.set(name, value) } },
      fonts: [],
    });
    vi.mocked(listUserFonts).mockReset();
    vi.mocked(listSystemFamilies).mockReset();
  });

  it("applies the saved font before the font lists resolve", async () => {
    localStorage.setItem(KEY, MENLO);
    let release: (value: string[]) => void = () => {};
    vi.mocked(listUserFonts).mockResolvedValue([]);
    vi.mocked(listSystemFamilies).mockReturnValue(new Promise<string[]>((resolve) => { release = resolve; }));
    const pending = initFonts();
    expect(uiFont()).toBe(MENLO);
    release(["Menlo"]);
    await pending;
    expect(uiFont()).toBe(MENLO);
  });

  it("keeps a saved added font when the added-font list failed to load", async () => {
    localStorage.setItem(KEY, MENLO);
    vi.mocked(listUserFonts).mockRejectedValue(new Error("store failed"));
    vi.mocked(listSystemFamilies).mockResolvedValue(["Georgia"]);
    await initFonts();
    expect(localStorage.getItem(KEY)).toBe(MENLO);
    expect(uiFont()).toBe(MENLO);
  });

  it("keeps the saved font when the installed list is empty", async () => {
    localStorage.setItem(KEY, MENLO);
    vi.mocked(listUserFonts).mockResolvedValue([]);
    vi.mocked(listSystemFamilies).mockResolvedValue([]);
    await initFonts();
    expect(localStorage.getItem(KEY)).toBe(MENLO);
    expect(uiFont()).toBe(MENLO);
  });

  it("resets to System when the list loaded and the font is truly absent", async () => {
    localStorage.setItem(KEY, MENLO);
    vi.mocked(listUserFonts).mockResolvedValue([]);
    vi.mocked(listSystemFamilies).mockResolvedValue(["Georgia"]);
    await initFonts();
    expect(localStorage.getItem(KEY)).toMatch(/^-apple-system/);
    expect(uiFont()).toMatch(/^-apple-system/);
  });

  // Last: a choice the store refused is held for as long as the module lives.
  it("a full store neither stops a font choice nor the start (NOTE17)", async () => {
    localStorage.setItem(KEY, "Georgia, serif");
    localStorage.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
    expect(() => setInterfaceFont(MENLO)).not.toThrow();
    expect(uiFont()).toBe(MENLO);
    vi.mocked(listUserFonts).mockResolvedValue([]);
    vi.mocked(listSystemFamilies).mockResolvedValue(["Menlo"]);
    await initFonts();
    expect(uiFont()).toBe(MENLO); // the choice, not what the store still holds
    // The chosen font is gone: the start tries to write the fallback down, and is refused too.
    vi.mocked(listSystemFamilies).mockResolvedValue(["Arial"]);
    await expect(initFonts()).resolves.toBeUndefined();
    expect(uiFont()).toMatch(/^-apple-system/);
  });
});

describe("an added font that is removed", () => {
  it("leaves the page, and a new file under its name is the one loaded (BUG047)", async () => {
    const page = new Set<{ family: string; weight: string; style: string; file: number }>();
    vi.stubGlobal("document", { fonts: page, styleSheets: [] });
    vi.stubGlobal("FontFace", class {
      file: number;
      weight: string;
      style: string;
      constructor(public family: string, data: ArrayBuffer, look: { weight: string; style: string }) {
        this.file = new Uint8Array(data)[0];
        this.weight = look.weight;
        this.style = look.style;
      }
      async load() { return this; }
    });
    const mine: UserFont = { id: "myfont-regular", family: "MyFont", style: "regular", fileName: "my.ttf", format: "ttf" };
    const inPage = () => [...page].map((face) => face.file);
    vi.mocked(listUserFonts).mockReset().mockResolvedValue([mine]);
    vi.mocked(userFontBytes).mockReset().mockResolvedValue(new Uint8Array([1]));
    await refreshFonts();
    await refreshFonts();
    expect(inPage()).toEqual([1]);
    vi.mocked(listUserFonts).mockResolvedValue([]);
    await refreshFonts();
    expect(inPage()).toEqual([]);
    vi.mocked(listUserFonts).mockResolvedValue([mine]);
    vi.mocked(userFontBytes).mockResolvedValue(new Uint8Array([2]));
    await refreshFonts();
    expect(inPage()).toEqual([2]);
    // Two at once (the start and Settings) put it there once, and one removed while its file is read does not come.
    vi.mocked(listUserFonts).mockResolvedValue([]);
    await refreshFonts();
    vi.mocked(listUserFonts).mockResolvedValue([mine]);
    await Promise.all([refreshFonts(), refreshFonts()]);
    expect(inPage()).toEqual([2]);
    vi.mocked(listUserFonts).mockResolvedValue([]);
    await refreshFonts();
    expect(inPage()).toEqual([]);
    let read = (_: Uint8Array<ArrayBuffer>) => {};
    vi.mocked(listUserFonts).mockResolvedValue([mine]);
    vi.mocked(userFontBytes).mockReturnValue(new Promise((done) => (read = done)));
    const slow = refreshFonts();
    await vi.waitFor(() => expect(userFontBytes).toHaveBeenCalledTimes(5));
    vi.mocked(listUserFonts).mockResolvedValue([]);
    await refreshFonts();
    // And a new file under its name, added before the old one has been read, is the one that stays.
    vi.mocked(listUserFonts).mockResolvedValue([mine]);
    let readNew = (_: Uint8Array<ArrayBuffer>) => {};
    vi.mocked(userFontBytes).mockReturnValue(new Promise((done) => (readNew = done)));
    const newer = refreshFonts();
    await vi.waitFor(() => expect(userFontBytes).toHaveBeenCalledTimes(6));
    read(new Uint8Array([3]));
    await slow;
    readNew(new Uint8Array([4]));
    await newer;
    expect(inPage()).toEqual([4]);
    vi.mocked(listUserFonts).mockResolvedValue([]);
    await refreshFonts();
    // The same with nothing in its place.
    vi.mocked(listUserFonts).mockResolvedValue([mine]);
    vi.mocked(userFontBytes).mockReturnValue(new Promise((done) => (read = done)));
    const late = refreshFonts();
    await vi.waitFor(() => expect(userFontBytes).toHaveBeenCalledTimes(7));
    vi.mocked(listUserFonts).mockResolvedValue([]);
    await refreshFonts();
    read(new Uint8Array([5]));
    await late;
    expect(inPage()).toEqual([]);
    // Added while the app, at its start, still lists the Mac's own fonts.
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    Object.assign(document, { documentElement: { style: { setProperty: () => {} } } });
    let list = (_: string[]) => {};
    vi.mocked(listSystemFamilies).mockReturnValue(new Promise((done) => (list = done)));
    vi.mocked(listUserFonts).mockResolvedValue([]);
    const start = initFonts();
    vi.mocked(listUserFonts).mockResolvedValue([mine]);
    vi.mocked(userFontBytes).mockReturnValue(new Promise((done) => (read = done)));
    const added = refreshFonts();
    await vi.waitFor(() => expect(userFontBytes).toHaveBeenCalledTimes(8));
    list([]);
    await start;
    read(new Uint8Array([6]));
    await added;
    expect(inPage()).toEqual([6]);
  });

  it("gives back the app's own face of that name, also when it is removed while another file is read", async () => {
    const own = { cssText: "own", style: { getPropertyValue: () => "Arimo" } };
    vi.stubGlobal("CSSFontFaceRule", class { static [Symbol.hasInstance] = (rule: unknown) => rule === own; });
    const sheet = { cssRules: [own] as unknown[], deleteRule(i: number) { this.cssRules.splice(i, 1); }, insertRule() { this.cssRules.push(own); } };
    vi.stubGlobal("document", { fonts: Object.assign(new Set(), { addEventListener: () => {} }), styleSheets: [sheet] });
    vi.stubGlobal("FontFace", class { async load() { return this; } });
    const slowFont: UserFont = { id: "slow-regular", family: "Slow", style: "regular", fileName: "s.ttf", format: "ttf" };
    const arimo: UserFont = { id: "arimo-regular", family: "Arimo", style: "regular", fileName: "a.ttf", format: "ttf" };
    vi.mocked(listUserFonts).mockReset().mockResolvedValue([slowFont, arimo]);
    let read = (_: Uint8Array<ArrayBuffer>) => {};
    vi.mocked(userFontBytes).mockReset().mockReturnValue(new Promise((done) => (read = done)));
    const first = refreshFonts();
    await vi.waitFor(() => expect(userFontBytes).toHaveBeenCalled());
    vi.mocked(listUserFonts).mockResolvedValue([]);
    await refreshFonts();
    read(new Uint8Array([1]));
    await first;
    expect(sheet.cssRules).toEqual([own]);
  });
});

describe("buildDocumentFontOptions", () => {
  it("puts added families first and only once, then unlisted installed families", () => {
    const fonts: UserFont[] = [
      { id: "a", family: "Trebuchet MS", style: "regular", fileName: "a.ttf", format: "ttf" },
      { id: "b", family: "Trebuchet MS", style: "bold", fileName: "b.ttf", format: "ttf" },
    ];
    const options = buildDocumentFontOptions(fonts, ["Georgia", "Trebuchet MS", "Verdana"]);
    expect(options.map(({ label }) => label)).toEqual(["Trebuchet MS", "Georgia", "Verdana"]);
    expect(options[0]).toMatchObject({ value: '"Trebuchet MS", sans-serif', style: { fontFamily: '"Trebuchet MS", sans-serif' } });
  });

  it("quotes digit-leading family names and deduplicates case-insensitively", () => {
    const options = buildDocumentFontOptions([], ["Source Sans 3", "Georgia", "georgia"]);
    expect(options.map(({ value }) => value)).toEqual([
      '"Source Sans 3", sans-serif',
      '"Georgia", sans-serif',
    ]);
  });
});
