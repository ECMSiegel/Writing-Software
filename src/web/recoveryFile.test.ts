import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPendingAsset } from "../assets/assets";
import { png } from "../carry/fixtures";
import type { RecoveryCopy, StoredFile } from "../storeHomes/types";
import { recoveryFile } from "./recoveryFile";

const stored = new Map<string, StoredFile>();
const readAsset = vi.fn(async (project: string, id: string) => stored.get(`${project} ${id}`) ?? null);
vi.mock("../storeHomes/home", () => ({ home: () => ({ readAsset }) }));

const copy = (projectId: string, header: string, entries: Record<string, string> = {}): RecoveryCopy => ({
  format: "personal-word-recovery-copy", version: 1, of: "journal", projectId, keptAt: "2026-12-24T00:00:00.000Z",
  key: "folio.recovery." + projectId, header, entries,
});
const picture = (assetId: string) => JSON.stringify({ content: { type: "doc", content: [{ type: "image", attrs: { assetId } }] } });
const GONE = "a".repeat(64);
const LOST = "b".repeat(64);

describe("the file of recovery copies", () => {
  afterEach(() => stored.clear());

  it("is the copies alone when they name no file", async () => {
    const copies = [copy("p", "kept words")];
    expect(await recoveryFile(copies)).toEqual({
      file: { name: "Writing Software recovery copies.json", data: JSON.stringify(copies), type: "application/json" },
      missing: [],
    });
  });

  it("carries a picture that only a copy names, also one named in text that is damaged", async () => {
    const [one, two] = [await createPendingAsset(png(8, 20)), await createPendingAsset(png(9, 20))];
    stored.set(`p ${one.id}`, one).set(`q ${two.id}`, two);
    const copies = [copy("p", "{}", { e: picture(one.id) }), copy("q", picture(two.id).slice(0, -5))];
    const { file, missing } = await recoveryFile(copies);
    expect(file.name).toBe("Writing Software recovery copies.zip");
    expect(missing).toEqual([]);
    const zip = await JSZip.loadAsync(file.data);
    expect(await zip.file("recovery copies.json")!.async("string")).toBe(JSON.stringify(copies));
    for (const { id, bytes } of [one, two]) expect(await zip.file(`files/${id}.png`)!.async("uint8array")).toEqual(bytes);
  });

  it("names what is gone, damaged or cannot be read: a PDF by its name", async () => {
    const real = await createPendingAsset(png(8, 20));
    stored.set(`p ${real.id}`, { ...real, bytes: new Uint8Array([1]) });
    const header = JSON.stringify({ research: { sources: [{ pdf: { assetId: GONE, name: "paper.pdf" } }] } });
    readAsset.mockImplementationOnce(async () => { throw new Error("The store refused."); });
    const { missing } = await recoveryFile([copy("p", picture(LOST)), copy("p", header, { e: picture(real.id) })]);
    expect(missing).toEqual(["file bbbbbbbb", "paper.pdf", `file ${real.id.slice(0, 8)}`]);
  });

  it("misses nothing that another copy's project still has", async () => {
    const one = await createPendingAsset(png(8, 20));
    stored.set(`q ${one.id}`, one);
    const { missing } = await recoveryFile([copy("p", picture(one.id)), copy("q", picture(one.id))]);
    expect(missing).toEqual([]);
  });
});
