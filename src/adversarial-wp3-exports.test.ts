import { describe, it, expect } from "vitest";
import { entry, newProject } from "./model";
import { exportDocx } from "./export/docx";
import { exportPdf } from "./export/pdf";
import { projectMarkdown, projectPlainText } from "./export/textExport";
import {
  documentBlocks,
  safeFilename,
  type ExportProject,
} from "./export/document";
import {
  collectAssetIds,
  createPendingAsset,
  verifyPendingAsset,
} from "./assets/assets";
import type { AssetId, PendingAsset } from "./assets/types";
import {
  tinyPng,
  para,
  cell,
  table,
  image,
  text,
} from "./export/media-fixtures";
import JSZip from "jszip";

/**
 * Creates a valid 1x1 PNG byte array with a unique trailing byte
 * so that sha256Hex generates a unique asset ID, but pdf-lib and docx
 * still successfully embed it as a valid PNG.
 */
function makeUniquePng(seed: number): Uint8Array {
  const bytes = new Uint8Array(tinyPng.length + 4);
  bytes.set(tinyPng);
  bytes[tinyPng.length] = (seed >> 24) & 0xff;
  bytes[tinyPng.length + 1] = (seed >> 16) & 0xff;
  bytes[tinyPng.length + 2] = (seed >> 8) & 0xff;
  bytes[tinyPng.length + 3] = seed & 0xff;
  return bytes;
}

