import { describe, expect, it } from "vitest";
import { createPendingAsset, createPendingPageCopy, toBase64 } from "./assets/assets";
import type { PendingAsset } from "./assets/types";
import { emptyDoc, type Project } from "./model";
import { createProjectArchive, readProjectArchive } from "./projectArchive";
import { png } from "./test/browserFakes";

function project(assetIds: string[] = [], extra: Record<string, unknown> = {}): Project {
  const now = "2026-01-01T00:00:00.000Z";
  return {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Book",
    createdAt: now,
    updatedAt: now,
    revision: 3,
    order: ["22222222-2222-4222-8222-222222222222"],
    entries: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        kind: "section",
        title: "One",
        content: {
          ...emptyDoc(),
          content: [...assetIds.map((assetId) => ({ type: "image", attrs: { assetId, alt: "", title: null, width: null, height: null } })), { type: "paragraph" }],
        },
        text: "",
        updatedAt: now,
        origin: null,
        futureEntryField: { keep: [1, 2] },
      },
    ],
    futureProjectField: "kept",
    ...extra,
  } as unknown as Project;
}

const resolverFor = (...assets: PendingAsset[]) => async (id: string) => {
  const a = assets.find((x) => x.id === id);
  if (!a) throw new Error("not stored");
  return a;
};

describe("readProjectArchive", () => {
  it("accepts a legacy plain project unchanged, extra fields included", async () => {
    const p = project();
    const r = await readProjectArchive(JSON.stringify(p));
    expect(r.project).toEqual(p);
    expect(r.assets).toEqual([]);
  });

  it("round trips a v2 archive with an image", async () => {
    const a = await createPendingAsset(png(8, 6, 1000));
    const p = project([a.id]);
    const text = await createProjectArchive(p, resolverFor(a));
    expect(JSON.parse(text)).toMatchObject({ format: "personal-word", version: 2 });
    const r = await readProjectArchive(text);
    expect(r.project).toEqual(p);
    expect(r.assets).toEqual([a]);
  });

  it("round trips HTML only when a source snapshot references it", async () => {
    const asset = await createPendingPageCopy("<!doctype html><main>Saved page</main>");
    const p = project([], {
      research: {
        sources: [{
          id: "source-1",
          kind: "website",
          title: "Saved page",
          authors: [],
          url: "https://example.org/page",
          snapshot: { assetId: asset.id, fetchedAt: "2026-01-02T03:04:05.000Z" },
        }],
        notes: [],
        footnotes: [],
      },
    });
    const text = await createProjectArchive(p, resolverFor(asset));
    const restored = await readProjectArchive(text);
    expect(restored.project).toEqual(p);
    expect(restored.assets).toEqual([asset]);
  });

  it("rejects HTML archive assets not referenced as a source snapshot", async () => {
    const asset = await createPendingPageCopy("<main>Not attached</main>");
    const text = JSON.stringify({
      format: "personal-word",
      version: 2,
      project: project(),
      assets: [{ id: asset.id, meta: asset.meta, data: toBase64(asset.bytes) }],
    });
    await expect(readProjectArchive(text)).rejects.toThrow(/source snapshot/);
  });

  it("rejects a missing referenced asset", async () => {
    const a = await createPendingAsset(png(8, 6));
    const text = JSON.stringify({ format: "personal-word", version: 2, project: project([a.id]), assets: [] });
    await expect(readProjectArchive(text)).rejects.toThrow(/missing image/);
  });

  it("rejects tampered bytes, wrong meta, and duplicates", async () => {
    const a = await createPendingAsset(png(8, 6, 40));
    const bad = a.bytes.slice();
    bad[40] ^= 1;
    const mk = (row: object, rows: object[] = [row]) =>
      JSON.stringify({ format: "personal-word", version: 2, project: project([a.id]), assets: rows });
    const good = { id: a.id, meta: a.meta, data: toBase64(a.bytes) };
    await expect(readProjectArchive(mk({ ...good, data: toBase64(bad) }))).rejects.toThrow(/identifier/);
    await expect(readProjectArchive(mk({ ...good, meta: { ...a.meta, height: 9 } }))).rejects.toThrow(/does not match/);
    await expect(readProjectArchive(mk(good, [good, good]))).rejects.toThrow(/twice/);
    await expect(readProjectArchive(mk({ ...good, data: "!!!!" }))).rejects.toThrow(/base64/);
  });

  it("ignores unreferenced extras", async () => {
    const a = await createPendingAsset(png(8, 6));
    const extra = await createPendingAsset(png(9, 9));
    const text = JSON.stringify({
      format: "personal-word",
      version: 2,
      project: project([a.id]),
      assets: [extra, a].map((x) => ({ id: x.id, meta: x.meta, data: toBase64(x.bytes) })),
    });
    const r = await readProjectArchive(text);
    expect(r.assets.map((x) => x.id)).toEqual([a.id]);
  });

  it("rejects unknown versions and invalid projects", async () => {
    await expect(readProjectArchive(JSON.stringify({ format: "personal-word", version: 3, project: project(), assets: [] }))).rejects.toThrow(/version/);
    await expect(readProjectArchive(JSON.stringify({ format: "personal-word", version: 2, project: { id: "x" }, assets: [] }))).rejects.toThrow(/valid Writing Software/);
  });

  it("is safe with __proto__ ids and fields", async () => {
    const text = JSON.stringify({ format: "personal-word", version: 2, project: project(["__proto__"]), assets: [] });
    await expect(readProjectArchive(text)).rejects.toThrow(/Invalid image assetId/);
    const row = { id: "__proto__", meta: {}, data: "" };
    await expect(
      readProjectArchive(JSON.stringify({ format: "personal-word", version: 2, project: project(), assets: [row] })),
    ).rejects.toThrow(/invalid image entry/);
    const withProto = '{"format":"personal-word","version":2,"assets":[],"__proto__":{"polluted":1},"project":' + JSON.stringify(project()) + "}";
    await readProjectArchive(withProto);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
