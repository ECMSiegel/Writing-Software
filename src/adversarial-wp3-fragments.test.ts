import { describe, it, expect, vi } from "vitest";
import { entry, newProject } from "./model";
import {
  createPendingAsset,
  collectAssetIds,
  toBase64,
  sha256Hex,
} from "./assets/assets";
import {
  createProjectArchive,
  readProjectArchive,
} from "./projectArchive";

// Fixture helpers
const pngBytes = (w: number, h: number, tail = 0): Uint8Array => {
  const b = [
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
    0, 0, w >> 8, w & 255, 0, 0, h >> 8, h & 255,
    8, 2, 0, 0, 0, 0, 0, 0, 0,
  ];
  const out = new Uint8Array(b.length + tail);
  out.set(b);
  return out;
};

const jpegBytes = (w: number, h: number): Uint8Array => {
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
    0xff, 0xd9,
  ]);
};

describe("Adversarial WP3 Test Suite — Fragments & Archive Durability", () => {
  // =========================================================================
  // CATEGORY 3: Deep Nested Nodes Containing Multiple Images
  // =========================================================================
  describe("Category 3: Deep Nested Nodes Containing Multiple Images", () => {
    it("finds all assets in complex, highly-nested structures (tables, lists, blockquotes)", async () => {
      const imgA = await createPendingAsset(pngBytes(8, 8));
      const imgB = await createPendingAsset(jpegBytes(12, 12));
      const imgC = await createPendingAsset(pngBytes(16, 16));
      const imgD = await createPendingAsset(jpegBytes(24, 24));

      // Construct deeply nested AST:
      // doc -> blockquote -> bulletList -> listItem -> table -> tableRow -> tableCell -> paragraph -> image
      const frag = entry("fragment", "Deep Tree");
      frag.content = {
        type: "doc",
        content: [
          {
            type: "blockquote",
            content: [
              {
                type: "bulletList",
                content: [
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "table",
                        content: [
                          {
                            type: "tableRow",
                            content: [
                              {
                                type: "tableCell",
                                content: [
                                  {
                                    type: "paragraph",
                                    content: [
                                      { type: "text", text: "Nested Cell" },
                                      { type: "image", attrs: { assetId: imgA.id, alt: "Deep A" } },
                                    ],
                                  },
                                ],
                              },
                              {
                                type: "tableCell",
                                content: [
                                  {
                                    type: "blockquote",
                                    content: [
                                      {
                                        type: "paragraph",
                                        content: [
                                          { type: "image", attrs: { assetId: imgB.id, alt: "Deep B" } },
                                        ],
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          // Empty nodes and malformed content mixed in
          { type: "paragraph", content: [] },
          { type: "customBlock", content: null as any },
          {
            type: "orderedList",
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [
                      { type: "image", attrs: { assetId: imgC.id, alt: "Deep C" } },
                      { type: "image", attrs: { assetId: imgD.id, alt: "Deep D" } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };

      expect(collectAssetIds(frag.content)).toEqual(new Set([imgA.id, imgB.id, imgC.id, imgD.id]));
    });

    it("handles extreme recursion depth (75 levels deep) without call-stack overflow", async () => {
      const deepAsset = await createPendingAsset(pngBytes(20, 20));

      // Wrap an image node inside 75 levels of wrapper objects
      let currentInner: any = {
        type: "image",
        attrs: { assetId: deepAsset.id, alt: "Abyssal Image" },
      };

      for (let depth = 0; depth < 75; depth++) {
        currentInner = {
          type: depth % 2 === 0 ? "blockquote" : "customWrapper",
          content: [currentInner],
        };
      }

      const frag = entry("fragment", "Extreme Depth");
      frag.content = {
        type: "doc",
        content: [currentInner],
      };

      expect(collectAssetIds(frag.content)).toEqual(new Set([deepAsset.id]));
    });

    it("safely ignores non-image nodes, empty nodes, null content, and corrupted AST entries", () => {
      const noisyContent = {
        type: "doc",
        content: [
          null,
          undefined,
          123,
          "just a string",
          { notType: "something" },
          { type: "image", attrs: null },
          { type: "image", attrs: { assetId: 999 } }, // non-string assetId
          { type: "paragraph", content: "not-an-array" },
          { type: "paragraph", content: [{ type: "image", attrs: {} }] },
        ],
      };

      const ids = collectAssetIds(noisyContent as any);
      expect(ids.size).toBe(0);
    });
  });

  // =========================================================================
  // CATEGORY 4: Archive Import with Corrupted Asset Payload or Mismatching SHA-256
  // =========================================================================
  describe("Category 4: Archive Import with Corrupted Asset Payload or Mismatching SHA-256", () => {
    it("rejects archive when asset data is corrupted non-base64", async () => {
      const asset = await createPendingAsset(pngBytes(10, 10));
      const p = newProject("Corrupted Archive");
      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: asset.id } }],
      };

      const corruptedArchive = JSON.stringify({
        format: "personal-word",
        version: 2,
        project: p,
        assets: [
          {
            id: asset.id,
            meta: asset.meta,
            data: "ThisIsNotValidBase64!!@@##$$",
          },
        ],
      });

      await expect(readProjectArchive(corruptedArchive)).rejects.toThrow(
        /Image data is not valid base64/,
      );
    });

    it("rejects archive when payload bytes do not match declared SHA-256 asset ID (tampering)", async () => {
      const asset = await createPendingAsset(pngBytes(12, 12));
      const p = newProject("Tampered Archive");
      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: asset.id } }],
      };

      // Corrupt 1 byte in the PNG body
      const tamperedBytes = asset.bytes.slice();
      tamperedBytes[20] ^= 0xff;

      const tamperedArchive = JSON.stringify({
        format: "personal-word",
        version: 2,
        project: p,
        assets: [
          {
            id: asset.id, // original hash
            meta: asset.meta,
            data: toBase64(tamperedBytes), // altered bytes
          },
        ],
      });

      await expect(readProjectArchive(tamperedArchive)).rejects.toThrow(
        /Image bytes do not match their identifier/,
      );
    });

    it("rejects archive when metadata dimensions or mime type are forged", async () => {
      const asset = await createPendingAsset(pngBytes(16, 16));
      const p = newProject("Forged Meta Archive");
      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: asset.id } }],
      };

      // Lie about width in metadata
      const forgedWidthArchive = JSON.stringify({
        format: "personal-word",
        version: 2,
        project: p,
        assets: [
          {
            id: asset.id,
            meta: { ...asset.meta, width: 9999 },
            data: toBase64(asset.bytes),
          },
        ],
      });

      await expect(readProjectArchive(forgedWidthArchive)).rejects.toThrow(
        /Image type or size does not match its contents/,
      );

      // Lie about MIME type in metadata
      const forgedMimeArchive = JSON.stringify({
        format: "personal-word",
        version: 2,
        project: p,
        assets: [
          {
            id: asset.id,
            meta: { ...asset.meta, mime: "image/jpeg" },
            data: toBase64(asset.bytes),
          },
        ],
      });

      await expect(readProjectArchive(forgedMimeArchive)).rejects.toThrow(
        /Image type or size does not match its contents/,
      );
    });

    it("rejects archive when referenced image is completely missing from assets array", async () => {
      const asset = await createPendingAsset(pngBytes(10, 10));
      const p = newProject("Missing Image Archive");
      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: asset.id } }],
      };

      const missingAssetArchive = JSON.stringify({
        format: "personal-word",
        version: 2,
        project: p,
        assets: [], // empty assets list
      });

      await expect(readProjectArchive(missingAssetArchive)).rejects.toThrow(
        new RegExp(`Project archive is missing image ${asset.id.slice(0, 8)}`),
      );
    });

    it("rejects archive containing duplicate asset records in the assets list", async () => {
      const asset = await createPendingAsset(pngBytes(10, 10));
      const p = newProject("Duplicate Assets Archive");
      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: asset.id } }],
      };

      const record = {
        id: asset.id,
        meta: asset.meta,
        data: toBase64(asset.bytes),
      };

      const dupArchive = JSON.stringify({
        format: "personal-word",
        version: 2,
        project: p,
        assets: [record, record],
      });

      await expect(readProjectArchive(dupArchive)).rejects.toThrow(
        /Project archive lists the same asset twice/,
      );
    });

    it("simulates atomic import failure in App.tsx (storage.createProjectWithAssets never called on corrupt archive)", async () => {
      const asset = await createPendingAsset(pngBytes(10, 10));
      const p = newProject("Project");
      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: asset.id } }],
      };

      const corruptedArchive = JSON.stringify({
        format: "personal-word",
        version: 2,
        project: p,
        assets: [{ id: asset.id, meta: asset.meta, data: "corrupted!!!" }],
      });

      const createProjectWithAssetsMock = vi.fn(
        async (_imported: unknown, _assets: unknown) => {},
      );

      // Simulate App.tsx importProject flow:
      const simulateImport = async (text: string) => {
        const { project: imported, assets } = await readProjectArchive(text);
        await createProjectWithAssetsMock(imported, assets);
      };

      await expect(simulateImport(corruptedArchive)).rejects.toThrow();
      expect(createProjectWithAssetsMock).not.toHaveBeenCalled();
    });

    it("round-trips archive cleanly with both PNG and JPEG images", async () => {
      const pngAsset = await createPendingAsset(pngBytes(32, 24, 200));
      const jpegAsset = await createPendingAsset(jpegBytes(48, 36));

      const p = newProject("Full Roundtrip");
      p.entries[0].content = {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Photo and Diagram" }] },
          { type: "image", attrs: { assetId: pngAsset.id, alt: "Diagram" } },
          { type: "image", attrs: { assetId: jpegAsset.id, alt: "Photo" } },
        ],
      };

      const assetMap = new Map([
        [pngAsset.id, pngAsset],
        [jpegAsset.id, jpegAsset],
      ]);

      const archiveText = await createProjectArchive(p, async (id) => {
        const a = assetMap.get(id);
        if (!a) throw new Error("Not found");
        return a;
      });

      const { project: restoredProject, assets: restoredAssets, ignoredAssetIds } =
        await readProjectArchive(archiveText);

      expect(restoredProject.id).toBe(p.id);
      expect(restoredAssets).toHaveLength(2);
      expect(ignoredAssetIds).toHaveLength(0);

      const restoredPng = restoredAssets.find((a) => a.id === pngAsset.id)!;
      const restoredJpeg = restoredAssets.find((a) => a.id === jpegAsset.id)!;

      expect(restoredPng.meta).toEqual(pngAsset.meta);
      expect(restoredPng.bytes).toEqual(pngAsset.bytes);

      expect(restoredJpeg.meta).toEqual(jpegAsset.meta);
      expect(restoredJpeg.bytes).toEqual(jpegAsset.bytes);
    });
  });

  // =========================================================================
  // CATEGORY 6: Archive Extra Edge Cases & Format Integrity
  // =========================================================================
  describe("Category 6: Archive Extra Edge Cases & Format Integrity", () => {
    it("rejects archive containing unsupported image format (e.g. GIF or arbitrary binary data disguised as asset)", async () => {
      // Create arbitrary bytes with matching SHA-256 (not PNG, not JPEG)
      const gifBytes = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x10, 0x00, 0x10, 0x00]);
      const gifHash = await sha256Hex(gifBytes);

      const p = newProject("GIF Archive");
      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: gifHash } }],
      };

      const gifArchive = JSON.stringify({
        format: "personal-word",
        version: 2,
        project: p,
        assets: [
          {
            id: gifHash,
            meta: { mime: "image/gif", byteLength: gifBytes.length, width: 16, height: 16 },
            data: toBase64(gifBytes),
          },
        ],
      });

      await expect(readProjectArchive(gifArchive)).rejects.toThrow(
        /Only PNG and JPEG images are supported/,
      );
    });

    it("correctly segregates unreferenced assets in archive into ignoredAssetIds", async () => {
      const referencedAsset = await createPendingAsset(pngBytes(10, 10));
      const unreferencedAsset1 = await createPendingAsset(pngBytes(20, 20));
      const unreferencedAsset2 = await createPendingAsset(jpegBytes(30, 30));

      const p = newProject("Unreferenced Test");
      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: referencedAsset.id } }],
      };

      const archive = JSON.stringify({
        format: "personal-word",
        version: 2,
        project: p,
        assets: [
          {
            id: referencedAsset.id,
            meta: referencedAsset.meta,
            data: toBase64(referencedAsset.bytes),
          },
          {
            id: unreferencedAsset1.id,
            meta: unreferencedAsset1.meta,
            data: toBase64(unreferencedAsset1.bytes),
          },
          {
            id: unreferencedAsset2.id,
            meta: unreferencedAsset2.meta,
            data: toBase64(unreferencedAsset2.bytes),
          },
        ],
      });

      const result = await readProjectArchive(archive);
      expect(result.assets).toHaveLength(1);
      expect(result.assets[0].id).toBe(referencedAsset.id);
      expect(new Set(result.ignoredAssetIds)).toEqual(
        new Set([unreferencedAsset1.id, unreferencedAsset2.id]),
      );
    });

    it("deduplicates asset entries in createProjectArchive when multiple entries share the same image", async () => {
      const sharedAsset = await createPendingAsset(pngBytes(25, 25));

      const p = newProject("Multi-Entry Shared");
      const frag1 = entry("fragment", "Frag 1");
      const frag2 = entry("fragment", "Frag 2");

      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: sharedAsset.id } }],
      };
      frag1.content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: sharedAsset.id } }],
      };
      frag2.content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: sharedAsset.id } }],
      };

      p.entries.push(frag1, frag2);

      const archiveText = await createProjectArchive(p, async () => sharedAsset);
      const parsedArchive = JSON.parse(archiveText);

      // Despite being in 3 entries, the archive assets list must only contain 1 entry
      expect(parsedArchive.assets).toHaveLength(1);
      expect(parsedArchive.assets[0].id).toBe(sharedAsset.id);

      // Verify round-trip read
      const restored = await readProjectArchive(archiveText);
      expect(restored.assets).toHaveLength(1);
      expect(restored.project.entries).toHaveLength(3);
    });
  });
});

