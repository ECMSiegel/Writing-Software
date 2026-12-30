import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { requireBrowserAssets, setDesktopForTesting, storage } from "../storage";
import { browserAssetStore, createPendingPageCopy } from "../assets/assets";
import { createPendingPdf } from "../assets/pdf";
import { entry, newProject, type Project } from "../model";
import { home } from "./home";
import { macHome } from "./macHome";
import { previewHome } from "./previewHome";
import { lastCopyKey } from "./types";
import { memoryStorage } from "../test/memoryStorage";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false, invoke: vi.fn(async () => undefined) }));

const keep = (project: Project) => localStorage.setItem("folio.preview.project." + project.id, JSON.stringify(project));
const web = () => vi.stubEnv("VITE_FOLIO_HOME", "web");

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  setDesktopForTesting(false);
  vi.mocked(invoke).mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setDesktopForTesting(false);
});

describe("which home", () => {
  it("is the preview by default, the Mac in the app and the web in a web build", () => {
    expect(home().kind).toBe("preview");
    web();
    expect(home().kind).toBe("web");
    setDesktopForTesting(true);
    expect(home().kind).toBe("mac");
  });

  it("is the one storage.list() reaches", async () => {
    keep(newProject("In the preview"));
    expect((await storage.list()).projects.map((p) => p.title)).toEqual(["In the preview"]);
    expect(invoke).not.toHaveBeenCalled();

    web();
    await expect(storage.list()).rejects.toThrow("This browser does not let Writing Software keep projects."); // no IndexedDB here

    setDesktopForTesting(true);
    await storage.list();
    expect(invoke).toHaveBeenCalledWith("list_projects");
  });

  it("asks the Mac for one list at a time, so an older one never arrives last, and goes on after a refusal", async () => {
    const answers: { yes: (v: unknown) => void; no: (e: unknown) => void }[] = [];
    vi.mocked(invoke).mockImplementation(() => new Promise((yes, no) => answers.push({ yes, no })));
    const arrived: string[] = [];
    const first = macHome.list().catch(() => arrived.push("first refused"));
    const second = macHome.list().then(() => arrived.push("second"));
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    await new Promise((later) => setTimeout(later));
    expect(answers).toHaveLength(1);
    answers[0].no("No such file");
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1].yes({ projects: [], damaged: [] });
    await Promise.all([first, second]);
    expect(arrived).toEqual(["first refused", "second"]);
    vi.mocked(invoke).mockImplementation(async () => undefined);
  });

  it("has the web's own readers on the web only", () => {
    web();
    expect(home().kind).toBe("web");
    expect(typeof home().listKeptCopies).toBe("function");
    expect(typeof home().readWhole).toBe("function");
    expect(typeof home().findSections).toBe("function");
    for (const other of [macHome, previewHome]) {
      expect(other.listKeptCopies).toBeUndefined();
      expect(other.readWhole).toBeUndefined();
      expect(other.findSections).toBeUndefined();
    }
  });

  it("names the key a project's last downloaded copy is kept under", () => {
    expect(lastCopyKey("abc")).toBe("folio.web.lastCopy.abc");
  });
});

describe("the editing base", () => {
  it("moves on storage.open, once, with the stored revision, and on no other read", async () => {
    const project = { ...newProject("Base"), revision: 7 };
    keep(project);
    const adopt = vi.spyOn(previewHome, "adoptBase");

    await storage.open(project.id);
    expect(adopt.mock.calls).toEqual([[project.id, 7]]);

    adopt.mockClear();
    await storage.load(project.id);
    const key = await storage.snapshot(project.id, "Named");
    await storage.versions(project.id, false);
    await storage.version(project.id, key, false);
    await storage.list();
    expect(adopt).not.toHaveBeenCalled();
  });

  it("moves when the stored copy is refused for a table, and not when there is no project", async () => {
    const cell = { type: "tableCell", content: [{ type: "paragraph" }] };
    const table = {
      type: "table",
      content: [
        { type: "tableRow", content: [cell, cell] },
        { type: "tableRow", content: [cell] },
      ],
    };
    const project = { ...newProject("Ragged"), revision: 3 };
    project.entries[0] = { ...entry("section", "One"), id: project.entries[0].id, content: { type: "doc", content: [table] } };
    keep(project);
    const adopt = vi.spyOn(previewHome, "adoptBase");

    expect((await storage.open(project.id)).refusal).toBeDefined();
    expect(adopt.mock.calls).toEqual([[project.id, 3]]);

    adopt.mockClear();
    await expect(storage.open("missing")).rejects.toThrow();
    expect(adopt).not.toHaveBeenCalled();
  });
});

describe("the one read of a stored file", () => {
  it("answers any kind in the preview, and null when there is none", async () => {
    const pdf = await createPendingPdf(new TextEncoder().encode("%PDF-1.4 hello"));
    vi.spyOn(browserAssetStore, "get").mockRejectedValue(new Error("Only PNG and JPEG images are supported"));
    vi.spyOn(browserAssetStore, "getPdf").mockResolvedValue(pdf);
    expect(await previewHome.readAsset("p", pdf.id)).toEqual({ bytes: pdf.bytes, meta: pdf.meta, recorded: true });
    expect(await previewHome.assetMeta("p", pdf.id)).toEqual(pdf.meta);

    vi.spyOn(browserAssetStore, "get").mockResolvedValue(null);
    expect(await previewHome.readAsset("p", pdf.id)).toBeNull();
    expect(await previewHome.assetMeta("p", "not-an-id")).toBeNull();
  });

  it("reads the kind off the bytes on the Mac, and lets the store's refusal through", async () => {
    setDesktopForTesting(true);
    const copy = await createPendingPageCopy("<main>Saved page</main>");
    vi.mocked(invoke).mockResolvedValueOnce(copy.bytes.buffer as never);
    expect((await macHome.readAsset("p", copy.id))?.meta).toEqual(copy.meta);

    vi.mocked(invoke).mockRejectedValueOnce("This image is not stored in the project.");
    await expect(macHome.assetMeta("p", copy.id)).rejects.toBe("This image is not stored in the project.");
  });

  it("still refuses a PDF where the writing names a picture", async () => {
    const id = "a".repeat(64);
    const project = newProject("Picture");
    project.entries[0].content = { type: "doc", content: [{ type: "image", attrs: { assetId: id } }] };
    vi.spyOn(previewHome, "assetMeta").mockResolvedValue({ mime: "application/pdf", byteLength: 1, width: 0, height: 0 });
    await expect(requireBrowserAssets(project)).rejects.toThrow("Only PNG and JPEG images are supported");
  });
});
