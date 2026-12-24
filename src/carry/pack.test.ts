import JSZip from "jszip";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setDesktopForTesting } from "../storage";
import { macHome } from "../storeHomes/macHome";
import { previewHome } from "../storeHomes/previewHome";
import { webHome } from "../storeHomes/web/webHome";
import { readStoredBundle, type StoredBundle } from "./bundle";
import { AT, hold, P, pdfBytes, sample } from "./fixtures";
import { LIMITS } from "./manifest";
import { packCarryFile } from "./pack";
import { unpackCarryFile } from "./unpack";
import { zipNames } from "./zipNames";

let base: StoredBundle;
beforeAll(async () => {
  base = await sample();
});
const limits = { ...LIMITS };
afterEach(() => {
  Object.assign(LIMITS, limits);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setDesktopForTesting(false);
});

const ids = (bundle: StoredBundle) => bundle.files.map((f) => f.id).sort();
/** The sample with one file taken out of the store: 0 picture, 1 saved page, 2 PDF, 3 the version's PDF. */
const without = (at: number) => ({ ...base, files: base.files.filter((_, i) => i !== at) });

describe("reading a stored project", () => {
  it("reads the versions and every file they use, a PDF used only by a version among them", async () => {
    hold(base);
    const found = await readStoredBundle(P);
    expect(ids(found)).toEqual(ids(base));
    expect(found.files.find((f) => f.id === base.files[3].id)!.bytes).toEqual(base.files[3].bytes);
    expect(found.versions.map((v) => v.name)).toEqual(["First draft"]);
    expect(found.project).toEqual(base.project);
    expect(found.missing).toEqual([]);
  });

  it("takes the browser's one-moment read, and only the files that something names", async () => {
    vi.stubEnv("VITE_FOLIO_HOME", "web");
    const extra = { ...base.files[3], id: "0".repeat(64), bytes: pdfBytes("taken off the project") };
    const read = vi.spyOn(webHome, "readWhole").mockResolvedValue(
      { project: base.project, versions: base.versions, files: [...base.files, extra] });
    const loads = vi.spyOn(webHome, "loadRaw");
    const found = await readStoredBundle(P);
    expect(ids(found)).toEqual(ids(base));
    expect(read).toHaveBeenCalledTimes(1);
    expect(loads).not.toHaveBeenCalled();
  });

  it.each([[2, "pdf", "paper.pdf"], [1, "pageCopy", "A page"], [3, "pdf", "old.pdf"]])(
    "lists a file the store lacks (%i, a %s) by name", async (at, kind, name) => {
      hold(without(at));
      const found = await readStoredBundle(P);
      expect(found.missing).toEqual([{ assetId: base.files[at].id, kind, name }]);
      expect(ids(found)).toEqual(ids(without(at)));
    });

  it("lists a PDF the Mac says is not stored", async () => {
    setDesktopForTesting(true);
    hold(base, macHome);
    vi.mocked(macHome.readAsset).mockImplementation(async (_p, id) => {
      if (id === base.files[2].id) throw "This image is not stored in the project.";
      const file = base.files.find((f) => f.id === id)!;
      return { bytes: file.bytes, meta: file.meta };
    });
    expect((await readStoredBundle(P)).missing.map((m) => m.name)).toEqual(["paper.pdf"]);
  });

  it("stops when a read fails for any other reason", async () => {
    setDesktopForTesting(true);
    hold(base, macHome);
    vi.mocked(macHome.readAsset).mockRejectedValue("database is locked");
    await expect(readStoredBundle(P)).rejects.toBe("database is locked");
  });

  it("stops for a picture the store lacks", async () => {
    hold(without(0));
    await expect(readStoredBundle(P)).rejects.toThrow("A picture of this project is not in its storage");
  });

  it("stops when a stored file is not what its id says", async () => {
    const files = [...base.files];
    files[2] = { ...base.files[2], bytes: pdfBytes("changed on the disk") };
    hold({ ...base, files });
    await expect(readStoredBundle(P)).rejects.toThrow("The stored copy of paper.pdf is damaged");
  });

  it("stops when there is no such project", async () => {
    hold(base);
    vi.mocked(previewHome.loadRaw).mockResolvedValue(null);
    await expect(readStoredBundle(P)).rejects.toThrow("This project is not in storage");
  });

  it("names a saved version that cannot be read", async () => {
    const bundle = structuredClone(base);
    bundle.versions[0].project.order = [];
    hold(bundle);
    await expect(readStoredBundle(P)).rejects.toThrow("The saved version “First draft” cannot be read");
  });

  const OTHER = "99999999-9999-4999-8999-999999999999";
  it("stops when what is stored under this project is another project's writing", async () => {
    const bundle = structuredClone(base);
    bundle.project.id = OTHER;
    hold(bundle);
    await expect(readStoredBundle(P)).rejects.toThrow(
      "What is stored for this project belongs to another project, so a complete file cannot be made.");
  });

  it("stops when a saved version belongs to another project", async () => {
    const bundle = structuredClone(base);
    bundle.versions[0].project.id = OTHER;
    hold(bundle);
    await expect(readStoredBundle(P)).rejects.toThrow(
      "The saved version “First draft” belongs to another project, so a complete file cannot be made.");
  });

  /** A save that lands, with a version of it, between reading the project and listing its versions. */
  const savedMeanwhile = (now: StoredBundle, times: number) => {
    hold(now);
    const listed = vi.mocked(previewHome.versions);
    const list = listed.getMockImplementation()!;
    for (let i = 0; i < times; i++)
      listed.mockImplementationOnce(async (id, history) => {
        now.project = { ...now.project, revision: now.project.revision + 1 };
        now.versions = [...now.versions, { key: `after${i}`, name: `After ${i}`, createdAt: AT, project: now.project }];
        return list(id, history);
      });
  };

  it("reads the project again when it was saved while being read, so the copy is of one moment", async () => {
    savedMeanwhile(structuredClone(base), 1);
    const found = await readStoredBundle(P);
    expect(found.versions.map((v) => v.name)).toEqual(["First draft", "After 0"]);
    expect(found.project.revision).toBe(base.project.revision + 1);
  });

  it("stops when the project changes again during the second read", async () => {
    savedMeanwhile(structuredClone(base), 2);
    await expect(readStoredBundle(P)).rejects.toThrow(
      "This project changed while it was being read, so a complete file cannot be made.");
  });

  const tooLarge = "This project is too large for one file.";
  it("refuses too many saved versions before reading any of them", async () => {
    const bundle = structuredClone(base);
    bundle.versions = Array.from({ length: 5 }, (_, i) => ({ ...base.versions[0], key: "k" + i }));
    hold(bundle);
    LIMITS.entries = 8;
    await expect(readStoredBundle(P)).rejects.toThrow(tooLarge);
    expect(previewHome.version).not.toHaveBeenCalled();
  });

  it("refuses too many files and versions together before reading any file", async () => {
    hold(base);
    LIMITS.entries = 8;
    await expect(readStoredBundle(P)).rejects.toThrow(tooLarge);
    expect(previewHome.readAsset).not.toHaveBeenCalled();
  });

  it("gives a file with a blank name a short id, and keeps it when the copy is opened", async () => {
    const bundle = structuredClone(without(2));
    for (const project of [bundle.project, bundle.versions[0].project]) project.research!.sources[0].pdf!.name = " ";
    hold(bundle);
    const found = await readStoredBundle(P);
    const name = "file " + base.files[2].id.slice(0, 8);
    expect(found.missing.map((m) => m.name)).toEqual([name]);
    expect((await unpackCarryFile(await packCarryFile(found, {}))).missing.map((m) => m.name)).toEqual([name]);
  });
});

