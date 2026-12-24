import JSZip from "jszip";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createPendingAsset, sha256Hex } from "../assets/assets";
import { createProjectArchive, readProjectArchive } from "../projectArchive";
import { bundleFingerprint, type StoredBundle } from "./bundle";
import { png, sample } from "./fixtures";
import { LIMITS, type Manifest, NEWER } from "./manifest";
import { packCarryFile } from "./pack";
import { unpackCarryFile } from "./unpack";

const MIB = 1024 * 1024;
let base: StoredBundle;
let packed: Uint8Array;
beforeAll(async () => {
  base = await sample();
  packed = await packCarryFile(base, {});
});
const limits = { ...LIMITS };
afterEach(() => {
  Object.assign(LIMITS, limits);
  vi.restoreAllMocks();
});

const add = (zip: JSZip, path: string, data: string | Uint8Array, compression: "STORE" | "DEFLATE" = "STORE") =>
  zip.file(path, data, { createFolders: false, compression });

/** The packed file after `change` to its entries and its list. */
async function edited(change: (zip: JSZip, manifest: Manifest) => unknown) {
  const zip = await JSZip.loadAsync(packed);
  const manifest = JSON.parse(await zip.file("manifest.json")!.async("string")) as Manifest;
  await change(zip, manifest);
  add(zip, "manifest.json", JSON.stringify(manifest));
  return zip.generateAsync({ type: "uint8array" });
}

/** One name rewritten in the zip's own bytes, beside the file and in the central list: the zip library will not. */
function renamed(bytes: Uint8Array, from: string, to: string) {
  const out = bytes.slice();
  const [a, b] = [from, to].map((name) => new TextEncoder().encode(name));
  expect(a.length).toBe(b.length);
  let count = 0;
  for (let i = 0; i + a.length <= out.length; i++)
    if (a.every((v, j) => out[i + j] === v)) {
      out.set(b, i);
      count++;
    }
  expect(count).toBe(2);
  return out;
}

const drop = (zip: JSZip, manifest: Manifest, at: number) => {
  const [gone] = manifest.files.splice(at, 1);
  zip.remove(gone.path);
  return gone;
};

describe("a whole file", () => {
  it("gives back the pictures, saved pages and PDFs byte for byte, the version's own PDF among them", async () => {
    const found = await unpackCarryFile(packed);
    for (const file of base.files) {
      const back = found.files.find((f) => f.id === file.id)!;
      expect(back.bytes).toEqual(file.bytes);
      expect(back.meta).toEqual(file.meta);
    }
    expect(found.files).toHaveLength(4);
    expect(found.project).toEqual({ ...base.project, originId: base.project.id });
    expect(found.versions[0]).toMatchObject({ name: "First draft", createdAt: base.versions[0].createdAt });
    expect(found.versions[0].project).toEqual(base.versions[0].project);
    expect(found.fingerprint).toBe(await bundleFingerprint(base));
  });

  it("opens from a File", async () => {
    expect((await unpackCarryFile(new File([packed as BlobPart], "Book.pwproject"))).files).toHaveLength(4);
  });

  it("opens with a PDF listed as missing, and says which", async () => {
    const paper = base.files[2];
    const lacking = {
      ...base,
      files: base.files.filter((f) => f !== paper),
      missing: [{ assetId: paper.id, kind: "pdf" as const, name: "paper.pdf" }],
    };
    const found = await unpackCarryFile(await packCarryFile(lacking, {}));
    expect(found.missing).toEqual(lacking.missing);
    expect(found.files).toHaveLength(3);
  });

  it("opens with a saved version whose table does not fit", async () => {
    const bundle = structuredClone(base);
    const cell = { type: "tableCell", content: [{ type: "paragraph" }] };
    bundle.versions[0].project.entries[2].content = {
      type: "doc",
      content: [{ type: "table", content: [
        { type: "tableRow", content: [cell, cell] },
        { type: "tableRow", content: [cell] },
      ] }],
    };
    expect((await unpackCarryFile(await packCarryFile(bundle, {}))).versions).toHaveLength(1);
  });
});

