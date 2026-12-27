import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import {
  MAX_DOCX_COMPRESSED_BYTES,
  MAX_ZIP_ENTRIES,
  validateZipContainer,
  validateXmlSafe,
} from "./importLimits";
import { previewDocx, previewWriting } from "./docxImport";
import { docxFile, PNG_1x1, r } from "./docxTestKit"; // also installs the parser stand-in
import { previewHtml } from "./htmlImport";
import { validateProject } from "../model";

const FIXTURES_DIR = path.resolve("tests/fixtures/rich-import");

function loadFixture(filename: string): ArrayBuffer {
  const filePath = path.join(FIXTURES_DIR, filename);
  const buffer = fs.readFileSync(filePath);
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

describe("DOCX Rich Import", () => {
  it("imports minimal valid docx", async () => {
    const bytes = loadFixture("minimal.docx");
    const draft = await previewDocx(bytes, "minimal.docx");

    expect(draft.format).toBe("DOCX");
    expect(draft.filename).toBe("minimal.docx");
    expect(draft.project.title).toBe("minimal");
    expect(draft.project.entries[0].text).toContain("A minimal document.");
    expect(draft.counts.paragraphs).toBe(1);
    expect(draft.counts.images).toBe(0);
    expect(draft.counts.tables).toBe(0);
    expect(draft.counts.notes).toBe(0);
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("imports rich-sample.docx with headings, run marks, tables, footnotes, and embedded PNG", async () => {
    const bytes = loadFixture("rich-sample.docx");
    const draft = await previewDocx(bytes, "rich-sample.docx");

    expect(draft.project.title).toBe("rich-sample");
    expect(draft.counts.tables).toBe(1);
    expect(draft.counts.images).toBe(1);
    expect(draft.counts.notes).toBe(1);
    expect(draft.assets).toHaveLength(1);

    const asset = draft.assets[0];
    expect(asset.meta.mime).toBe("image/png");
    expect(asset.id).toMatch(/^[0-9a-f]{64}$/);

    const content = draft.project.entries[0].content.content!;

    // Heading 1
    const heading = content.find((n) => n.type === "heading");
    expect(heading).toBeDefined();
    expect(heading?.attrs?.level).toBe(1);

    // Formatted text paragraph
    const p = content.find(
      (n) =>
        n.type === "paragraph" &&
        n.content?.some((c) => c.text?.includes("Bold")),
    );
    expect(p).toBeDefined();
    const boldRun = p?.content?.find((c) => c.text === "Bold ");
    expect(boldRun?.marks?.some((m) => m.type === "bold")).toBe(true);

    const italicRun = p?.content?.find((c) => c.text === "Italic ");
    expect(italicRun?.marks?.some((m) => m.type === "italic")).toBe(true);

    const underlineRun = p?.content?.find((c) => c.text === "Underline ");
    expect(underlineRun?.marks?.some((m) => m.type === "underline")).toBe(true);

    const strikeRun = p?.content?.find((c) => c.text === "Strike");
    expect(strikeRun?.marks?.some((m) => m.type === "strike")).toBe(true);

    // Footnote reference
    const fnRef = p?.content?.find((c) => c.type === "footnoteReference");
    expect(fnRef).toBeDefined();
    const footnotes = draft.project.research?.footnotes ?? [];
    expect(footnotes).toHaveLength(1);
    expect(footnotes[0].id).toBe(fnRef?.attrs?.id);
    expect(footnotes[0].text).toBe("A sample footnote citation.");

    // Table
    const table = content.find((n) => n.type === "table");
    expect(table).toBeDefined();
    const rows = table?.content ?? [];
    expect(rows).toHaveLength(2);
    // Header row has tableHeader cells
    expect(rows[0].content?.[0].type).toBe("tableHeader");
    expect(rows[1].content?.[0].type).toBe("tableCell");

    // Every cell must have at least one block element
    for (const r of rows) {
      for (const cell of r.content ?? []) {
        expect(cell.content?.length).toBeGreaterThanOrEqual(1);
        expect(cell.content?.[0].type).toBe("paragraph");
      }
    }

    // Image block
    const imgBlock = content.find((n) => n.type === "image");
    expect(imgBlock).toBeDefined();
    expect(imgBlock?.attrs?.assetId).toBe(asset.id);
    expect(imgBlock?.attrs?.alt).toBe("A sample image");

    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("produces visible warning and skips unsupported image formats (unsupported-image.docx)", async () => {
    const bytes = loadFixture("unsupported-image.docx");
    const draft = await previewDocx(bytes, "unsupported-image.docx");

    expect(draft.assets).toHaveLength(0);
    expect(draft.counts.images).toBe(0);
    expect(
      draft.warnings.some((w) =>
        w.toLowerCase().includes("unsupported image format"),
      ),
    ).toBe(true);
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("preserves merged table spans, widths, and run colour/highlight", async () => {
    const buf = await docxFile({
      body: `
    <w:tbl>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="1800" w:type="dxa"/><w:gridSpan w:val="2"/><w:vMerge w:val="restart"/></w:tcPr>
          <w:p><w:r><w:rPr><w:color w:val="FF0000"/><w:highlight w:val="yellow"/></w:rPr><w:t>Merged Span</w:t></w:r></w:p>
        </w:tc>
        <w:tc><w:p><w:r><w:t>Outside</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge/></w:tcPr><w:p/></w:tc>
        <w:tc><w:p><w:r><w:t>Below outside</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
`,
    });
    const draft = await previewDocx(buf, "merged.docx");

    expect(draft.warnings.some((w) => w.includes("Merged table cells were flattened"))).toBe(false);

    const table = draft.project.entries[0].content.content?.find(
      (n) => n.type === "table",
    );
    expect(table).toBeDefined();
    expect(table?.content?.[0].content).toHaveLength(2);
    expect(table?.content?.[0].content?.[0].attrs).toMatchObject({ colspan: 2, rowspan: 2, colwidth: [60, 60] });
    expect(table?.content?.[1].content).toHaveLength(1);
    const marked = table?.content?.[0].content?.[0].content?.[0].content?.[0];
    expect(marked?.marks?.find((mark) => mark.type === "textFormat")?.attrs).toMatchObject({ color: "red", highlight: "yellow" });
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("imports tracked changes in accepted state with explanatory warning", async () => {
    const buf = await docxFile({
      body: `
    <w:p>
      <w:r><w:t>Keep this. </w:t></w:r>
      <w:ins><w:r><w:t>Accepted addition. </w:t></w:r></w:ins>
      <w:del><w:r><w:t>Rejected deletion.</w:t></w:r></w:del>
    </w:p>
`,
    });
    const draft = await previewDocx(buf, "tracked.docx");

    expect(draft.project.entries[0].text).toContain("Accepted addition.");
    expect(draft.project.entries[0].text).not.toContain("Rejected deletion.");
    expect(
      draft.warnings.some((w) =>
        w.includes("revisions were imported in their accepted state"),
      ),
    ).toBe(true);
    expect(() => validateProject(draft.project)).not.toThrow();
  });
});

describe("Inert HTML Import", () => {
  it("imports rich-sample.html with structural tags, table, and data URI PNG", async () => {
    const html = fs.readFileSync(path.join(FIXTURES_DIR, "rich-sample.html"), "utf-8");
    const draft = await previewHtml(html, "rich-sample.html");

    expect(draft.format).toBe("HTML");
    expect(draft.filename).toBe("rich-sample.html");
    expect(draft.project.title).toBe("rich-sample");
    expect(draft.counts.tables).toBe(1);
    expect(draft.counts.images).toBe(1);
    expect(draft.counts.notes).toBe(1);

    const asset = draft.assets[0];
    expect(asset.meta.mime).toBe("image/png");
    expect(asset.id).toMatch(/^[0-9a-f]{64}$/);

    const content = draft.project.entries[0].content.content!;
    const heading = content.find((n) => n.type === "heading");
    expect(heading?.attrs?.level).toBe(1);

    const table = content.find((n) => n.type === "table");
    expect(table).toBeDefined();

    const lists = content.filter(
      (n) => n.type === "bulletList" || n.type === "orderedList",
    );
    expect(lists.length).toBeGreaterThanOrEqual(2);

    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("neutralizes malicious.html: strips scripts, event handlers, iframes, forms, and never fetches remote images", async () => {
    const html = fs.readFileSync(path.join(FIXTURES_DIR, "malicious.html"), "utf-8");
    const draft = await previewHtml(html, "malicious.html");

    expect(draft.assets).toHaveLength(0);
    expect(draft.counts.images).toBe(0);
    expect(
      draft.warnings.some((w) =>
        w.toLowerCase().includes("active content and embedded scripts were removed"),
      ),
    ).toBe(true);
    expect(
      draft.warnings.some((w) => w.toLowerCase().includes("remote image")),
    ).toBe(true);

    const text = draft.project.entries[0].text;
    expect(text).toContain("Safe paragraph text");
    expect(text).not.toContain("window.__pwned");
    expect(text).not.toContain("steal");

    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("rejects HTML documents exceeding MAX_DOM_DEPTH (100)", async () => {
    const deeplyNested = "<div>".repeat(105) + "Too deep" + "</div>".repeat(105);
    await expect(previewHtml(deeplyNested, "deep.html")).rejects.toThrow(
      /deeply nested/i,
    );
  });
});

describe("Security Defenses and Import Limits", () => {
  it("rejects encrypted / password-protected DOCX before inflation", async () => {
    const bytes = loadFixture("encrypted.docx");
    await expect(previewDocx(bytes, "encrypted.docx")).rejects.toThrow(
      /Password-protected or encrypted/i,
    );
  });

  it("rejects ZIP archives with directory traversal paths (path-traversal.docx)", async () => {
    const bytes = loadFixture("path-traversal.docx");
    await expect(previewDocx(bytes, "path-traversal.docx")).rejects.toThrow(
      /unsafe path traversal/i,
    );
  });

  it("rejects ZIP bombs claiming uncompressed size exceeding limits", async () => {
    const bytes = loadFixture("zip-bomb.docx");
    await expect(previewDocx(bytes, "zip-bomb.docx")).rejects.toThrow(
      /exceeds maximum uncompressed size|total uncompressed size exceeds 100MB limit|potential zip bomb/i,
    );
  });

  it("rejects files larger than MAX_DOCX_COMPRESSED_BYTES (20MB)", async () => {
    const bigBuf = new ArrayBuffer(MAX_DOCX_COMPRESSED_BYTES + 1);
    await expect(previewDocx(bigBuf, "huge.docx")).rejects.toThrow(/exceeds 20MB/i);
  });

  it("rejects ZIP archives exceeding MAX_ZIP_ENTRIES (2000)", () => {
    const minBuf = Buffer.from(loadFixture("minimal.docx"));
    const view = new DataView(minBuf.buffer, minBuf.byteOffset, minBuf.byteLength);
    for (let i = minBuf.byteLength - 22; i >= 0; i--) {
      if (
        minBuf[i] === 0x50 &&
        minBuf[i + 1] === 0x4b &&
        minBuf[i + 2] === 0x05 &&
        minBuf[i + 3] === 0x06
      ) {
        view.setUint16(i + 10, MAX_ZIP_ENTRIES + 1, true);
        break;
      }
    }
    expect(() => validateZipContainer(minBuf)).toThrow(
      /exceeds maximum entry count of 2000/i,
    );
  });

  it("rejects a ZIP whose end record does not say which list is read: a wrong count, a second disk, bytes before it", async () => {
    const zip = new JSZip();
    zip.file("a.bin", new Uint8Array(1_000_000));
    zip.file("b.txt", "b");
    const bomb = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    expect(() => validateZipContainer(bomb)).toThrow(/compression ratio/i);
    const end = bomb.length - 22;
    const edited = (change: (view: DataView) => void, bytes = bomb.slice()) => {
      change(new DataView(bytes.buffer));
      return bytes;
    };
    // The loader reads every header it finds, whatever the two counts say.
    const uncounted = edited((view) => { view.setUint16(end + 8, 0, true); view.setUint16(end + 10, 0, true); });
    expect(Object.keys((await JSZip.loadAsync(uncounted)).files)).toContain("a.bin");
    expect(() => validateZipContainer(uncounted)).toThrow(/does not match its end record/);
    // 0xFFFF here sends the loader to a second end record (zip64), with a list of its own.
    for (const at of [4, 6, 8]) {
      expect(() => validateZipContainer(edited((view) => view.setUint16(end + at, 0xffff, true)))).toThrow(/does not match its end record/);
    }
    // Bytes between the list and its end record make the loader look for the list further on.
    const padded = new Uint8Array(bomb.length + 4);
    padded.set(bomb.subarray(0, end));
    padded.set(bomb.subarray(end), end + 4);
    expect(() => validateZipContainer(padded)).toThrow(/does not match its end record/);
  });

  it("rejects XML with XXE DOCTYPE external entity declaration", () => {
    const maliciousXml = `<?xml version="1.0"?>
    <!DOCTYPE foo [ <!ENTITY xxe SYSTEM "http://malicious.invalid/leak"> ]>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body><w:p><w:r><w:t>&xxe;</w:t></w:r></w:p></w:body>
    </w:document>`;
    expect(() => validateXmlSafe(maliciousXml)).toThrow(/forbidden external entity/i);
  });

  it("aborts parsing when AbortSignal is triggered", async () => {
    const controller = new AbortController();
    controller.abort();
    const bytes = loadFixture("minimal.docx");
    await expect(
      previewDocx(bytes, "minimal.docx", { signal: controller.signal }),
    ).rejects.toThrow(/aborted/i);
  });
});

describe("Unified Dispatcher (previewWriting)", () => {
  it("routes .docx to previewDocx", async () => {
    const bytes = loadFixture("minimal.docx");
    const draft = await previewWriting(bytes, "minimal.docx");
    expect(draft.format).toBe("DOCX");
  });
});

describe("DOCX image accounting (Gate B F3)", () => {
  // Same picture plus one trailing byte: a different file hash, still a valid 1x1 PNG header.
  const OTHER_PNG = Uint8Array.from([...PNG_1x1, 0]);

  const drawing = (rId: string, n: number) => `<w:p><w:r><w:drawing><wp:inline>
    <wp:extent cx="95250" cy="95250"/><wp:docPr id="${n}" name="Picture ${n}" descr="Picture ${n}"/>
    <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill>
      <a:blip r:embed="${rId}"/>
    </pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

  const buildDocx = (body: string, media: { rId: string; file: string; bytes: Uint8Array }[]) =>
    docxFile({
      body,
      rels: media
        .map((m) => `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.file}"/>`)
        .join(""),
      extra: Object.fromEntries(media.map((m) => [`word/media/${m.file}`, m.bytes])),
    });

  const imageNodes = (draft: Awaited<ReturnType<typeof previewDocx>>) =>
    (draft.project.entries[0].content.content ?? []).filter((n) => n.type === "image");

  it("counts a picture shown twice as two images while staging its file once", async () => {
    const buf = await buildDocx(drawing("rId2", 1) + drawing("rId2", 2), [
      { rId: "rId2", file: "image1.png", bytes: PNG_1x1 },
    ]);
    const draft = await previewDocx(buf, "twice.docx");

    const nodes = imageNodes(draft);
    expect(nodes).toHaveLength(2);
    expect(nodes[0].attrs?.assetId).toBe(nodes[1].attrs?.assetId);
    expect(draft.assets).toHaveLength(1);
    expect(draft.counts.images).toBe(2);
  });

  it("does not stage embedded media that no drawing references, and says so", async () => {
    const buf = await buildDocx(drawing("rId2", 1), [
      { rId: "rId2", file: "image1.png", bytes: PNG_1x1 },
      { rId: "rId3", file: "image2.png", bytes: OTHER_PNG },
    ]);
    const draft = await previewDocx(buf, "orphan.docx");

    expect(imageNodes(draft)).toHaveLength(1);
    expect(draft.counts.images).toBe(1);
    expect(draft.assets).toHaveLength(1);
    expect(draft.assets[0].id).toBe(imageNodes(draft)[0].attrs?.assetId);
    expect(
      draft.warnings.some((w) => w.includes("image2.png") && /not used/i.test(w)),
    ).toBe(true);
  });

  it("attaches a Word Caption paragraph to the preceding picture", async () => {
    const body = drawing("rId2", 1) + '<w:p><w:pPr><w:pStyle w:val="Caption"/></w:pPr><w:r><w:t>Figure caption</w:t></w:r></w:p>';
    const buf = await buildDocx(body, [{ rId: "rId2", file: "image1.png", bytes: PNG_1x1 }]);
    const draft = await previewDocx(buf, "caption.docx");
    expect(imageNodes(draft)[0].attrs?.caption).toBe("Figure caption");
    expect(draft.project.entries[0].text).not.toContain("Figure caption");
  });
});

const docxBody = (body: string) => docxFile({ body });

const run = (text: string, rPr = "") => `<w:p><w:r><w:rPr>${rPr}</w:rPr><w:t>${text}</w:t></w:r></w:p>`;
const tc = (inner: string, tcPr = "") => `<w:tc><w:tcPr>${tcPr}</w:tcPr>${inner}</w:tc>`;
const tr = (...cells: string[]) => `<w:tr>${cells.join("")}</w:tr>`;
const VM = '<w:vMerge w:val="restart"/>';
const VC = "<w:vMerge/>";

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: Node[] };
const firstTextMark = (nodes: Node[] | undefined): Node | undefined => {
  for (const n of nodes ?? []) {
    if (n.type === "text") return n;
    const inner = firstTextMark(n.content);
    if (inner) return inner;
  }
  return undefined;
};
const tableOf = (draft: Awaited<ReturnType<typeof previewDocx>>) =>
  draft.project.entries[0].content.content?.find((n) => n.type === "table") as Node;
const W = (s: string) => s.match(/[A-Za-z0-9]+/g) ?? [];
const sdt = (inner: string, pr = "") => `<w:sdt><w:sdtPr>${pr}</w:sdtPr><w:sdtContent>${inner}</w:sdtContent></w:sdt>`;
const wordsOf = async (buf: ArrayBuffer) => {
  const draft = await previewDocx(buf, "w.docx");
  validateProject(draft.project);
  return { draft, words: W(draft.project.entries[0].text) };
};
const importWords = async (body: string) => wordsOf(await docxBody(body));

describe("DOCX merged tables never fail the import (MY50 repair 1)", () => {
  const FLATTENED = "Merged table cells were flattened";
  const rowCells = (t: Node) => (t.content ?? []).map((r) => r.content ?? []);
  const allText = (n: Node): string => (n.type === "text" ? (n.text ?? "") : (n.content ?? []).map(allText).join(" "));

  it("a row made only of vertical-merge continuations is not an empty row", async () => {
    const body = `<w:tbl>${tr(tc(run("Top"), VM))}${tr(tc(run("Below"), VC))}</w:tbl>`;
    const draft = await previewDocx(await docxBody(body), "a.docx");
    const t = tableOf(draft);
    for (const cells of rowCells(t)) expect(cells.length).toBeGreaterThan(0);
    expect(draft.project.entries[0].text).toContain("Top");
    expect(draft.project.entries[0].text).toContain("Below");
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("a vertical merge over 50 rows is split, not refused", async () => {
    const rows = [tr(tc(run("Head"), VM), tc(run("R0")))];
    for (let i = 1; i < 60; i++) rows.push(tr(tc(run(""), VC), tc(run("R" + i))));
    const draft = await previewDocx(await docxBody(`<w:tbl>${rows.join("")}</w:tbl>`), "b.docx");
    const t = tableOf(draft);
    expect(t.content).toHaveLength(60);
    for (const cells of rowCells(t)) for (const c of cells) expect(Number(c.attrs?.rowspan)).toBeLessThanOrEqual(50);
    expect(draft.project.entries[0].text).toContain("R59");
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("a ragged row next to a continuation is padded to the real grid", async () => {
    const body = `<w:tbl>${tr(tc(run("A"), VM), tc(run("B")))}${tr(tc(run(""), VC), tc(run("C")), tc(run("D")))}</w:tbl>`;
    const draft = await previewDocx(await docxBody(body), "c.docx");
    const t = tableOf(draft);
    const [row0, row1] = rowCells(t);
    expect(row0).toHaveLength(3); // A (rowspan 2), B, one pad cell
    expect(row1).toHaveLength(2); // C, D
    expect(draft.project.entries[0].text).toContain("D");
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("text inside a continuation cell is appended to the merged cell, never lost", async () => {
    const body = `<w:tbl>${tr(tc(run("Start"), VM), tc(run("X")))}${tr(tc(run("Hiddenword"), VC), tc(run("Y")))}</w:tbl>`;
    const draft = await previewDocx(await docxBody(body), "d.docx");
    const t = tableOf(draft);
    const merged = rowCells(t)[0][0];
    expect(merged.attrs).toMatchObject({ rowspan: 2 });
    expect(allText(merged)).toContain("Start");
    expect(allText(merged)).toContain("Hiddenword");
    expect(draft.warnings.some((w) => w.includes(FLATTENED))).toBe(false);
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("wide gridSpan cells under a vertical merge keep every word and stay valid", async () => {
    const body = `<w:tbl>${tr(tc(run("A"), VM), tc(run("B"), '<w:gridSpan w:val="2"/>'))}${tr(tc(run("Q"), VC), tc(run("Z"), '<w:gridSpan w:val="3"/>'))}${tr(tc(run("Last")))}</w:tbl>`;
    const draft = await previewDocx(await docxBody(body), "f.docx");
    for (const w of ["A", "B", "Q", "Z", "Last"]) expect(draft.project.entries[0].text).toContain(w);
    expect(() => validateProject(draft.project)).not.toThrow();
  });
});

describe("DOCX colours match Word's palette by hue (MY50 repair 2)", () => {
  async function importedFormat(rPr: string) {
    const draft = await previewDocx(await docxBody(run("Word", rPr)), "c.docx");
    const text = firstTextMark(draft.project.entries[0].content.content as Node[]);
    return text?.marks?.find((m) => m.type === "textFormat")?.attrs ?? {};
  }

  // Word's "Standard Colors" row, the Office theme row (Text/Background 1-2, Accent 1-6) with
  // some darker shades, and the re-review's cases. undefined = no colour.
  const TEXT: [string, string | undefined][] = [
    // Standard row
    ["C00000", "red"], ["FF0000", "red"], ["FFC000", "orange"], ["FFFF00", undefined], ["92D050", "green"],
    ["00B050", "green"], ["00B0F0", "blue"], ["0070C0", "blue"], ["002060", "blue"], ["7030A0", "purple"],
    // Theme row
    ["FFFFFF", undefined], ["000000", undefined], ["E7E6E6", undefined], ["44546A", undefined], ["4472C4", "blue"],
    ["ED7D31", "orange"], ["A5A5A5", undefined], ["5B9BD5", "blue"], ["70AD47", "green"],
    // Darker theme shades
    ["1F3864", "blue"], ["2F5496", "blue"], ["C55A11", "orange"], ["843C0B", "orange"], ["375623", "green"],
    ["538135", "green"], ["1F4E79", "blue"], ["BF9000", "yellow"], ["7F6000", "yellow"],
    // Others
    ["0000FF", "blue"], ["0563C1", "blue"], ["000080", "blue"], ["C0504D", "red"], ["800000", "red"],
    ["006400", "green"], ["FF00FF", "pink"], ["A0A000", "yellow"], ["595959", undefined],
  ];
  it.each(TEXT)("text colour %s imports as %s", async (hex, want) => {
    expect((await importedFormat(`<w:color w:val="${hex}"/>`)).color).toBe(want);
  });

  it("each app swatch maps to itself", async () => {
    const { COLOURS, COLOUR_NAMES } = await import("../editor/colours");
    for (const name of COLOUR_NAMES) {
      expect((await importedFormat(`<w:color w:val="${COLOURS[name].text.light.slice(1)}"/>`)).color, name).toBe(name);
    }
  });

  const HIGHLIGHT: [string, string | undefined][] = [
    ["yellow", "yellow"], ["darkYellow", "yellow"], ["green", "green"], ["darkGreen", "green"],
    ["cyan", "teal"], ["darkCyan", "teal"], ["blue", "blue"], ["darkBlue", "blue"],
    ["magenta", "pink"], ["darkMagenta", "purple"], ["red", "red"], ["darkRed", "red"],
    ["darkGray", undefined], ["lightGray", undefined], ["black", undefined], ["white", undefined],
    ["none", undefined], ["notAColour", undefined],
  ];
  it.each(HIGHLIGHT)("highlight %s imports as %s", async (name, want) => {
    expect((await importedFormat(`<w:highlight w:val="${name}"/>`)).highlight).toBe(want);
  });
});

describe("DOCX tables with no rows or content controls (MY50 repair 2)", () => {
  const textOfDraft = (draft: Awaited<ReturnType<typeof previewDocx>>) => draft.project.entries[0].text;

  it("an empty table is skipped and the rest imports", async () => {
    const body = `${run("Before")}<w:tbl></w:tbl><w:tbl><w:tblPr/><w:tblGrid/></w:tbl>${run("After")}`;
    const draft = await previewDocx(await docxBody(body), "e.docx");
    expect(textOfDraft(draft)).toContain("Before");
    expect(textOfDraft(draft)).toContain("After");
    expect(draft.project.entries[0].content.content?.some((n) => n.type === "table")).toBe(false);
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("rows inside a content control import with their text", async () => {
    const body = `<w:tbl>${sdt(tr(tc(run("Rowword")), tc(run("Second"))))}${tr(tc(run("Plain")), tc(run("Row")))}</w:tbl>`;
    const draft = await previewDocx(await docxBody(body), "s.docx");
    const t = tableOf(draft);
    expect(t.content).toHaveLength(2);
    for (const w of ["Rowword", "Second", "Plain", "Row"]) expect(textOfDraft(draft)).toContain(w);
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("cells and paragraphs inside content controls import with their text", async () => {
    const body = `<w:tbl>${tr(sdt(tc(run("Cellword"))), tc(sdt(run("Paraword"))))}</w:tbl>`;
    const draft = await previewDocx(await docxBody(body), "c.docx");
    const t = tableOf(draft);
    expect(t.content?.[0].content).toHaveLength(2);
    for (const w of ["Cellword", "Paraword"]) expect(textOfDraft(draft)).toContain(w);
    expect(() => validateProject(draft.project)).not.toThrow();
  });

  it("a table nested in a cell keeps its text as paragraphs, with a warning", async () => {
    const inner = `<w:tbl>${tr(tc(run("innerword")), tc(run("innertwo")))}</w:tbl>`;
    const body = `<w:tbl>${tr(tc(run("Outer") + inner + "<w:p/>"))}</w:tbl>`;
    const draft = await previewDocx(await docxBody(body), "n.docx");
    for (const w of ["Outer", "innerword", "innertwo"]) expect(textOfDraft(draft)).toContain(w);
    expect(draft.warnings.some((w) => w.includes("Tables inside table cells"))).toBe(true);
    expect(() => validateProject(draft.project)).not.toThrow();
  });
});

describe("DOCX wrappers keep their text (MY50b)", () => {
  it("body-level control holding a table", async () => {
    const { draft, words } = await importWords(sdt(`<w:tbl>${tr(tc(run("ca")), tc(run("cb")))}</w:tbl>`) + run("after"));
    expect(words).toEqual(["ca", "cb", "after"]);
    expect(tableOf(draft)).toBeDefined();
  });

  it("an inline control inside a paragraph keeps its word, in place, with marks", async () => {
    const body = `<w:p><w:r><w:t xml:space="preserve">before </w:t></w:r>${sdt('<w:r><w:rPr><w:b/></w:rPr><w:t>inlineword</w:t></w:r>')}<w:r><w:t xml:space="preserve"> after</w:t></w:r></w:p>`;
    const { draft, words } = await importWords(body);
    expect(words).toEqual(["before", "inlineword", "after"]);
    const nodes = (draft.project.entries[0].content.content?.[0] as Node).content ?? [];
    expect(nodes.find((n) => n.text === "inlineword")?.marks?.some((m) => m.type === "bold")).toBe(true);
  });

  it("smartTag, inline customXml and fldSimple keep their text; the field instruction is not text", async () => {
    const body =
      `<w:p><w:r><w:t xml:space="preserve">one </w:t></w:r><w:smartTag w:uri="x" w:element="place"><w:r><w:t xml:space="preserve">smartword </w:t></w:r></w:smartTag>` +
      `<w:customXml w:element="c"><w:r><w:t xml:space="preserve">xmlword </w:t></w:r></w:customXml>` +
      `<w:fldSimple w:instr=" PAGE \\* MERGEFORMAT"><w:r><w:t xml:space="preserve">fieldresult </w:t></w:r></w:fldSimple><w:r><w:t>end</w:t></w:r></w:p>`;
    const { draft, words } = await importWords(body);
    expect(words).toEqual(["one", "smartword", "xmlword", "fieldresult", "end"]);
    expect(draft.project.entries[0].text).not.toContain("MERGEFORMAT");
  });

  it("block-level customXml keeps its paragraphs", async () => {
    const { words } = await importWords(run("a1") + `<w:customXml w:element="c">${run("b1")}${run("b2")}</w:customXml>` + run("c1"));
    expect(words).toEqual(["a1", "b1", "b2", "c1"]);
  });

  it("complex fields still drop the instruction text", async () => {
    const body = `<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> HYPERLINK "x" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>shown</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
    const { draft, words } = await importWords(body);
    expect(words).toEqual(["shown"]);
    expect(draft.project.entries[0].text).not.toContain("HYPERLINK");
  });

  it("controls nested two deep, at body level and inside a paragraph", async () => {
    const { words } = await importWords(
      sdt(sdt(run("deepbody"))) + `<w:p>${sdt(sdt('<w:r><w:t>deepinline</w:t></w:r>'))}<w:r><w:t> tail</w:t></w:r></w:p>`,
    );
    expect(words).toEqual(["deepbody", "deepinline", "tail"]);
  });
});

describe("DOCX wrappers keep their text (MY50b repair 1)", () => {
  const PLC = "<w:showingPlcHdr/>";
  const withParts = async (body: string, parts: Record<string, string>) => {
    const zip = await JSZip.loadAsync(await docxBody(body));
    for (const [name, xml] of Object.entries(parts)) zip.file(name, xml);
    return zip.generateAsync({ type: "arraybuffer" });
  };
  const RELS = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/" TargetMode="External"/></Relationships>`;

  it("a hyperlink keeps text inside a smartTag and a control, with the link mark", async () => {
    const body = `<w:p>${r("go ")}<w:hyperlink r:id="rId9" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:smartTag w:uri="x" w:element="place">${r("Paris ")}</w:smartTag>${sdt(r("Rome "))}${r("Oslo")}</w:hyperlink>${r(" end")}</w:p>`;
    const { draft, words } = await wordsOf(await withParts(body, { "word/_rels/document.xml.rels": RELS }));
    expect(words).toEqual(["go", "Paris", "Rome", "Oslo", "end"]);
    const nodes = (draft.project.entries[0].content.content?.[0] as Node).content ?? [];
    for (const w of ["Paris", "Rome", "Oslo"]) expect(nodes.find((n) => n.text?.includes(w))?.marks?.some((m) => m.type === "link")).toBe(true);
    expect(nodes.find((n) => n.text === "go ")?.marks?.some((m) => m.type === "link")).toBeFalsy();
  });

  it("an inline insertion keeps text inside a control", async () => {
    const { words } = await importWords(`<w:p>${r("a ")}<w:ins w:id="1" w:author="x">${sdt(r("insword "))}${r("plain")}</w:ins></w:p>`);
    expect(words).toEqual(["a", "insword", "plain"]);
  });

  it("customXml around a cell, a row, or a cell's paragraphs keeps the text", async () => {
    const cx = (s: string) => `<w:customXml w:element="c">${s}</w:customXml>`;
    const { words } = await importWords(`<w:tbl>${tr(cx(tc(run("cellone"))), tc(cx(run("celltwo"))))}${cx(tr(tc(run("rowthree"))))}</w:tbl>`);
    expect(words).toEqual(["cellone", "celltwo", "rowthree"]);
  });

  it("a body insertion keeps text inside a control", async () => {
    const { words } = await importWords(run("one") + `<w:ins w:id="2" w:author="x">${sdt(run("insbody"))}${run("insplain")}</w:ins>` + run("two"));
    expect(words).toEqual(["one", "insbody", "insplain", "two"]);
  });

  it("a control showing Word's prompt is not writing (body, inline and cell)", async () => {
    const prompt = "Click or tap here to enter text";
    const body =
      run("before") + sdt(run(prompt), PLC) +
      `<w:p>${r("mid ")}${sdt(r(prompt), PLC)}${r("tail")}</w:p>` +
      `<w:tbl>${tr(tc(sdt(run(prompt), PLC) + run("cellreal")))}</w:tbl>` +
      sdt(run("filled"), '<w:showingPlcHdr w:val="0"/>');
    const { words } = await importWords(body);
    expect(words).toEqual(["before", "mid", "tail", "cellreal", "filled"]);
  });

  it("Word's real table of contents keeps the page number as its own word", async () => {
    const fld = (c: string, extra = "") => `<w:r><w:fldChar w:fldCharType="${c}"/></w:r>${extra}`;
    const entry = (title: string, page: string) =>
      `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:hyperlink w:anchor="_Toc1">${r(title)}<w:r><w:tab/></w:r>` +
      `${fld("begin")}<w:r><w:instrText xml:space="preserve"> PAGEREF _Toc1 \\h </w:instrText></w:r>${fld("separate")}${r(page)}${fld("end")}</w:hyperlink></w:p>`;
    const { words } = await importWords(sdt(entry("Introduction", "1") + entry("Methods", "3"), '<w:docPartObj><w:docPartGallery w:val="Table of Contents"/></w:docPartObj>') + run("body"));
    expect(words).toEqual(["Introduction", "1", "Methods", "3", "body"]);
    expect(words).not.toContain("Introduction1");
  });

  it("a complex field whose result runs sit inside a control keeps the result, not the instruction", async () => {
    const body = `<w:p>${r("see ")}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> REF x </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${sdt(r("resultword "))}<w:r><w:fldChar w:fldCharType="end"/></w:r>${r("done")}</w:p>`;
    const { draft, words } = await importWords(body);
    expect(words).toEqual(["see", "resultword", "done"]);
    expect(draft.project.entries[0].text).not.toContain("REF");
  });

  it("footnote text inside controls, links and tags is kept once, in order", async () => {
    const fn = `<?xml version="1.0"?><w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:footnote w:id="1"><w:p>${r("See ")}${sdt(r("Smith "))}<w:hyperlink w:anchor="x">${r("link ")}</w:hyperlink><w:smartTag w:uri="u" w:element="e">${r("tag ")}</w:smartTag>${r("end")}</w:p>${sdt(`<w:p>${r("second")}</w:p>`)}</w:footnote></w:footnotes>`;
    const buf = await withParts(`<w:p>${r("x")}<w:r><w:footnoteReference w:id="1"/></w:r></w:p>`, { "word/footnotes.xml": fn });
    const draft = await previewDocx(buf, "f.docx");
    validateProject(draft.project);
    const notes = draft.project.research?.footnotes ?? [];
    expect(notes).toHaveLength(1);
    expect(W(notes[0].text)).toEqual(["See", "Smith", "link", "tag", "end", "second"]);
  });
});

describe("DOCX leading tabs (MY50b repair 2)", () => {
  const TAB = "<w:r><w:tab/></w:r>";
  /** The text of every paragraph and heading, in document order, exactly as imported. */
  const lines = async (body: string) => {
    const draft = await previewDocx(await docxBody(body), "t.docx");
    validateProject(draft.project);
    const out: string[] = [];
    const walk = (n: Node) => {
      if (n.type === "paragraph" || n.type === "heading") out.push((n.content ?? []).map((c) => c.text ?? "").join(""));
      else for (const c of n.content ?? []) walk(c);
    };
    walk(draft.project.entries[0].content as Node);
    return out;
  };

  it("a tab and text in one run (Word's usual shape) imports as nothing before the text", async () => {
    expect(await lines(`<w:p><w:r><w:tab/><w:t>Once</w:t></w:r></w:p>`)).toEqual(["Once"]);
  });

  it("several leading tabs, and a ptab, import as nothing", async () => {
    expect(await lines(`<w:p>${TAB}<w:r><w:tab/><w:ptab w:relativeTo="margin" w:alignment="left" w:leader="none"/><w:t>Deep</w:t></w:r></w:p>`)).toEqual(["Deep"]);
  });

  it("a list item that starts with a tab", async () => {
    expect(await lines(`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${TAB}${r("Item")}</w:p>`)).toEqual(["Item"]);
  });

  it("a leading tab inside a wrapper (control in a hyperlink) imports as nothing", async () => {
    expect(await lines(`<w:p><w:hyperlink w:anchor="x"><w:sdt><w:sdtContent>${TAB}</w:sdtContent></w:sdt>${r("Linked")}</w:hyperlink></w:p>`)).toEqual(["Linked"]);
  });

  it("a typed leading space is kept", async () => {
    expect(await lines(`<w:p>${r(" Spaced")}</w:p>`)).toEqual([" Spaced"]);
  });

  it("tracked deletions import nothing, at body and inline level", async () => {
    const body =
      `<w:p>${r("kept ")}<w:del w:id="1" w:author="x"><w:r><w:delText>goneinline</w:delText></w:r></w:del>${r("too")}</w:p>` +
      `<w:del w:id="2" w:author="x"><w:p>${r("gonebody")}</w:p></w:del>` +
      `<w:p>${r("last")}</w:p>`;
    expect(await lines(body)).toEqual(["kept too", "last"]);
  });
});

describe("html script marks (D8)", () => {
  /** Each piece of the first paragraph: its words (or node name) and marks; a link's address stands for its mark. */
  const pieces = async (html: string) => {
    const draft = await previewHtml(html, "s.html");
    const out = (draft.project.entries[0].content.content![0].content ?? []).map((n) => [
      n.text ?? n.type,
      (n.marks ?? []).map((m) => (m.type === "link" ? String(m.attrs!.href) : m.type)).join(" "),
    ]);
    const reopened = JSON.parse(JSON.stringify(draft.project));
    validateProject(reopened);
    expect(reopened.entries[0].content).toEqual(draft.project.entries[0].content);
    return { out, notes: (draft.project.research?.footnotes ?? []).map((n) => n.text) };
  };
  const list = (...ids: string[]) => `<div class="footnotes"><ol>${ids.map((id) => `<li id="${id}">Note ${id}</li>`).join("")}</ol></div>`;

  it("<sup> and <sub> give the marks", async () => {
    expect((await pieces("<p>x<sup>2</sup> H<sub>2</sub>O</p>")).out).toEqual([
      ["x", ""], ["2", "superscript"], [" H", ""], ["2", "subscript"], ["O", ""],
    ]);
  });

  it("a sup that holds an ordinary link keeps both, an in-page one too", async () => {
    const { out, notes } = await pieces('<p><sup><a href="#fnord">2</a></sup><sup><a href="https://example.com/">3</a></sup></p>');
    expect(out).toEqual([["2", "superscript #fnord"], ["3", "superscript https://example.com/"]]);
    expect(notes).toEqual([]);
  });

  it("an in-page link outside raised or lowered text brings its words only, as before", async () => {
    expect((await pieces('<p><a href="#two">section two</a></p>')).out).toEqual([["section two", ""]]);
  });

  it.each([
    ["a sup round the link", '<sup><a href="#fn1">1</a></sup>', "fn1"],
    ["brackets round the link", '<sup>[<a href="#fn1">1</a>]</sup>', "fn1"],
    ["a bare link", '<a href="#fn1">1</a>', "fn1"],
    ["a colon", '<sup><a href="#fn:1">1</a></sup>', "fn:1"],
    ["a dash, as some Markdown tools write it", '<sup><a href="#fn-1">1</a></sup>', "fn-1"],
    ["a cite_note", '<sup><a href="#cite_note-x">[1]</a></sup>', "cite_note-x"],
    ["a list known by number only", '<sup><a href="#fn1">1</a></sup>', "footnote-1"],
  ])("a note in the file is still a note: %s", async (_name, marker, id) => {
    const { out, notes } = await pieces(`<p>a${marker}</p>${list(id)}`);
    expect(out).toEqual([["a", ""], ["footnoteReference", ""]]);
    expect(notes).toEqual([`Note ${id}`]);
  });

  it("a sup round two markers keeps both notes", async () => {
    const { out, notes } = await pieces(`<p>a<sup><a href="#fn1">1</a>, <a href="#fn2">2</a></sup></p>${list("fn1", "fn2")}`);
    expect(out).toEqual([["a", ""], ["footnoteReference", ""], [", ", "superscript"], ["footnoteReference", ""]]);
    expect(notes).toEqual(["Note fn1", "Note fn2"]);
  });

  it("an address with no note in the file is words, not a made-up note", async () => {
    const { out, notes } = await pieces('<p>a<sup><a href="#fn9">9</a></sup><a href="#fn8">8</a></p>');
    expect(out).toEqual([["a", ""], ["9", "superscript #fn9"], ["8", ""]]);
    expect(notes).toEqual([]);
  });

  it("a cite_note address never takes a note that only shares its digits", async () => {
    const { out } = await pieces(`<p>a<sup><a href="#cite_note-Smith2019">[1]</a></sup></p>${list("fn2019")}`);
    expect(out).toEqual([["a", ""], ["[1]", "superscript #cite_note-Smith2019"]]);
  });

  it("a marker that says it is one keeps its own text as the note", async () => {
    const { out, notes } = await pieces('<p>a<sup class="footnote-ref">Own words</sup><span data-footnote-id="7">More</span></p>');
    expect(out).toEqual([["a", ""], ["footnoteReference", ""], ["footnoteReference", ""]]);
    expect(notes).toEqual(["Own words", "More"]);
  });

  it.each([
    ["sup in sub", "<sub><sup>x</sup></sub>", [["x", "superscript"]]],
    ["sup in sup", "<sup><sup>x</sup></sup>", [["x", "superscript"]]],
    ["sup in code", "<code>x<sup>2</sup></code>", [["x", "code"], ["2", "code"]]],
    ["code in sup", "<sup><code>x</code></sup>", [["x", "code"]]],
    ["code behind an in-page link in sup", '<sup><a href="#two"><code>x</code></a></sup>', [["x", "code"]]],
    ["an in-page link in sup in code", '<code><sup><a href="#two">x</a></sup></code>', [["x", "code"]]],
  ])("marks that cannot stand together never refuse the file: %s", async (_name, html, want) => {
    expect((await pieces(`<p>${html}</p>`)).out).toEqual(want);
  });
});
