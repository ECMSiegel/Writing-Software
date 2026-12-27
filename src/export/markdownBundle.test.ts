import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { newProject } from "../model";
import type { AssetId } from "../assets/types";
import type { ExportProject } from "./document";
import { exportMarkdownBundle, importMarkdownBundle } from "./markdownBundle";
import { bundleAssets, cell, para, table, text, zipOf } from "./media-fixtures";

describe("Markdown Bundle Export and Import (WP7)", () => {
  it("a very repetitive draft's bundle is one the app opens again", async () => {
    const project = newProject("Again");
    project.entries[0].content = { type: "doc", content: Array.from({ length: 1500 }, () => para(text("Draft."))) };
    const file = await exportMarkdownBundle(project, new Map());
    const back = await importMarkdownBundle(file);
    expect(back.project.entries[0].content.content).toHaveLength(1500);
  });

  function createRichProject(pngId: AssetId, jpegId: AssetId): ExportProject {
    const project = newProject("Bundle Test Project");
    const first = project.entries[0];
    first.title = "Chapter 1";
    first.content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Introduction paragraph with a " },
            { type: "text", text: "claim", marks: [{ type: "bold" }] },
            { type: "footnoteReference", attrs: { id: "note-1" } },
            { type: "text", text: "." },
          ],
        },
        {
          type: "image",
          attrs: {
            assetId: pngId,
            alt: "A red pixel diagram",
            title: "Pixel Diagram",
            width: null,
            height: null,
          },
        },
        table(
          [
            cell("tableHeader", para(text("Header 1"))),
            cell("tableHeader", para(text("Header 2"))),
          ],
          [
            cell("tableCell", para(text("Cell 1A")), para(text("Cell 1A line 2"))),
            cell("tableCell", para(text("Cell 1B"))),
          ],
        ),
        {
          type: "image",
          attrs: {
            assetId: jpegId,
            alt: "Tiny JPEG sample",
            title: null,
            width: null,
            height: null,
          },
        },
      ],
    };
    project.research = {
      sources: [],
      notes: [],
      footnotes: [
        {
          id: "note-1",
          text: "First paragraph of note.\n\nSecond paragraph of note.",
        },
      ],
    };
    return project;
  }

  it("exports a zip bundle containing manuscript.md, manifest.json, and assets/<sha>.<ext>", async () => {
    const { png, jpeg, assetsMap } = await bundleAssets();
    const project = createRichProject(png.id, jpeg.id);

    const blob = await exportMarkdownBundle(project, assetsMap);
    expect(blob).toBeInstanceOf(Blob);

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(zip.file("manuscript.md")).not.toBeNull();
    expect(zip.file("manifest.json")).not.toBeNull();

    const manifestText = await zip.file("manifest.json")!.async("string");
    const manifest = JSON.parse(manifestText);
    expect(manifest.format).toBe("personal-word-markdown-bundle");
    expect(manifest.version).toBe(1);
    expect(manifest.title).toBe("Bundle Test Project");
    expect(manifest.assets).toHaveLength(2);

    expect(zip.file(`assets/${png.id}.png`)).not.toBeNull();
    expect(zip.file(`assets/${jpeg.id}.jpg`)).not.toBeNull();

    const mdText = await zip.file("manuscript.md")!.async("string");
    expect(mdText).toContain(`assets/${png.id}.png`);
    expect(mdText).toContain(`assets/${jpeg.id}.jpg`);
    expect(mdText).toContain("[^1]");
    expect(mdText).toContain("[^1]: First paragraph of note.");
    expect(mdText).toContain("    Second paragraph of note.");
  });

  it("round-trips writing, images, GFM tables, and multi-paragraph footnotes through export and import", async () => {
    const { png, jpeg, assetsMap } = await bundleAssets();
    const project = createRichProject(png.id, jpeg.id);

    const blob = await exportMarkdownBundle(project, assetsMap);
    const draft = await importMarkdownBundle(blob, "bundle.zip");

    expect(draft.format).toBe("Markdown bundle");
    expect(draft.filename).toBe("bundle.zip");
    expect(draft.project.title).toBe("Bundle Test Project");

    expect(draft.assets).toHaveLength(2);
    const assetIds = draft.assets.map((a) => a.id).sort();
    expect(assetIds).toEqual([png.id, jpeg.id].sort());

    expect(draft.counts.images).toBe(2);
    expect(draft.counts.tables).toBe(1);
    expect(draft.counts.notes).toBe(1);
    expect(draft.counts.paragraphs).toBeGreaterThanOrEqual(1);

    expect(draft.project.research?.footnotes).toHaveLength(1);
    const noteText = draft.project.research?.footnotes[0].text;
    expect(noteText).toBe("First paragraph of note.\n\nSecond paragraph of note.");

    const contentStr = JSON.stringify(draft.project.entries[0].content);
    expect(contentStr).toContain('"table"');
    expect(contentStr).toContain('"tableHeader"');
    expect(contentStr).toContain('"tableCell"');
    expect(contentStr).toContain("Cell 1A");
    expect(contentStr).toContain("Cell 1A line 2");
    expect(contentStr).toContain('"footnoteReference"');
    expect(contentStr).toContain('"image"');
    expect(contentStr).toContain(png.id);
    expect(contentStr).toContain(jpeg.id);
  });

  it("preserves caption text and flattens merged cells to a complete Markdown grid", async () => {
    const { png, assetsMap } = await bundleAssets();
    const project = newProject("Merged cells");
    project.entries[0].content = {
      type: "doc",
      content: [
        { type: "image", attrs: { assetId: png.id, alt: "Chart", title: null, width: null, height: null, caption: "Figure caption" } },
        {
          type: "table",
          content: [
            { type: "tableRow", content: [
              { type: "tableHeader", attrs: { colspan: 2, rowspan: 1 }, content: [para(text("Merged heading"))] },
              { type: "tableHeader", attrs: { colspan: 1, rowspan: 1 }, content: [para(text("Other heading"))] },
            ] },
            { type: "tableRow", content: [
              { type: "tableCell", attrs: { colspan: 1, rowspan: 2 }, content: [para(text("Tall cell"))] },
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1 }, content: [para(text("Middle"))] },
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1 }, content: [para(text("Right"))] },
            ] },
            { type: "tableRow", content: [
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1 }, content: [para(text("Middle below"))] },
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1 }, content: [para(text("Right below"))] },
            ] },
          ],
        },
      ],
    };
    const blob = await exportMarkdownBundle(project, assetsMap);
    const draft = await importMarkdownBundle(blob, "merged.zip");
    const markdown = await JSZip.loadAsync(await blob.arrayBuffer());
    const body = await markdown.file("manuscript.md")!.async("string");
    const imported = draft.project.entries[0].content.content ?? [];
    expect(body).toContain("Figure: Figure caption");
    expect(body).toContain("| Merged heading | Merged heading | Other heading |");
    expect(body).toContain("| Tall cell | Middle below | Right below |");
    expect(imported.some((node) => node.type === "table")).toBe(true);
    expect(draft.project.entries[0].text).toContain("Figure: Figure caption");
    expect(draft.project.entries[0].text).toContain("Tall cell");
  });

  it("writes raised and lowered words as tags, and takes no fragment or its picture along", async () => {
    const { png } = await bundleAssets();
    const project = newProject("Scripts");
    project.entries[0].content = { type: "doc", content: [para(text("H"), { ...text("2"), marks: [{ type: "subscript" }] }, text("O and x"), { ...text("2"), marks: [{ type: "superscript" }] })] };
    const picture = { type: "image", attrs: { assetId: png.id, alt: "Loose", title: null, width: null, height: null } };
    project.entries.push({ ...project.entries[0], id: "loose", kind: "fragment", title: "Loose", content: { type: "doc", content: [picture] } });
    // The fragment's picture is not even read, so a lost one stops nothing.
    const zip = await JSZip.loadAsync(await (await exportMarkdownBundle(project, new Map())).arrayBuffer());
    expect(await zip.file("manuscript.md")!.async("string")).toBe("H<sub>2</sub>O and x<sup>2</sup>\n");
    expect(JSON.parse(await zip.file("manifest.json")!.async("string")).assets).toEqual([]);
  });

  it.each(["", "H<sub>2</sub>O, a <s"])("gives back the image description %j as it was: it is read raw", async (alt) => {
    const { png, assetsMap } = await bundleAssets();
    const project = newProject("Alt");
    project.entries[0].content = { type: "doc", content: [{ type: "image", attrs: { assetId: png.id, alt, title: null, width: null, height: null } }] };
    const draft = await importMarkdownBundle(await exportMarkdownBundle(project, assetsMap), "alt.zip");
    expect(draft.project.entries[0].content.content?.[0].attrs?.alt).toBe(alt);
  });

  describe("Security and Pre-Inflation Defenses", () => {
    it("rejects zip archives missing manuscript.md with a clear message", async () => {
      const bytes = await zipOf({ "manifest.json": JSON.stringify({ format: "personal-word-markdown-bundle" }) });

      await expect(importMarkdownBundle(bytes, "empty.zip")).rejects.toThrow(
        /Archive does not contain manuscript\.md/i,
      );
    });

    it("rejects zip files with path traversal filenames before inflation", async () => {
      const bytes = await zipOf({ "manuscript.md": "# Test", "../evil.txt": "exploit" });

      await expect(importMarkdownBundle(bytes, "traversal.zip")).rejects.toThrow(
        /path traversal/i,
      );
    });
  });

});