describe("a file that is refused", () => {
  it("has a byte changed", async () => {
    const written = vi.fn();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: written, removeItem: written });
    const flipped = await edited(async (zip) => {
      const bytes = await zip.file("manuscript.txt")!.async("uint8array");
      bytes[0] ^= 1;
      add(zip, "manuscript.txt", bytes);
    });
    await expect(unpackCarryFile(flipped)).rejects.toThrow("manuscript.txt is not what its list says");
    expect(written).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("has a picture with a byte changed", async () => {
    const changed = await edited(async (zip, manifest) => {
      const path = manifest.files.find((f) => f.kind === "image")!.path;
      const bytes = await zip.file(path)!.async("uint8array");
      bytes[bytes.length - 1] ^= 1;
      add(zip, path, bytes);
    });
    await expect(unpackCarryFile(changed)).rejects.toThrow(".png is not what its list says");
  });

  it("has two files with one name", async () => {
    const twice = await edited(async (zip) => add(zip, "manuscript.tx_", await zip.file("manuscript.txt")!.async("uint8array")));
    await expect(unpackCarryFile(renamed(twice, "manuscript.tx_", "manuscript.txt")))
      .rejects.toThrow("two files in it have one name");
  });

  it("has two names that differ only in capitals", async () => {
    const twice = await edited(async (zip) => add(zip, "Manuscript.txt", "x"));
    await expect(unpackCarryFile(twice)).rejects.toThrow("two files in it have one name");
  });

  it.each([["xx/evil.txt", "../evil.txt"], ["_evil.txt", "/evil.txt"], ["a_evil.txt", "a\\evil.txt"]])(
    "has a name that points elsewhere (%s written as %s)", async (from, to) => {
      const bytes = await edited((zip) => add(zip, from, "x"));
      await expect(unpackCarryFile(renamed(bytes, from, to))).rejects.toThrow("points elsewhere");
    });

  it("has a file that is not on its list", async () => {
    await expect(unpackCarryFile(await edited((zip) => add(zip, "extra.txt", "x"))))
      .rejects.toThrow("not on its list: extra.txt");
  });

  it("lacks a file that is on its list", async () => {
    await expect(unpackCarryFile(await edited((zip) => zip.remove("manuscript.txt"))))
      .rejects.toThrow("on its list are not in it: manuscript.txt");
  });

  it("lists a file that nothing in the project uses", async () => {
    const spare = await createPendingAsset(png(9));
    const bytes = await edited((zip, manifest) => {
      const path = `attachments/${spare.id}.png`;
      add(zip, path, spare.bytes);
      manifest.files.push({ path, bytes: spare.bytes.length, sha256: spare.id, kind: "image", assetId: spare.id });
    });
    await expect(unpackCarryFile(bytes)).rejects.toThrow(`a file its project does not use: attachments/${spare.id}.png`);
  });

  it("lacks a picture", async () => {
    const bytes = await edited((zip, manifest) => drop(zip, manifest, 0));
    await expect(unpackCarryFile(bytes)).rejects.toThrow(`it lacks picture ${base.files[0].id.slice(0, 8)}`);
  });

  it("lacks a PDF and does not list it as missing", async () => {
    const bytes = await edited((zip, manifest) => drop(zip, manifest, 2));
    await expect(unpackCarryFile(bytes)).rejects.toThrow("it lacks paper.pdf");
  });

  it("lists as missing a file it holds", async () => {
    const bytes = await edited((_zip, manifest) =>
      manifest.missing.push({ assetId: base.files[2].id, kind: "pdf", name: "paper.pdf" }));
    await expect(unpackCarryFile(bytes)).rejects.toThrow("its list of missing files is wrong");
  });

  it("says a file is small that unpacks large, and stops at the limit", async () => {
    const lying = await edited((zip) => add(zip, "manuscript.txt", new Uint8Array(64 * MIB), "DEFLATE"));
    const prototype = Object.getPrototypeOf((await JSZip.loadAsync(lying)).file("manifest.json"));
    const original = prototype.internalStream;
    let delivered = 0;
    vi.spyOn(prototype, "internalStream" as never).mockImplementation(function (this: unknown, ...args: unknown[]) {
      return original.apply(this, args).on("data", (chunk: Uint8Array) => void (delivered += chunk.length));
    } as never);
    await expect(unpackCarryFile(lying)).rejects.toThrow("manuscript.txt is larger than it says");
    // The unpacker hands over what it has in hand before it halts: about 16 MB, and none of the rest.
    expect(delivered).toBeGreaterThan(0);
    expect(delivered).toBeLessThan(32 * MIB);
  });

  it("is over the size limit, and is not read", async () => {
    const arrayBuffer = vi.fn();
    await expect(unpackCarryFile({ size: LIMITS.zip + 1, arrayBuffer } as unknown as File))
      .rejects.toThrow("larger than this app can open");
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it("has a saved version of another project", async () => {
    const mixed = await edited(async (zip, manifest) => {
      const version = manifest.versions[0];
      const project = JSON.parse(await zip.file(version.path)!.async("string"));
      project.id = "99999999-9999-4999-8999-999999999999";
      const bytes = new TextEncoder().encode(JSON.stringify(project));
      add(zip, version.path, bytes);
      Object.assign(version, { bytes: bytes.length, sha256: await sha256Hex(bytes) });
    });
    await expect(unpackCarryFile(mixed)).rejects.toThrow(
      "This file is damaged (the saved version “First draft” belongs to another project), so nothing was opened.");
  });

  it.each(["wrong.pdf", ""])("names a missing file from the writing, not from what its list says (“%s”)", async (name) => {
    const paper = base.files[2];
    const file = await unpackCarryFile(await packCarryFile({
      ...base, files: base.files.filter((f) => f !== paper), missing: [{ assetId: paper.id, kind: "pdf", name }],
    }, {}));
    expect(file.missing).toEqual([{ assetId: paper.id, kind: "pdf", name: "paper.pdf" }]);
  });

  /** A zip of four empty entries; `count`, when given, is what its end record claims to hold. */
  const four = async (count?: number) => {
    const zip = new JSZip();
    for (const name of ["a", "b", "c", "d"]) add(zip, name, "");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    if (count !== undefined)
      for (const at of [8, 10]) new DataView(bytes.buffer).setUint16(bytes.length - 22 + at, count, true);
    return bytes;
  };

  it("says it holds more files than the limit without reading any name", async () => {
    const bytes = await four();
    LIMITS.entries = 3;
    const decode = vi.spyOn(TextDecoder.prototype, "decode");
    await expect(unpackCarryFile(bytes)).rejects.toThrow("too many files");
    expect(decode).not.toHaveBeenCalled();
  });

  it("claims fewer files than it holds, and no name past that number is read", async () => {
    const bytes = await four(1);
    const decode = vi.spyOn(TextDecoder.prototype, "decode");
    await expect(unpackCarryFile(bytes)).rejects.toThrow("This is not a Writing Software project file.");
    expect(decode.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it("holds too many files", async () => {
    const many = await edited((zip) => {
      for (let i = 0; i <= LIMITS.entries; i++) add(zip, `n${i}`, "");
    });
    await expect(unpackCarryFile(many)).rejects.toThrow("too many files");
  });

  it("was made by a newer app", async () => {
    const bytes = await edited((_zip, manifest) => void (manifest.formatLevel = 2));
    await expect(unpackCarryFile(bytes)).rejects.toThrow(NEWER);
  });

  it("does not match the fingerprint on its list", async () => {
    const bytes = await edited((_zip, manifest) => void (manifest.fingerprint = "fp1:" + "0".repeat(64)));
    await expect(unpackCarryFile(bytes)).rejects.toThrow("does not match its own record");
  });

  it("is not a zip", async () => {
    await expect(unpackCarryFile(new TextEncoder().encode('{"format":"personal-word"}')))
      .rejects.toThrow("This is not a Writing Software project file.");
  });

  it("is a zip of something else", async () => {
    const zip = new JSZip();
    add(zip, "a.txt", "x");
    await expect(unpackCarryFile(await zip.generateAsync({ type: "uint8array" })))
      .rejects.toThrow("This is not a Writing Software project file.");
  });

  it("is cut short", async () => {
    await expect(unpackCarryFile(packed.slice(0, packed.length - 30)))
      .rejects.toThrow("This is not a Writing Software project file.");
  });
});

describe("the older formats", () => {
  it("still open: the version 2 archive and a plain project", async () => {
    const picture = base.files[0] as Awaited<ReturnType<typeof createPendingAsset>>;
    const project = structuredClone(base.project);
    delete project.research;
    const archive = await readProjectArchive(await createProjectArchive(project, async () => picture));
    expect(archive.project).toEqual(project);
    expect(archive.assets).toEqual([picture]);
    expect((await readProjectArchive(JSON.stringify(project))).project).toEqual(project);
  });
});