describe("the packed file", () => {
  const open = async (bytes: Uint8Array) => {
    const zip = await JSZip.loadAsync(bytes);
    const text = (name: string) => zip.file(name)!.async("string");
    return { zip, text, manifest: JSON.parse(await text("manifest.json")) };
  };

  it("holds the project, each version, each file and two readable texts, all on its list", async () => {
    const bytes = await packCarryFile(base, {});
    const { zip, text, manifest } = await open(bytes);
    const [picture, page, paper, old] = base.files.map((f) => f.id);
    expect(zipNames(bytes).sort()).toEqual([
      "manifest.json", "project.json", "versions/0.json", "manuscript.txt", "fragments.txt",
      `attachments/${picture}.png`, `attachments/${page}.html`, `attachments/${paper}.pdf`, `attachments/${old}.pdf`,
    ].sort());
    expect(await zip.file(`attachments/${paper}.pdf`)!.async("uint8array")).toEqual(base.files[2].bytes);
    // Stored as they are: the bytes can be found whole in the zip.
    expect(Buffer.from(bytes).includes(Buffer.from(base.files[0].bytes))).toBe(true);
    expect(await text("manuscript.txt")).toBe("One\n\nFirst words\n\n\nTwo\n\nMore words\n");
    expect(await text("fragments.txt")).toBe("Cut\n\nCut words\n");
    expect(manifest).toMatchObject({
      format: "personal-word", version: 3, formatLevel: 1, originId: P, missing: [],
      versions: [{ path: "versions/0.json", name: "First draft" }],
    });
    expect(manifest.basedOn).toBeUndefined();
    expect(JSON.parse(await text("project.json"))).toEqual({ ...base.project, originId: P });
  });

  it("keeps a copy's origin, and says which file it was based on", async () => {
    const bundle = structuredClone(base);
    bundle.project.originId = "the-first-one";
    const basedOn = "fp1:" + "a".repeat(64);
    const { manifest, text } = await open(await packCarryFile(bundle, { basedOn }));
    expect(manifest).toMatchObject({ originId: "the-first-one", basedOn });
    expect(JSON.parse(await text("project.json")).originId).toBe("the-first-one");
  });

  it("is not handed over when this app could not open it", async () => {
    await expect(packCarryFile(without(0), {})).rejects.toThrow("did not pass its own check");
  });
});
