import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { newProject, validateProject, textOf } from "../model";
import { createPendingAsset } from "../assets/assets";
import { exportMarkdownBundle, importMarkdownBundle } from "./markdownBundle";
import { bundleAssets, para, text, tinyPng, zipOf } from "./media-fixtures";

describe("Markdown Bundle Schema & Adversarial Stress Tests (Challenger 2)", () => {
  function createZipBundle(manuscriptText: string, assets = new Map<string, Uint8Array>()): Promise<Uint8Array> {
    return zipOf({ "manuscript.md": manuscriptText, ...Object.fromEntries([...assets].map(([name, bytes]) => [`assets/${name}`, bytes])) });
  }

  describe("GFM Pipe Tables", () => {
    it("parses tables with empty cells without violating schema constraints", async () => {
      const md = [
        "| Header A | Header B | Header C |",
        "| --- | --- | --- |",
        "| | Cell B1 | |",
        "| Cell A2 | | Cell C2 |",
        "| | | |",
      ].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "empty-cells.zip");

      expect(draft.counts.tables).toBe(1);
      expect(() => validateProject(draft.project)).not.toThrow();

      const doc = draft.project.entries[0].content;
      const tableNode = doc.content?.find((n) => n.type === "table");
      expect(tableNode).toBeDefined();

      const rows = tableNode?.content ?? [];
      expect(rows).toHaveLength(4); // 1 header + 3 data rows

      for (const row of rows) {
        expect(row.content).toHaveLength(3);
        // Every cell must have at least one paragraph block (CELL_CONTENT constraint)
        for (const c of row.content ?? []) {
          expect(c.content?.length).toBeGreaterThanOrEqual(1);
          expect(c.content?.[0].type).toBe("paragraph");
        }
      }
    });

    it("parses tables with <br>, <br/>, <br />, and <BR> into multiple cell paragraphs", async () => {
      const md = [
        "| Col 1 | Col 2 |",
        "| --- | --- |",
        "| Line 1<br>Line 2<br/>Line 3 | A<br />B<BR>C |",
        "| Single line | Double<br><br>Break |",
      ].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "br-table.zip");

      expect(() => validateProject(draft.project)).not.toThrow();

      const doc = draft.project.entries[0].content;
      const tableNode = doc.content?.find((n) => n.type === "table");
      expect(tableNode).toBeDefined();

      const row1 = tableNode?.content?.[1]; // First data row
      const cell1 = row1?.content?.[0]; // Line 1<br>Line 2<br/>Line 3
      expect(cell1?.content).toHaveLength(3);
      expect(cell1?.content?.[0]?.content?.[0]?.text).toBe("Line 1");
      expect(cell1?.content?.[1]?.content?.[0]?.text).toBe("Line 2");
      expect(cell1?.content?.[2]?.content?.[0]?.text).toBe("Line 3");

      const cell2 = row1?.content?.[1]; // A<br />B<BR>C
      expect(cell2?.content).toHaveLength(3);
      expect(cell2?.content?.[0]?.content?.[0]?.text).toBe("A");
      expect(cell2?.content?.[1]?.content?.[0]?.text).toBe("B");
      expect(cell2?.content?.[2]?.content?.[0]?.text).toBe("C");

      const row2 = tableNode?.content?.[2]; // Double break
      const cell2B = row2?.content?.[1];
      expect(cell2B?.content?.length).toBeGreaterThanOrEqual(2);
    });

    it("parses escaped pipes \\| inside cell content without splitting into extra columns", async () => {
      const md = [
        "| Operation | Expression | Notes |",
        "| --- | --- | --- |",
        "| Bitwise OR | `a \\| b` | Uses \\| pipe |",
        "| Math Norm | \\|x\\| | Absolute value |",
      ].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "escaped-pipes.zip");

      expect(() => validateProject(draft.project)).not.toThrow();

      const doc = draft.project.entries[0].content;
      const tableNode = doc.content?.find((n) => n.type === "table");
      const rows = tableNode?.content ?? [];
      expect(rows).toHaveLength(3);

      for (const r of rows) {
        expect(r.content).toHaveLength(3);
      }

      const r1c2 = rows[1].content?.[1];
      const r1c3 = rows[1].content?.[2];
      expect(JSON.stringify(r1c2)).toContain("|");
      expect(JSON.stringify(r1c3)).toContain("|");
    });

    it("preserves formatted text (bold, italic, code, links) inside table headers and cells", async () => {
      const md = [
        "| **Bold Header** | *Italic Header* | `Code Header` |",
        "| --- | --- | --- |",
        "| Plain | **Bold** and *Italic* | [Link](https://example.com) |",
      ].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "formatted-table.zip");

      expect(() => validateProject(draft.project)).not.toThrow();

      const doc = draft.project.entries[0].content;
      const tableNode = doc.content?.find((n) => n.type === "table");
      const headerRow = tableNode?.content?.[0];
      const dataRow = tableNode?.content?.[1];

      expect(headerRow?.content?.[0]?.type).toBe("tableHeader");
      expect(JSON.stringify(headerRow?.content?.[0])).toContain('"bold"');
      expect(JSON.stringify(headerRow?.content?.[1])).toContain('"italic"');
      expect(JSON.stringify(headerRow?.content?.[2])).toContain('"code"');

      expect(dataRow?.content?.[0]?.type).toBe("tableCell");
      expect(JSON.stringify(dataRow?.content?.[1])).toContain('"bold"');
      expect(JSON.stringify(dataRow?.content?.[1])).toContain('"italic"');
      expect(JSON.stringify(dataRow?.content?.[2])).toContain('"link"');
    });
  });

  describe("Multi-Paragraph Footnotes [^n]", () => {
    it("preserves footnotes containing quotes, brackets, and Chicago-style locators", async () => {
      const md = [
        "Historians argue this point[^hist].",
        "",
        '[^hist]: See *The History*, 45--48; cf. "Original Source" [1984], p. 12.',
      ].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "chicago-fn.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      const note = draft.project.research?.footnotes?.[0];
      expect(note?.text).toContain("The History");
      expect(note?.text).toContain('45--48; cf. "Original Source" [1984], p. 12.');
    });

    it("retains unreferenced footnote definitions as visible text with warnings", async () => {
      const md = [
        "Paragraph without any references.",
        "",
        "[^orphan]: This note is never referenced.",
      ].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "orphan-fn.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      expect(draft.warnings.some((w) => w.includes("[^orphan]"))).toBe(true);
      expect(draft.project.entries[0].text).toContain("This note is never referenced.");
    });
  });

  describe("Inline Images Hoisting & Block Invariants", () => {
    it("hoists an inline image within text, splitting preceding and succeeding text into valid paragraphs", async () => {
      const { png } = await bundleAssets();
      const md = `Before paragraph text. ![Diagram](assets/${png.id}.png "Figure 1") After paragraph text.`;

      const assets = new Map([[ `${png.id}.png`, png.bytes ]]);
      const zipBytes = await createZipBundle(md, assets);
      const draft = await importMarkdownBundle(zipBytes, "hoist-middle.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      expect(draft.counts.images).toBe(1);
      expect(draft.assets).toHaveLength(1);

      const blocks = draft.project.entries[0].content.content ?? [];
      expect(blocks).toHaveLength(3);

      expect(blocks[0].type).toBe("paragraph");
      expect(textOf(blocks[0]).trim()).toBe("Before paragraph text.");

      expect(blocks[1].type).toBe("image");
      expect(blocks[1].attrs?.assetId).toBe(png.id);
      expect(blocks[1].attrs?.alt).toBe("Diagram");
      expect(blocks[1].attrs?.title).toBe("Figure 1");

      expect(blocks[2].type).toBe("paragraph");
      expect(textOf(blocks[2]).trim()).toBe("After paragraph text.");
    });

    it("hoists consecutive images in one paragraph without creating empty intermediary blocks", async () => {
      const { png, jpeg } = await bundleAssets();
      const md = `![Image 1](assets/${png.id}.png)![Image 2](assets/${jpeg.id}.jpg)`;

      const assets = new Map([
        [`${png.id}.png`, png.bytes],
        [`${jpeg.id}.jpg`, jpeg.bytes],
      ]);
      const zipBytes = await createZipBundle(md, assets);
      const draft = await importMarkdownBundle(zipBytes, "consecutive-images.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      expect(draft.counts.images).toBe(2);

      const blocks = draft.project.entries[0].content.content ?? [];
      expect(blocks).toHaveLength(2);
      expect(blocks[0].type).toBe("image");
      expect(blocks[0].attrs?.assetId).toBe(png.id);
      expect(blocks[1].type).toBe("image");
      expect(blocks[1].attrs?.assetId).toBe(jpeg.id);
    });
  });

  describe("Unicode Titles, Special Characters, and Non-ASCII Alt Text", () => {
    it("preserves complex Unicode document titles in manifest and project metadata", async () => {
      const unicodeTitle = "日本語の論文 — Étude sur l'Épopée & 'Mélodie' 🚀 100% [Final]";
      const project = newProject(unicodeTitle);
      project.entries[0].content = {
        type: "doc",
        content: [para(text("Body content."))],
      };

      const blob = await exportMarkdownBundle(project, new Map());
      const draft = await importMarkdownBundle(blob, "unicode-title.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      expect(draft.project.title).toBe(unicodeTitle);
    });

    it("preserves non-ASCII, emoji, and brackets in image alt text across round-trip", async () => {
      const { png, assetsMap } = await bundleAssets();
      const complexAlt = '図 1 [Figure 1.2]: "Cat / Dog & Bird" — グラフ 📊';
      const complexTitle = '図表タイトル: "Special & Escaped"';

      const project = newProject("Alt Test");
      project.entries[0].content = {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: {
              assetId: png.id,
              alt: complexAlt,
              title: complexTitle,
              width: null,
              height: null,
            },
          },
        ],
      };

      const blob = await exportMarkdownBundle(project, assetsMap);
      const draft = await importMarkdownBundle(blob, "alt-test.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      expect(draft.counts.images).toBe(1);

      const imgNode = draft.project.entries[0].content.content?.find(
        (n) => n.type === "image",
      );
      expect(imgNode).toBeDefined();
      expect(imgNode?.attrs?.assetId).toBe(png.id);
      // Alt text may have backslash unescaping, but core characters must be preserved
      expect(imgNode?.attrs?.alt).toContain("Figure 1.2");
      expect(imgNode?.attrs?.alt).toContain("Cat / Dog & Bird");
      expect(imgNode?.attrs?.alt).toContain("📊");
    });
  });

  describe("Markdown Constructs (Lists, Blockquotes, Code Blocks)", () => {
    it("parses code blocks containing backticks, pipes, and footnote syntax without confusion", async () => {
      const codeContent = [
        "const template = `Value: ${x}`;",
        "| Not | A | Table |",
        "| --- | - | ----- |",
        "[^1]: Not a footnote definition",
        "// ![image](assets/fake.png)",
      ].join("\n");

      const md = [
        "Introduction paragraph.",
        "",
        "```typescript",
        codeContent,
        "```",
        "",
        "Conclusion paragraph.",
      ].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "code-block.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      expect(draft.counts.tables).toBe(0);
      expect(draft.counts.notes).toBe(0);
      expect(draft.counts.images).toBe(0);

      const blocks = draft.project.entries[0].content.content ?? [];
      const codeNode = blocks.find((b) => b.type === "codeBlock");
      expect(codeNode).toBeDefined();
      expect(codeNode?.attrs?.language).toBe("typescript");
      expect(codeNode?.content?.[0]?.text?.trim()).toBe(codeContent.trim());
    });

    it("parses horizontal rules as valid schema nodes", async () => {
      const md = ["Section 1", "", "---", "", "Section 2"].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "hr.zip");

      expect(() => validateProject(draft.project)).not.toThrow();

      const blocks = draft.project.entries[0].content.content ?? [];
      expect(blocks.some((b) => b.type === "horizontalRule")).toBe(true);
    });
  });

  describe("Extreme Adversarial Boundaries & Malformed Constructs", () => {
    it("preserves formatted marks immediately adjacent to hoisted images", async () => {
      const { png } = await bundleAssets();
      const md = `**Bold text before**![Hoisted](assets/${png.id}.png)*Italic text after*`;

      const assets = new Map([[ `${png.id}.png`, png.bytes ]]);
      const zipBytes = await createZipBundle(md, assets);
      const draft = await importMarkdownBundle(zipBytes, "adjacent-marks-image.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      const blocks = draft.project.entries[0].content?.content ?? [];
      expect(blocks).toHaveLength(3);

      expect(blocks[0].type).toBe("paragraph");
      expect(JSON.stringify(blocks[0])).toContain('"bold"');
      expect(textOf(blocks[0]).trim()).toBe("Bold text before");

      expect(blocks[1].type).toBe("image");
      expect(blocks[1].attrs?.assetId).toBe(png.id);

      expect(blocks[2].type).toBe("paragraph");
      expect(JSON.stringify(blocks[2])).toContain('"italic"');
      expect(textOf(blocks[2]).trim()).toBe("Italic text after");
    });

    it("handles code blocks containing 4+ consecutive backticks without fence breakage", async () => {
      const code = "````\nconst x = ```nested```;\n````";
      const md = [
        "Before code",
        "",
        "`````markdown",
        code,
        "`````",
        "",
        "After code",
      ].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "backticks-code.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      const codeNode = draft.project.entries[0].content?.content?.find((n) => n.type === "codeBlock");
      expect(codeNode).toBeDefined();
      expect(codeNode?.content?.[0]?.text).toContain("const x = ```nested```;");
    });

    it("survives manuscript containing only newlines and whitespace", async () => {
      const zipBytes = await createZipBundle("   \n\n\n   \t\n   \n");
      const draft = await importMarkdownBundle(zipBytes, "whitespace.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
      expect(draft.project.entries[0].content?.content?.length).toBeGreaterThanOrEqual(1);
    });

    it("survives unclosed markdown markup (fences, asterisks, brackets)", async () => {
      const md = [
        "**Unclosed bold text",
        "*Unclosed italic text",
        "`Unclosed inline code",
        "> Unclosed blockquote",
        "```typescript",
        "Unclosed code fence",
      ].join("\n");

      const zipBytes = await createZipBundle(md);
      const draft = await importMarkdownBundle(zipBytes, "unclosed-markup.zip");

      expect(() => validateProject(draft.project)).not.toThrow();
    });
  });
});

// T010 (WP7): the manifest is part of the bundle contract. Export writes
// format/version/per-asset id+path+byteLength; import must not silently accept a
// manifest that contradicts the archive.
describe("Markdown bundle manifest verification (T010)", () => {
  async function exportedZip(): Promise<{ zip: JSZip; manifest: any; id: string }> {
    const png = await createPendingAsset(tinyPng);
    const project = newProject("Manifest Check");
    project.entries[0].content = {
      type: "doc",
      content: [
        para(text("Before the figure.")),
        { type: "image", attrs: { assetId: png.id, alt: "Fig" } },
      ],
    };
    const blob = await exportMarkdownBundle(project, new Map([[png.id, png]]));
    const zip = await JSZip.loadAsync(new Uint8Array(await blob.arrayBuffer()));
    const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
    return { zip, manifest, id: png.id };
  }
  async function bytesOf(zip: JSZip): Promise<Uint8Array> {
    return zip.generateAsync({ type: "uint8array" });
  }

  it("rejects a manifest from a newer bundle version", async () => {
    const { zip, manifest } = await exportedZip();
    zip.file("manifest.json", JSON.stringify({ ...manifest, version: 2 }));
    await expect(importMarkdownBundle(await bytesOf(zip), "v2.zip")).rejects.toThrow(
      /manifest version 2/i,
    );
  });

  it("rejects a manifest that names a different bundle format", async () => {
    const { zip, manifest } = await exportedZip();
    zip.file("manifest.json", JSON.stringify({ ...manifest, format: "something-else" }));
    await expect(importMarkdownBundle(await bytesOf(zip), "fmt.zip")).rejects.toThrow(
      /manifest format/i,
    );
  });

  it("rejects a bundle whose manifest lists an asset that is missing from the archive", async () => {
    const { zip, manifest } = await exportedZip();
    zip.remove(manifest.assets[0].path);
    await expect(importMarkdownBundle(await bytesOf(zip), "gone.zip")).rejects.toThrow(
      /manifest lists asset .* missing from the archive/i,
    );
  });

  it("warns when the manifest's recorded byte length disagrees with the hash-verified asset", async () => {
    const { zip, manifest, id } = await exportedZip();
    manifest.assets[0].byteLength += 1;
    zip.file("manifest.json", JSON.stringify(manifest));
    const draft = await importMarkdownBundle(await bytesOf(zip), "len.zip");
    expect(draft.assets[0].id).toBe(id);
    expect(draft.warnings.some((w) => /byte length .* does not match/i.test(w))).toBe(true);
  });

  it("warns when a manifest asset's recorded id does not match its path hash, keeping the file hash", async () => {
    const { zip, manifest, id } = await exportedZip();
    manifest.assets[0].id = "f".repeat(64);
    zip.file("manifest.json", JSON.stringify(manifest));
    const draft = await importMarkdownBundle(await bytesOf(zip), "id.zip");
    expect(draft.assets[0].id).toBe(id);
    expect(draft.warnings.some((w) => /does not match its recorded id/i.test(w))).toBe(true);
  });

  it("rejects a bundle whose manifest id is tampered AND whose listed asset file is absent (T011)", async () => {
    const { zip, manifest } = await exportedZip();
    manifest.assets[0].id = "f".repeat(64);
    zip.file("manifest.json", JSON.stringify(manifest));
    zip.remove(manifest.assets[0].path);
    await expect(importMarkdownBundle(await bytesOf(zip), "tamper-gone.zip")).rejects.toThrow(
      /manifest lists asset .* missing from the archive/i,
    );
  });
});
