import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false, invoke: vi.fn(async () => undefined) }));

// The native calls in the web version: a browser has no Mac to ask, and it is not the preview either.

let page: EventTarget & { open: ReturnType<typeof vi.fn> };
let clicked: { href: string; download: string }[];

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_FOLIO_HOME", "web");
  // A browser answers null for a window opened with noopener, also when it did open.
  page = Object.assign(new EventTarget(), { open: vi.fn(() => null) });
  clicked = [];
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", {
    addEventListener() {}, removeEventListener() {},
    documentElement: { style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => "" }, dataset: {}, setAttribute() {}, removeAttribute() {} }, // the app's modules look at it when they are loaded
    createElement: () => ({ href: "", download: "", click() { clicked.push({ href: this.href, download: this.download }); } }),
  });
});
afterEach(() => {
  delete (globalThis as { __previewOpened?: unknown }).__previewOpened;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("shell calls in the web version", () => {
  it("opens an https link in a new tab, before anything is waited for", async () => {
    const { openExternal, previewOpened } = await import("./shell");
    const done = openExternal("https://example.org/a");
    expect(page.open).toHaveBeenCalledWith("https://example.org/a", "_blank", "noopener,noreferrer");
    await done;
    expect(previewOpened).toEqual([]);
  });
  it("refuses a link that is not https", async () => {
    const { openExternal } = await import("./shell");
    for (const url of ["http://example.org", "javascript:alert(1)", "https://a b"]) await expect(openExternal(url)).rejects.toThrow("https");
    expect(page.open).not.toHaveBeenCalled();
  });
  it("asks the page to show a PDF for printing, and keeps no note of it", async () => {
    const { printPdf, previewOpened } = await import("./shell");
    const asked: unknown[] = [];
    page.addEventListener("personal-word:web-print", (e) => asked.push((e as CustomEvent).detail));
    const bytes = Uint8Array.of(1, 2, 3);
    expect(await printPdf(bytes, "Tides.pdf")).toBe("preview");
    expect(asked).toEqual([{ bytes, name: "Tides.pdf" }]);
    expect(previewOpened).toEqual([]);
  });
  it("downloads the PDF where the Mac would open Preview, and reveals nothing", async () => {
    const { openInPreview, revealPath, previewOpened } = await import("./shell");
    await openInPreview(Uint8Array.of(1), "Tides.pdf");
    await revealPath("/anywhere");
    expect(clicked.map((c) => c.download)).toEqual(["Tides.pdf"]);
    expect(previewOpened).toEqual([]);
  });
  it("gives the specs' list to the preview only", async () => {
    await import("./shell");
    expect((globalThis as { __previewOpened?: unknown }).__previewOpened).toBeUndefined();
    vi.resetModules();
    vi.stubEnv("VITE_FOLIO_HOME", "");
    const preview = await import("./shell");
    expect((globalThis as { __previewOpened?: unknown }).__previewOpened).toBe(preview.previewOpened);
  });
});

describe("what a browser has no place for", () => {
  it("keeps and listens to nothing: Dock icon and menu, menu bar, app links", async () => {
    const icon = await import("./appicon");
    const dock = await import("./dock");
    const menu = await import("./menu");
    const links = await import("./links");
    await icon.setDockIcon(Uint8Array.of(1));
    expect(icon.previewDockIcon).toEqual({ size: 0, last: null });
    await dock.setDockRecent([{ id: "a", title: "A" }]);
    expect(dock.previewDockRecent.list).toEqual([]);
    await menu.setAppMenu([{ title: "File", items: [] }]);
    expect(menu.previewMenu.model).toBeNull();
    const heard = vi.fn();
    const stops = [await menu.onMenuClick(heard), await links.onOpenLink(heard)];
    menu.clickPreviewMenu("file.print");
    links.previewOpenLink(["personalword://open"]);
    expect(heard).not.toHaveBeenCalled();
    for (const stop of stops) stop();
  });
  it("says that a backup folder needs the Mac app, and lists no backup", async () => {
    const { backupNow, listBackups } = await import("./backup");
    await expect(backupNow("p", "/B", 10, "Tides")).rejects.toThrow(
      "Backups to a folder need the Mac app. Save a copy of the project instead.");
    expect(await listBackups("p", "/B")).toEqual([]);
  });
  it("starts none of the overlays that feed them; the preview starts all five", async () => {
    const started = async () => {
      vi.resetModules();
      for (const name of ["AppIcon", "BackupTimer", "MenuBridge", "RecentProjects", "LinkOpener"]) await import(`../app/overlays/${name}.tsx`);
      const { allOverlays } = await import("../app/overlays");
      return allOverlays().filter((o) => o.render({ app: {} } as never) !== null).map((o) => o.id);
    };
    expect(await started()).toEqual([]);
    vi.stubEnv("VITE_FOLIO_HOME", "");
    expect(await started()).toEqual(["appIcon", "backupTimer", "menuBridge", "recentProjects", "linkOpener"]);
  });
  it("holds the print preview in the web version only", async () => {
    const defined = async () => {
      vi.resetModules();
      await import("../app/overlays/WebPrint");
      return (await import("../app/overlays")).allOverlays().map((o) => o.id);
    };
    expect(await defined()).toEqual(["webPrint"]);
    vi.stubEnv("VITE_FOLIO_HOME", "");
    expect(await defined()).toEqual([]);
  });
  it("offers no link to copy, and offers to restore from a backup", async () => {
    const { getAction } = await import("../actions/registry");
    const ctx = { project: { id: "p", entries: [{ id: "s", kind: "section" }] } } as never;
    expect(getAction("project.copyLink")!.enabled!(ctx, { id: "p" })).toBe(false);
    expect(getAction("section.copyLink")!.enabled!(ctx, { id: "s" })).toBe(false);
    expect(getAction("backup.restore")!.enabled!(ctx)).toBe(true);
  });
});

describe("health in the web version", () => {
  it("is never the preview's fixed \"ok\": a project that cannot be read says so", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null });
    const { webHome } = await import("../storeHomes/web/webHome");
    vi.spyOn(webHome, "loadRaw").mockRejectedValue(new Error("The stored project is damaged."));
    const { projectHealth } = await import("./health");
    expect(await projectHealth("p")).toMatchObject({ check: "The stored project is damaged.", savedAt: null, revision: null });
  });
});