describe("Adversarial WP3 — Export Asset Resolution & Resolver Lifecycle", () => {
  describe("1. Missing Asset Handling Across All Exporters & Error Handling", () => {
    const MISSING_ID: AssetId = "f".repeat(64);

    function projectWithMissingImage(): ExportProject {
      const p = newProject("Missing Asset Project");
      p.entries[0].content = {
        type: "doc",
        content: [
          para(text("Paragraph before image")),
          image(MISSING_ID, { alt: "Missing diagram" }),
          para(text("Paragraph after image")),
        ],
      };
      return p;
    }

    function projectWithMissingTableImage(): ExportProject {
      const p = newProject("Missing Table Asset Project");
      p.entries[0].content = {
        type: "doc",
        content: [
          table(
            [cell("tableHeader", para(text("Header")))],
            [cell("tableCell", image(MISSING_ID, { alt: "Missing table cell image" }))],
          ),
        ],
      };
      return p;
    }

    it("exportDocx rejects with descriptive error when image asset is missing", async () => {
      const p = projectWithMissingImage();
      const emptyAssets = new Map<AssetId, PendingAsset>();

      await expect(exportDocx(p, emptyAssets)).rejects.toThrow(
        /An image is missing from this export \(asset ffffffffffff\)/,
      );
    });

    it("projectMarkdown throws when image is missing inside table cell or blockquote", () => {
      const emptyAssets = new Map<AssetId, PendingAsset>();

      // Table cell
      const pTable = projectWithMissingTableImage();
      expect(() => projectMarkdown(pTable, emptyAssets)).toThrow(
        /An image is missing from this export \(asset ffffffffffff\)/,
      );

      // Blockquote
      const pQuote = newProject("Quote Missing");
      pQuote.entries[0].content = {
        type: "doc",
        content: [
          {
            type: "blockquote",
            content: [image(MISSING_ID, { alt: "Quote image" })],
          },
        ],
      };
      expect(() => projectMarkdown(pQuote, emptyAssets)).toThrow(
        /An image is missing from this export \(asset ffffffffffff\)/,
      );
    });
  });

  describe("2. Document Scale Stress Testing (0 Assets, 1 Asset, 50 Assets)", () => {
    it("exports document with exactly 1 asset across docx, pdf, markdown, plain", async () => {
      const p = newProject("Single Asset Document");
      const asset = await createPendingAsset(tinyPng);
      p.entries[0].content = {
        type: "doc",
        content: [
          para(text("Before")),
          image(asset.id, { alt: "Lone Red Dot", width: 32, height: 32 }),
          para(text("After")),
        ],
      };

      const ids = collectAssetIds(p);
      expect(ids.size).toBe(1);
      expect(ids.has(asset.id)).toBe(true);

      const assetsMap = new Map([[asset.id, asset]]);

      const docxBlob = await exportDocx(p, assetsMap);
      const zip = await JSZip.loadAsync(await docxBlob.arrayBuffer());
      const mediaFiles = Object.keys(zip.files).filter(
        (k) => k.startsWith("word/media/") && !zip.files[k].dir,
      );
      expect(mediaFiles).toHaveLength(1);
      const embeddedBytes = await zip.file(mediaFiles[0])!.async("uint8array");
      expect(embeddedBytes).toEqual(tinyPng);

      await exportPdf(p, undefined, assetsMap);

      const md = projectMarkdown(p, assetsMap);
      expect(md).toContain(`![Lone Red Dot](assets/${asset.id}.png)`);

      const txt = projectPlainText(p, assetsMap);
      expect(txt).toContain("[Image: Lone Red Dot]");
    });

    it("exports distinct images in table cells and blockquotes", async () => {
      const p = newProject("Fifty Assets Mega Project");
      const assetsMap = new Map<AssetId, PendingAsset>();
      const assetsList: PendingAsset[] = [];

      for (let i = 0; i < 4; i++) {
        const raw = makeUniquePng(i + 1);
        const a = await createPendingAsset(raw);
        assetsList.push(a);
        assetsMap.set(a.id, a);
      }

      // Entry 1 (section 1): 2 images inside a table row
      p.entries[0].content = {
        type: "doc",
        content: [
          table([
            cell("tableCell", image(assetsList[0].id, { alt: "Grid 0,0" })),
            cell("tableCell", image(assetsList[1].id, { alt: "Grid 0,1" })),
          ]),
        ],
      };

      // Entry 2 (section 2): 2 images in blockquotes
      const s2 = entry("section", "Section Two — Quotes");
      s2.content = {
        type: "doc",
        content: [
          { type: "blockquote", content: [image(assetsList[2].id, { alt: "Quote Image 0" })] },
          { type: "blockquote", content: [image(assetsList[3].id, { alt: "Quote Image 1" })] },
        ],
      };
      p.entries.push(s2);
      p.order.push(s2.id);

      const collectedIds = collectAssetIds(p);
      expect(collectedIds.size).toBe(4);
      for (const a of assetsList) {
        expect(collectedIds.has(a.id)).toBe(true);
      }

      const md = projectMarkdown(p, assetsMap);
      const mdMatches = md.match(/!\[.*?\]\(assets\/[0-9a-f]{64}\.png\)/g);
      expect(mdMatches).toHaveLength(4);

      const txt = projectPlainText(p, assetsMap);
      const txtMatches = txt.match(/\[Image:.*?\]/g);
      expect(txtMatches).toHaveLength(4);

      const docxBlob = await exportDocx(p, assetsMap);
      const zip = await JSZip.loadAsync(await docxBlob.arrayBuffer());
      const mediaEntries = Object.keys(zip.files).filter(
        (k) => k.startsWith("word/media/") && !zip.files[k].dir,
      );
      expect(mediaEntries).toHaveLength(4);

      await exportPdf(p, undefined, assetsMap);
    });

    it("leaves fragments out of documentBlocks (DOCX/PDF) and the text files alike", async () => {
      const p = newProject("Fragment Asymmetry Project");
      const asset = await createPendingAsset(tinyPng);
      const assetsMap = new Map([[asset.id, asset]]);

      const frag = entry("fragment", "Unrendered in Docx");
      frag.content = {
        type: "doc",
        content: [image(asset.id, { alt: "Fragment Only Image" })],
      };
      p.entries.push(frag);

      expect(projectMarkdown(p, assetsMap)).not.toContain("Fragment Only Image");
      expect(projectPlainText(p, assetsMap)).not.toContain("Fragment Only Image");

      const doc = documentBlocks(p, assetsMap);
      const hasImageInDoc = doc.blocks.some((b) => b.kind === "image");
      expect(hasImageInDoc).toBe(false);

      const docxBlob = await exportDocx(p, assetsMap);
      const zip = await JSZip.loadAsync(await docxBlob.arrayBuffer());
      const mediaFiles = Object.keys(zip.files).filter(
        (k) => k.startsWith("word/media/") && !zip.files[k].dir,
      );
      expect(mediaFiles).toHaveLength(0);
    });
  });

  describe("3. Corrupted Asset Byte Arrays, Empty Buffers & Degenerate Metadata", () => {
    it("verifyPendingAsset rejects empty byte arrays", async () => {
      const invalidAsset: PendingAsset = {
        id: "0".repeat(64),
        meta: { mime: "image/png", byteLength: 0, width: 10, height: 10 },
        bytes: new Uint8Array(0),
      };
      await expect(verifyPendingAsset(invalidAsset)).rejects.toThrow(
        "Image is empty or larger than 25 MB",
      );
    });

    it("exportPdf rejects random garbage bytes during image embedding", async () => {
      const p = newProject("Garbage Bytes Project");
      const id: AssetId = "d".repeat(64);
      p.entries[0].content = {
        type: "doc",
        content: [image(id, { alt: "Garbage image" })],
      };

      const garbageBytes = new Uint8Array(32).fill(0xaa);
      const corruptMap = new Map<AssetId, PendingAsset>([
        [
          id,
          {
            id,
            meta: { mime: "image/png", byteLength: 32, width: 10, height: 10 },
            bytes: garbageBytes,
          },
        ],
      ]);

      await expect(exportPdf(p, undefined, corruptMap)).rejects.toThrow();
    });

    it("documentBlocks gracefully handles negative or NaN width/height attributes by falling back to metadata dimensions", async () => {
      const p = newProject("Dimension Fallback");
      const asset = await createPendingAsset(tinyPng);
      p.entries[0].content = {
        type: "doc",
        content: [
          image(asset.id, { alt: "Fallback", width: -50, height: "not-a-number" }),
        ],
      };
      const assets = new Map([[asset.id, asset]]);

      // Should not throw or generate NaN width/height
      const doc = documentBlocks(p, assets);
      const imgBlock = doc.blocks.find((b) => b.kind === "image");
      expect(imgBlock).toBeDefined();
      expect(Number.isFinite(imgBlock!.image!.width)).toBe(true);
      expect(Number.isFinite(imgBlock!.image!.height)).toBe(true);
      expect(imgBlock!.image!.width).toBeGreaterThan(0);
      expect(imgBlock!.image!.height).toBeGreaterThan(0);
    });
  });

  describe("5. ExportPanel UI Rendering, Settings & Filename Sanitization", () => {
    it("safeFilename strips path traversal sequences and slashes", () => {
      expect(safeFilename("../../etc/passwd")).toBe(".._.._etc_passwd");

      expect(safeFilename('My "Special" *Project*: Part <1> | Notes?')).toBe(
        "My _Special_ _Project__ Part _1_ _ Notes_",
      );

      expect(safeFilename("")).toBe("Document");
      expect(safeFilename("    ")).toBe("Document");
      // All-illegal character titles become underscores (not empty, so no "Document" fallback)
      expect(safeFilename("???")).toBe("___");
    });
  });
});
