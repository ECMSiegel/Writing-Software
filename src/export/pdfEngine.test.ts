import { beforeEach, describe, expect, it, vi } from "vitest";
import { newProject } from "../model";
import type { ExportProject } from "./document";
import { defaultFontSource } from "./fontSource";
import { useStorage, writeSetting, SETTINGS_MAP_KEY } from "../settings/store";
import { pdfEngineSetting } from "../settings/defs/pdfEngine";
import { exportPdfChosen } from "./pdfEngine";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => true), invoke: vi.fn() }));
vi.mock("./pdf", () => ({ exportPdf: vi.fn() }));
vi.mock("./typst", () => ({ exportTypstPdf: vi.fn() }));

import { isTauri } from "@tauri-apps/api/core";
import { exportPdf } from "./pdf";
import { exportTypstPdf } from "./typst";

const isTauriMock = vi.mocked(isTauri);
const exportPdfMock = vi.mocked(exportPdf);
const exportTypstMock = vi.mocked(exportTypstPdf);

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => { data.delete(k); },
    setItem: (k: string, v: string) => { data.set(k, v); },
  } as Storage;
}

const project = newProject("Engine") as ExportProject;
const assets = new Map();
const blob = (name: string) => new Blob([name], { type: "application/pdf" });
const stored = (engine: string) => JSON.stringify({ [pdfEngineSetting.id]: engine });

/** The stored setting: `null` means nothing is stored (the default). */
function useEngine(engine: string | null) {
  useStorage(fakeStorage(engine === null ? {} : { [SETTINGS_MAP_KEY]: stored(engine) }));
}

describe("exportPdfChosen", () => {
  beforeEach(() => {
    exportPdfMock.mockReset();
    exportTypstMock.mockReset();
    isTauriMock.mockReturnValue(true);
  });

  it("a: with nothing stored in the Mac app, Typst runs: exportTypstPdf once with the default font source and its Blob returned", async () => {
    useEngine(null);
    const made = blob("typst");
    exportTypstMock.mockResolvedValue(made);
    const out = await exportPdfChosen(project, undefined, assets);
    expect(exportTypstMock).toHaveBeenCalledTimes(1);
    expect(exportTypstMock).toHaveBeenCalledWith(project, assets, expect.objectContaining({ resolve: expect.any(Function) }));
    expect(out).toBe(made);
    expect(exportPdfMock).not.toHaveBeenCalled();
    expect(defaultFontSource().resolve).toEqual(expect.any(Function));
  });

  it("with nothing stored in a browser, Classic runs once and Typst never", async () => {
    useEngine(null);
    isTauriMock.mockReturnValue(false);
    const made = blob("classic");
    exportPdfMock.mockResolvedValue(made);
    const out = await exportPdfChosen(project, undefined, assets);
    expect(exportPdfMock).toHaveBeenCalledTimes(1);
    expect(out).toBe(made);
    expect(exportTypstMock).not.toHaveBeenCalled();
  });

  it("b: with \"classic\" stored, the same Classic path runs", async () => {
    useEngine("classic");
    exportPdfMock.mockResolvedValue(blob("classic"));
    await exportPdfChosen(project, undefined, assets);
    expect(exportPdfMock).toHaveBeenCalledTimes(1);
    expect(exportTypstMock).not.toHaveBeenCalled();
  });

  it("c: with \"typst\" stored in the Mac app, exportTypstPdf runs once and exportPdf never", async () => {
    useEngine("typst");
    const made = blob("typst");
    exportTypstMock.mockResolvedValue(made);
    const out = await exportPdfChosen(project, undefined, assets);
    expect(exportTypstMock).toHaveBeenCalledTimes(1);
    expect(exportTypstMock).toHaveBeenCalledWith(project, assets, expect.objectContaining({ resolve: expect.any(Function) }));
    expect(out).toBe(made);
    expect(exportPdfMock).not.toHaveBeenCalled();
  });

  it("d: with \"typst\" stored in the browser preview, Classic runs and Typst does not", async () => {
    useEngine("typst");
    isTauriMock.mockReturnValue(false);
    exportPdfMock.mockResolvedValue(blob("classic"));
    await exportPdfChosen(project, undefined, assets);
    expect(exportPdfMock).toHaveBeenCalledTimes(1);
    expect(exportTypstMock).not.toHaveBeenCalled();
  });

  it("e: an unknown stored value reads as the default", async () => {
    useEngine("x");
    exportTypstMock.mockResolvedValue(blob("typst"));
    await exportPdfChosen(project, undefined, assets);
    expect(exportTypstMock).toHaveBeenCalledTimes(1);
    expect(exportPdfMock).not.toHaveBeenCalled();
  });

  it("f: injected font bytes reach exportPdf unchanged, and are ignored by Typst", async () => {
    const bytes = { regular: new Uint8Array([1, 2]) } as never;
    useEngine("classic");
    exportPdfMock.mockResolvedValue(blob("classic"));
    await exportPdfChosen(project, bytes, assets);
    expect(exportPdfMock.mock.calls[0][1]).toBe(bytes);

    useEngine("typst");
    exportTypstMock.mockResolvedValue(blob("typst"));
    await exportPdfChosen(project, bytes, assets);
    expect(exportTypstMock).toHaveBeenCalledTimes(1);
    expect(exportTypstMock.mock.calls[0]).toHaveLength(3);
  });

  it("the setting itself is Typst by default and writing Classic stores it", () => {
    useEngine(null);
    expect(pdfEngineSetting.default).toBe("typst");
    writeSetting(pdfEngineSetting, "classic");
    exportPdfMock.mockResolvedValue(blob("classic"));
    return exportPdfChosen(project, undefined, assets).then(() => {
      expect(exportPdfMock).toHaveBeenCalledTimes(1);
      expect(exportTypstMock).not.toHaveBeenCalled();
    });
  });
});

describe("exportPdfChosen onFacts", () => {
  const source = defaultFontSource();
  const onFacts = () => {};

  beforeEach(() => {
    exportPdfMock.mockReset().mockResolvedValue(blob("classic"));
    exportTypstMock.mockReset().mockResolvedValue(blob("typst"));
    isTauriMock.mockReturnValue(true);
  });

  it("is handed to Classic as its last argument", async () => {
    useEngine("classic");
    await exportPdfChosen(project, undefined, assets, source, onFacts);
    expect(exportPdfMock).toHaveBeenCalledWith(project, undefined, assets, source, onFacts);
  });

  it("is handed to Typst as its last argument", async () => {
    useEngine("typst");
    await exportPdfChosen(project, undefined, assets, source, onFacts);
    expect(exportTypstMock).toHaveBeenCalledWith(project, assets, source, onFacts);
  });
});
