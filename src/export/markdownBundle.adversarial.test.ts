import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { newProject } from "../model";
import { sha256Hex } from "../assets/assets";
import type { AssetId, PendingAsset } from "../assets/types";
import type { ExportProject } from "./document";
import {
  exportMarkdownBundle,
  importMarkdownBundle,
  type MarkdownBundleManifest,
} from "./markdownBundle";
import { bundleAssets, tinyPng, tinyJpeg, zipOf } from "./media-fixtures";

describe("Adversarial Challenges for Markdown Bundle (Challenger 1 / M3)", () => {
  function findEocdOffset(bytes: Uint8Array): number {
    for (let i = bytes.length - 22; i >= 0; i--) {
      if (
        bytes[i] === 0x50 &&
        bytes[i + 1] === 0x4b &&
        bytes[i + 2] === 0x05 &&
        bytes[i + 3] === 0x06
      ) {
        return i;
      }
    }
    throw new Error("EOCD not found");
  }

  function findFirstCentralDirectoryHeaderOffset(bytes: Uint8Array): number {
    for (let i = 0; i <= bytes.length - 46; i++) {
      if (
        bytes[i] === 0x50 &&
        bytes[i + 1] === 0x4b &&
        bytes[i + 2] === 0x01 &&
        bytes[i + 3] === 0x02
      ) {
        return i;
      }
    }
    throw new Error("Central directory header not found");
  }

  describe("1. Path Traversal Defenses", () => {
    it("rejects path traversal with backslashes (..\\win.ini)", async () => {
      const bytes = await zipOf({ "manuscript.md": "# Test", "..\\win.ini": "[fonts]" });

      await expect(importMarkdownBundle(bytes, "traversal-win.zip")).rejects.toThrow(
        /unsafe path traversal entry/i,
      );
    });
  });

  describe("2. ZIP Limits, Size Bounds, and Zip Bomb Defenses", () => {
    it("rejects archive when entry count exceeds 2000 in Central Directory", async () => {
      const bytes = await zipOf({ "manuscript.md": "# Safe" });
      const tampered = new Uint8Array(bytes);
      const eocd = findEocdOffset(tampered);
      const view = new DataView(tampered.buffer, tampered.byteOffset, tampered.byteLength);
      view.setUint16(eocd + 8, 2001, true); // total entries on disk
      view.setUint16(eocd + 10, 2001, true); // total entries in central directory

      await expect(importMarkdownBundle(tampered, "too-many-entries.zip")).rejects.toThrow(
        /exceeds maximum entry count of 2000/i,
      );
    });

    it("rejects archive when single entry uncompressed size exceeds 20MB", async () => {
      const bytes = await zipOf({ "manuscript.md": "# Safe" });
      const tampered = new Uint8Array(bytes);
      const cdOffset = findFirstCentralDirectoryHeaderOffset(tampered);
      const view = new DataView(tampered.buffer, tampered.byteOffset, tampered.byteLength);
      view.setUint32(cdOffset + 24, 20 * 1024 * 1024 + 1, true);

      await expect(importMarkdownBundle(tampered, "huge-entry.zip")).rejects.toThrow(
        /exceeds maximum uncompressed size of 20MB/i,
      );
    });

    it("rejects archive when total uncompressed size across entries exceeds 100MB", async () => {
      const zip6 = new JSZip();
      for (let f = 1; f <= 6; f++) {
        zip6.file(`file${f}.txt`, "data");
      }
      const bytes6 = await zip6.generateAsync({ type: "uint8array" });
      const tampered6 = new Uint8Array(bytes6);
      for (let i = 0; i <= tampered6.length - 46; i++) {
        if (
          tampered6[i] === 0x50 &&
          tampered6[i + 1] === 0x4b &&
          tampered6[i + 2] === 0x01 &&
          tampered6[i + 3] === 0x02
        ) {
          const view = new DataView(tampered6.buffer, tampered6.byteOffset, tampered6.byteLength);
          view.setUint32(i + 20, 200_000, true); // compressed ~200KB (ratio ~90:1, so ratio check passes)
          view.setUint32(i + 24, 18 * 1024 * 1024, true); // uncompressed 18MB (6 * 18MB = 108MB > 100MB)
        }
      }

      await expect(importMarkdownBundle(tampered6, "huge-total.zip")).rejects.toThrow(
        /total uncompressed size exceeds 100MB limit/i,
      );
    });

    it("rejects high compression ratio zip bomb (>100:1 ratio)", async () => {
      const zip = new JSZip();
      zip.file("manuscript.md", "hello world", { compression: "DEFLATE" });
      const bytes = await zip.generateAsync({ type: "uint8array" });
      const tampered = new Uint8Array(bytes);
      const cdOffset = findFirstCentralDirectoryHeaderOffset(tampered);
      const view = new DataView(tampered.buffer, tampered.byteOffset, tampered.byteLength);
      const compSize = view.getUint32(cdOffset + 20, true);
      view.setUint32(cdOffset + 24, compSize * 101, true);

      await expect(importMarkdownBundle(tampered, "zipbomb-ratio.zip")).rejects.toThrow(
        /compression ratio exceeds 100:1 \(potential zip bomb\)/i,
      );
    });

    it("rejects zip entry with zero compressed size and non-zero uncompressed size", async () => {
      const bytes = await zipOf({ "manuscript.md": "hello world" });
      const tampered = new Uint8Array(bytes);
      const cdOffset = findFirstCentralDirectoryHeaderOffset(tampered);
      const view = new DataView(tampered.buffer, tampered.byteOffset, tampered.byteLength);
      view.setUint32(cdOffset + 20, 0, true); // compSize = 0
      view.setUint32(cdOffset + 24, 5000, true); // uncompSize = 5000

      await expect(importMarkdownBundle(tampered, "zero-compressed.zip")).rejects.toThrow(
        /invalid compression ratio \(potential zip bomb\)/i,
      );
    });

    it("rejects raw archive exceeding maximum compressed size limit of 20MB", async () => {
      const hugeBuffer = new Uint8Array(20 * 1024 * 1024 + 1);
      await expect(importMarkdownBundle(hugeBuffer, "huge-archive.zip")).rejects.toThrow(
        /exceeds maximum compressed size of 20MB/i,
      );
    });
  });

  describe("3. Password Protection & Encryption Rejection", () => {
    it("rejects archive with bit 0 set in general purpose bit flag (encrypted / password-protected)", async () => {
      const bytes = await zipOf({ "manuscript.md": "# Encrypted" });
      const tampered = new Uint8Array(bytes);
      const cdOffset = findFirstCentralDirectoryHeaderOffset(tampered);
      const view = new DataView(tampered.buffer, tampered.byteOffset, tampered.byteLength);
      const currentFlags = view.getUint16(cdOffset + 8, true);
      view.setUint16(cdOffset + 8, currentFlags | 0x0001, true); // Set bit 0 (encryption)

      await expect(importMarkdownBundle(tampered, "encrypted.zip")).rejects.toThrow(
        /Password-protected or encrypted archives are not supported/i,
      );
    });
  });

  describe("4. Corrupted ZIP Headers & Central Directory Attacks", () => {
    it("rejects truncated ZIP archive smaller than minimal EOCD size (< 22 bytes)", async () => {
      const tinyBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
      await expect(importMarkdownBundle(tinyBytes, "tiny.zip")).rejects.toThrow(
        /Invalid ZIP archive: file is too small/i,
      );
    });

    it("rejects archive with missing End-of-Central-Directory signature", async () => {
      const garbage = new Uint8Array(100).fill(0xaa);
      await expect(importMarkdownBundle(garbage, "no-eocd.zip")).rejects.toThrow(
        /End of Central Directory record not found/i,
      );
    });

    it("rejects archive when Central Directory offset points beyond file boundary", async () => {
      const bytes = await zipOf({ "manuscript.md": "# Test" });
      const tampered = new Uint8Array(bytes);
      const eocd = findEocdOffset(tampered);
      const view = new DataView(tampered.buffer, tampered.byteOffset, tampered.byteLength);
      view.setUint32(eocd + 16, tampered.byteLength + 500, true); // cdOffset beyond file

      await expect(importMarkdownBundle(tampered, "cd-out-of-bounds.zip")).rejects.toThrow(
        /Central directory extends beyond archive boundaries/i,
      );
    });

    it("rejects archive when Central Directory header signature is invalid", async () => {
      const bytes = await zipOf({ "manuscript.md": "# Test" });
      const tampered = new Uint8Array(bytes);
      const cdOffset = findFirstCentralDirectoryHeaderOffset(tampered);
      const view = new DataView(tampered.buffer, tampered.byteOffset, tampered.byteLength);
      view.setUint32(cdOffset, 0x02014b99, true); // Corrupted signature

      await expect(importMarkdownBundle(tampered, "bad-cd-sig.zip")).rejects.toThrow(
        /invalid central directory signature/i,
      );
    });

    it("rejects archive when entry header exceeds archive boundaries", async () => {
      const bytes = await zipOf({ "manuscript.md": "# Test" });
      const tampered = new Uint8Array(bytes);
      const cdOffset = findFirstCentralDirectoryHeaderOffset(tampered);
      const view = new DataView(tampered.buffer, tampered.byteOffset, tampered.byteLength);
      // Declare fileNameLength = 65000, so 46 + 65000 extends past archive end
      view.setUint16(cdOffset + 28, 65000, true);

      await expect(importMarkdownBundle(tampered, "overflow-header.zip")).rejects.toThrow(
        /entry header exceeds archive boundaries/i,
      );
    });
  });

  describe("5. Cryptographic Asset Integrity & Tampering", () => {
    it("rejects bundle when asset bytes do not match the SHA-256 in its filename", async () => {
      const { png } = await bundleAssets();
      const corruptedSha = "e".repeat(64);

      const bytes = await zipOf({
        "manuscript.md": `![Tampered](assets/${corruptedSha}.png)`,
        [`assets/${corruptedSha}.png`]: png.bytes, // bytes hash to png.id, not corruptedSha
      });
      await expect(importMarkdownBundle(bytes, "sha-tampered.zip")).rejects.toThrow(
        new RegExp(`Asset assets/${corruptedSha}\\.png SHA-256 mismatch`),
      );
    });

    it("rejects bundle when asset bytes match filename SHA but payload is corrupted/non-image bytes", async () => {
      const textBytes = new TextEncoder().encode("<html><body>This is an HTML file, not an image</body></html>");
      const textSha = await sha256Hex(textBytes);

      const bytes = await zipOf({
        "manuscript.md": `![Corrupt](assets/${textSha}.png)`,
        [`assets/${textSha}.png`]: textBytes,
      });
      await expect(importMarkdownBundle(bytes, "fake-image.zip")).rejects.toThrow(
        /not a valid image: Only PNG and JPEG images are supported/i,
      );
    });

    it("rejects bundle when asset has truncated PNG signature (4 bytes)", async () => {
      const truncatedPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47]); // \x89PNG
      const truncSha = await sha256Hex(truncatedPng);

      const bytes = await zipOf({
        "manuscript.md": `![Truncated PNG](assets/${truncSha}.png)`,
        [`assets/${truncSha}.png`]: truncatedPng,
      });
      await expect(importMarkdownBundle(bytes, "truncated-png.zip")).rejects.toThrow(
        /not a valid image/i,
      );
    });

    it("rejects bundle when asset has truncated JPEG SOI marker (3 bytes)", async () => {
      const truncatedJpg = new Uint8Array([0xff, 0xd8, 0xff]);
      const truncSha = await sha256Hex(truncatedJpg);

      const bytes = await zipOf({
        "manuscript.md": `![Truncated JPEG](assets/${truncSha}.jpg)`,
        [`assets/${truncSha}.jpg`]: truncatedJpg,
      });
      await expect(importMarkdownBundle(bytes, "truncated-jpg.zip")).rejects.toThrow(
        /not a valid image/i,
      );
    });

    it("safely ignores and warns on non-image unexpected file inside assets/ directory", async () => {
      const bytes = await zipOf({ "manuscript.md": "# Document with stray file", "assets/script.sh": "echo 'pwned'" });
      const draft = await importMarkdownBundle(bytes, "stray-file.zip");

      expect(draft.warnings.some((w) => w.includes("Ignored unexpected file in assets directory: 'assets/script.sh'"))).toBe(true);
      expect(draft.assets).toHaveLength(0);
    });

    it("safely ignores unreferenced assets present in bundle with warning", async () => {
      const { png } = await bundleAssets();
      const bytes = await zipOf({
        "manuscript.md": "# Document with no image references",
        [`assets/${png.id}.png`]: png.bytes,
      });
      const draft = await importMarkdownBundle(bytes, "unreferenced.zip");

      expect(draft.assets).toHaveLength(0);
      expect(draft.warnings.some((w) => w.includes(`Unreferenced asset ${png.id} in bundle was ignored`))).toBe(true);
    });

    it("handles image referenced in manuscript.md but missing from assets/ gracefully with warning and zero network", async () => {
      const missingSha = "f".repeat(64);
      const bytes = await zipOf({
        "manuscript.md": `# Intro\n\n![Missing Figure](assets/${missingSha}.png)\n\nConclusion.`,
      });
      const draft = await importMarkdownBundle(bytes, "missing-asset-file.zip");

      expect(draft.assets).toHaveLength(0);
      expect(draft.counts.images).toBe(0);
      expect(
        draft.warnings.some((w) =>
          w.includes(`Image assets/${missingSha}.png could not be resolved from bundle assets`),
        ),
      ).toBe(true);
      // Retained as literal text
      expect(draft.project.entries[0].text).toContain(`![Missing Figure](assets/${missingSha}.png)`);
    });
  });

  describe("6. Manifest Integrity & Manifest Tampering", () => {
    it("handles corrupted non-JSON manifest.json gracefully by warning and fallback title", async () => {
      const bytes = await zipOf({
        "manuscript.md": "# Title From Manuscript\n\nBody text.",
        "manifest.json": "{ invalid JSON : true ",
      });
      const draft = await importMarkdownBundle(bytes, "bad-manifest.zip");

      expect(draft.warnings.some((w) => w.includes("manifest.json is invalid JSON and was ignored"))).toBe(true);
      expect(draft.project.title).toBe("Title From Manuscript");
    });

    it("falls back to filename when manifest title is whitespace-only and manuscript has no H1", async () => {
      const bytes = await zipOf({
        "manuscript.md": "Just a regular paragraph with no heading.",
        "manifest.json": JSON.stringify({ title: "   " }),
      });
      const draft = await importMarkdownBundle(bytes, "MySpecialDocument.zip");

      expect(draft.project.title).toBe("MySpecialDocument");
    });

    it("verifies manifest.json asset metadata round-trip on export", async () => {
      const { png, jpeg, assetsMap } = await bundleAssets();
      const project = newProject("Manifest Test");
      project.entries[0].content = {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: { assetId: png.id, alt: "PNG image", title: null, width: null, height: null },
          },
          {
            type: "image",
            attrs: { assetId: jpeg.id, alt: "JPG image", title: null, width: null, height: null },
          },
        ],
      };

      const blob = await exportMarkdownBundle(project, assetsMap);
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const manifestRaw = await zip.file("manifest.json")!.async("string");
      const manifest = JSON.parse(manifestRaw) as MarkdownBundleManifest;

      expect(manifest.format).toBe("personal-word-markdown-bundle");
      expect(manifest.version).toBe(1);
      expect(manifest.title).toBe("Manifest Test");
      expect(manifest.assets).toHaveLength(2);

      const pngManifest = manifest.assets.find((a) => a.id === png.id);
      expect(pngManifest).toBeDefined();
      expect(pngManifest?.mime).toBe("image/png");
      expect(pngManifest?.byteLength).toBe(tinyPng.length);
      expect(pngManifest?.path).toBe(`assets/${png.id}.png`);

      const jpgManifest = manifest.assets.find((a) => a.id === jpeg.id);
      expect(jpgManifest).toBeDefined();
      expect(jpgManifest?.mime).toBe("image/jpeg");
      expect(jpgManifest?.byteLength).toBe(tinyJpeg.length);
      expect(jpgManifest?.path).toBe(`assets/${jpeg.id}.jpg`);
    });
  });

  describe("7. Network Isolation & Remote Link Security", () => {
    it("ensures ZERO network calls when encountering various remote URLs in manuscript.md", async () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal("fetch", fetchSpy);

      const bytes = await zipOf({
        "manuscript.md": `# Remote Links Test

Paragraph with remote images:
![HTTPS](https://malicious.example.com/exploit.png)
![HTTP](http://insecure.example.com/tracker.jpg)
![Protocol Relative](//cdn.example.org/pixel.gif)
![FTP](ftp://files.example.org/download.png)

End of document.`,
      });
      const draft = await importMarkdownBundle(bytes, "remote-network-test.zip");

      expect(fetchSpy).not.toHaveBeenCalled();

      expect(draft.assets).toHaveLength(0);
      expect(draft.counts.images).toBe(0);

      expect(draft.warnings.some((w) => w.includes("https://malicious.example.com/exploit.png"))).toBe(true);
      expect(draft.warnings.some((w) => w.includes("http://insecure.example.com/tracker.jpg"))).toBe(true);
      expect(draft.warnings.some((w) => w.includes("//cdn.example.org/pixel.gif"))).toBe(true);
      expect(draft.warnings.some((w) => w.includes("ftp://files.example.org/download.png"))).toBe(true);

      const textContent = draft.project.entries[0].text;
      expect(textContent).toContain("https://malicious.example.com/exploit.png");
      expect(textContent).toContain("http://insecure.example.com/tracker.jpg");
      expect(textContent).toContain("//cdn.example.org/pixel.gif");
      expect(textContent).toContain("ftp://files.example.org/download.png");

      vi.unstubAllGlobals();
    });

    it("prevents script execution and DOM injection when manuscript.md contains raw HTML tags, relative links, or javascript links", async () => {
      const bytes = await zipOf({
        "manuscript.md": `# Injection Vector

<script>window.__pwned = true;</script>
<img src="https://evil.example.com/csrf" onerror="window.__pwned=true;" />
<iframe src="javascript:alert(1)"></iframe>
[Malicious Link](javascript:alert('xss'))
[Relative Link](../secret.md)

Normal text follows.`,
      });
      const draft = await importMarkdownBundle(bytes, "xss-injection.zip");

      const contentStr = JSON.stringify(draft.project.entries[0].content);
      expect(contentStr).not.toContain('"type":"script"');
      expect(contentStr).not.toContain('"type":"iframe"');
      // Relative links trigger the unsupported link warning and are retained as text
      expect(draft.warnings.some((w) => w.includes("Relative or unsupported links are retained as text"))).toBe(true);
      // javascript: link is blocked by markdown-it URL sanitizer and retained as literal text without executing
      expect(draft.project.entries[0].text).toContain("javascript:alert('xss')");
    });
  });

  describe("8. Robustness & Format Variations", () => {
    it("handles uppercase asset extensions and mixed-case hex filename", async () => {
      const { png } = await bundleAssets();
      const upperSha = png.id.toUpperCase();

      const bytes = await zipOf({
        "manuscript.md": `# Upper\n\n![Pic](assets/${upperSha}.PNG)`,
        [`assets/${upperSha}.PNG`]: png.bytes,
      });
      const draft = await importMarkdownBundle(bytes, "uppercase-ext.zip");

      expect(draft.assets).toHaveLength(1);
      expect(draft.assets[0].id).toBe(png.id); // lowercased
      expect(draft.counts.images).toBe(1);
    });

    it("deduplicates asset staging when the same asset is referenced multiple times in manuscript", async () => {
      const { png } = await bundleAssets();

      const bytes = await zipOf({
        "manuscript.md": `# Multi Reference

![Pic 1](assets/${png.id}.png)

Paragraph in between.

![Pic 2](assets/${png.id}.png)

Another paragraph.

![Pic 3](assets/${png.id}.png)`,
        [`assets/${png.id}.png`]: png.bytes,
      });
      const draft = await importMarkdownBundle(bytes, "multi-ref.zip");

      expect(draft.counts.images).toBe(3);
      expect(draft.assets).toHaveLength(1); // Exactly 1 staged asset in draft.assets
      expect(draft.assets[0].id).toBe(png.id);
    });

    it("equalizes ragged GFM pipe tables into a valid rectangular grid", async () => {
      const bytes = await zipOf({
        "manuscript.md": `# Ragged Table

| Col 1 | Col 2 | Col 3 |
|-------|-------|-------|
| Only One Cell |
| Cell 2A | Cell 2B |
| Cell 3A | Cell 3B | Cell 3C |
`,
      });
      const draft = await importMarkdownBundle(bytes, "ragged-table.zip");

      expect(draft.counts.tables).toBe(1);
      const tableNode = (draft.project.entries[0].content as any).content.find(
        (n: any) => n.type === "table",
      );
      expect(tableNode).toBeDefined();
      const rows = tableNode.content;
      expect(rows).toHaveLength(4); // header + 3 body rows
      // Every row must have exactly 3 cells
      for (const row of rows) {
        expect(row.content).toHaveLength(3);
      }
    });
  });

  describe("8. Missing Asset Guard on Export", () => {
    it("throws immediate actionable error if multiple assets are referenced and any one is missing", async () => {
      const { png } = await bundleAssets();
      const missingId: AssetId = "d".repeat(64);
      const project: ExportProject = newProject("Partial Asset Project");
      project.entries[0].content = {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: { assetId: png.id, alt: "Present", title: null, width: null, height: null },
          },
          {
            type: "image",
            attrs: { assetId: missingId, alt: "Missing", title: null, width: null, height: null },
          },
        ],
      };

      // Only png is in the map; missingId is not
      const partialMap = new Map<AssetId, PendingAsset>([[png.id, png]]);
      await expect(exportMarkdownBundle(project, partialMap)).rejects.toThrow(
        `An image is missing from this export (asset ${missingId.slice(0, 12)}). Restore the image or remove it from the document before exporting.`,
      );
    });
  });

  describe("9. Cancellation via AbortSignal", () => {
    it("aborts pre-inflation immediately when AbortSignal is already aborted", async () => {
      const controller = new AbortController();
      controller.abort();

      const bytes = await zipOf({ "manuscript.md": "# Aborted Immediately" });

      await expect(
        importMarkdownBundle(bytes, "pre-aborted.zip", { signal: controller.signal }),
      ).rejects.toThrow(/Import operation aborted/i);
    });

    it("honors AbortSignal between validation stages", async () => {
      const controller = new AbortController();
      const { png } = await bundleAssets();
      const bytes = await zipOf({ "manuscript.md": "# Mid abort", [`assets/${png.id}.png`]: png.bytes });

      const run = importMarkdownBundle(bytes, "mid-aborted.zip", { signal: controller.signal });
      controller.abort();
      await expect(run).rejects.toThrow(/aborted/i);
    });
  });
});
