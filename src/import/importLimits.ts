import type { JSONContent } from "@tiptap/react";
import { newProject, textOf, type Project } from "../model";
import { emptyResearch, type Footnote } from "../research/types";
import { createPendingAsset, inspectImage } from "../assets/assets";
import type { PendingAsset } from "../assets/types";

export const MAX_MANUSCRIPT_BYTES = 5 * 1024 * 1024; // 5 MiB Markdown or plain text
export const MAX_TEXT_IMPORT_BYTES = 20 * 1024 * 1024; // 20 MiB
export const MAX_DOCX_COMPRESSED_BYTES = 20 * 1024 * 1024; // 20 MiB compressed DOCX
export const MAX_INFLATED_BYTES = 100 * 1024 * 1024; // 100 MiB total uncompressed
export const MAX_DOCX_PER_ENTRY_BYTES = 20 * 1024 * 1024; // 20 MiB per uncompressed entry
export const MAX_ZIP_ENTRIES = 2000; // Maximum number of ZIP entries
export const MAX_COMPRESSION_RATIO = 100; // Maximum compression ratio (100:1)
export const MAX_IMPORT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MiB per image
export const MAX_IMAGE_PIXELS = 25_000_000; // 25 megapixels per image
export const MAX_STAGED_IMAGES_TOTAL_BYTES = 50 * 1024 * 1024; // 50 MiB staged images per import
export const MAX_DOM_DEPTH = 100; // Maximum AST / DOM nesting depth

export type ImportDraftCounts = {
  paragraphs: number;
  images: number;
  tables: number;
  notes: number;
};

export type ImportDraft = {
  project: Project;
  assets: PendingAsset[];
  warnings: string[];
  counts: ImportDraftCounts;
  format: "DOCX" | "HTML" | "Markdown" | "Markdown bundle" | "Plain text";
  filename: string;
};

/** What the preview says a draft holds: every paragraph, picture and table, in lists, quotations and cells too. */
export function countBlocks(nodes: JSONContent[]): { paragraphs: number; images: number; tables: number } {
  let paragraphs = 0;
  let images = 0;
  let tables = 0;

  function walk(n: JSONContent) {
    if (n.type === "paragraph") paragraphs++;
    else if (n.type === "image") images++;
    else if (n.type === "table") tables++;

    if (Array.isArray(n.content)) {
      for (const c of n.content) walk(c);
    }
  }

  for (const b of nodes) walk(b);
  return { paragraphs, images, tables };
}

/** The title an imported file gets when nothing in it gives one: its name without that ending. */
export const titleFromFilename = (filename: string, ending: RegExp): string =>
  filename.replace(ending, "").trim() || "Imported writing";

/** A new project with an import's blocks in its one section, and its notes. */
export function draftProject(title: string, blocks: JSONContent[], footnotes: Footnote[]): Project {
  const project = newProject(title);
  project.entries[0].content = { type: "doc", content: blocks.length > 0 ? blocks : [{ type: "paragraph" }] };
  project.entries[0].text = textOf(project.entries[0].content);
  if (footnotes.length > 0) project.research = { ...(project.research ?? emptyResearch()), footnotes };
  return project;
}

/** A table of these rows of cells, each short row filled out with empty cells. */
export function rectangleTable(rows: JSONContent[][]): JSONContent {
  const widest = rows.reduce((most, cells) => Math.max(most, cells.length), 1);
  for (const cells of rows)
    while (cells.length < widest) cells.push({ type: "tableCell", attrs: { colspan: 1, rowspan: 1 }, content: [{ type: "paragraph" }] });
  return { type: "table", content: rows.map((cells) => ({ type: "tableRow", content: cells })) };
}

/** A picture staged for an import, or why it is left out; throws for one that is no PNG or JPEG. `staged` is the
 *  bytes staged so far. */
export async function stageImage(bytes: Uint8Array, staged: number): Promise<PendingAsset | "size" | "total" | "pixels"> {
  if (bytes.byteLength > MAX_IMPORT_IMAGE_BYTES) return "size";
  if (staged + bytes.byteLength > MAX_STAGED_IMAGES_TOTAL_BYTES) return "total";
  const { width, height } = inspectImage(bytes);
  if (width * height > MAX_IMAGE_PIXELS) return "pixels";
  return createPendingAsset(bytes);
}

/** The letters of a file, or the refusal: never "\uFFFD" in their place. */
export function strictText(bytes: Uint8Array | ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes as BufferSource);
  } catch {
    throw new Error("This file is not valid UTF-8 text.");
  }
}

export function checkAbortSignal(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error("Import operation aborted");
    error.name = "AbortError";
    throw error;
  }
}

export function assertTreeDepth(depth: number): void {
  if (depth > MAX_DOM_DEPTH) {
    throw new RangeError(
      `Document structure is too deeply nested (maximum depth: ${MAX_DOM_DEPTH})`,
    );
  }
}

export function validateXmlSafe(xmlText: string): void {
  // Check for external entity declarations (XXE defense)
  if (
    /<!DOCTYPE[^>]*\b(SYSTEM|PUBLIC)\b/i.test(xmlText) ||
    /<!ENTITY[^>]*\b(SYSTEM|PUBLIC)\b/i.test(xmlText)
  ) {
    throw new Error(
      "XML contains forbidden external entity declaration (XXE defense).",
    );
  }
}

export function isPathTraversal(fileName: string): boolean {
  if (fileName.includes("\0")) return true;
  if (fileName.startsWith("/") || fileName.startsWith("\\")) return true;
  if (/^[a-zA-Z]:/.test(fileName)) return true;
  // Check path segments
  return fileName.split(/[/\\]/).includes("..");
}

export function validateZipContainer(
  input: ArrayBuffer | Uint8Array,
  signal?: AbortSignal,
): void {
  checkAbortSignal(signal);

  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength > MAX_DOCX_COMPRESSED_BYTES) {
    throw new RangeError(
      `File exceeds maximum compressed size of ${MAX_DOCX_COMPRESSED_BYTES / (1024 * 1024)}MB`,
    );
  }

  if (bytes.byteLength < 22) {
    throw new Error("Invalid ZIP archive: file is too small");
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End of Central Directory (EOCD) signature: 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.byteLength - 65535 - 22);
  for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error("Invalid ZIP archive: End of Central Directory record not found");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new RangeError(
      `ZIP archive exceeds maximum entry count of ${MAX_ZIP_ENTRIES} (found ${totalEntries})`,
    );
  }

  if (cdOffset + cdSize > bytes.byteLength) {
    throw new Error("Invalid ZIP archive: Central directory extends beyond archive boundaries");
  }

  // The loader (JSZip) reads every header it finds, whatever the end record counts, and looks for the list elsewhere
  // when that record points elsewhere (a second disk, zip64, bytes before it). Only a record of the very list that is
  // checked here is taken.
  const notItsList = () => new Error("Invalid ZIP archive: the list of entries does not match its end record");
  if (
    view.getUint16(eocdOffset + 4, true) || view.getUint16(eocdOffset + 6, true) ||
    view.getUint16(eocdOffset + 8, true) !== totalEntries || cdOffset + cdSize !== eocdOffset
  ) throw notItsList();

  const decoder = new TextDecoder("utf-8");
  let listed = 0;
  let currentOffset = cdOffset;
  let totalUncompressed = 0;

  while (currentOffset < eocdOffset) {
    checkAbortSignal(signal);
    if (listed++ === totalEntries) throw notItsList();

    if (currentOffset + 46 > eocdOffset) {
      throw new Error("Invalid ZIP archive: truncated central directory header");
    }

    const signature = view.getUint32(currentOffset, true);
    if (signature !== 0x02014b50) {
      throw new Error("Invalid ZIP archive: invalid central directory signature");
    }

    const flags = view.getUint16(currentOffset + 8, true);
    const isEncrypted = (flags & 0x0001) !== 0;
    if (isEncrypted) {
      throw new Error("Password-protected or encrypted DOCX files are not supported.");
    }

    const compressedSize = view.getUint32(currentOffset + 20, true);
    const uncompressedSize = view.getUint32(currentOffset + 24, true);
    const fileNameLength = view.getUint16(currentOffset + 28, true);
    const extraFieldLength = view.getUint16(currentOffset + 30, true);
    const fileCommentLength = view.getUint16(currentOffset + 32, true);

    const headerLength = 46 + fileNameLength + extraFieldLength + fileCommentLength;
    if (currentOffset + headerLength > eocdOffset) {
      throw new Error("Invalid ZIP archive: entry header exceeds archive boundaries");
    }

    const fileNameBytes = bytes.subarray(
      currentOffset + 46,
      currentOffset + 46 + fileNameLength,
    );
    const fileName = decoder.decode(fileNameBytes);

    if (isPathTraversal(fileName)) {
      throw new Error(
        `ZIP archive contains unsafe path traversal entry: '${fileName}'.`,
      );
    }

    if (uncompressedSize > MAX_DOCX_PER_ENTRY_BYTES) {
      throw new RangeError(
        `ZIP entry '${fileName}' exceeds maximum uncompressed size of ${MAX_DOCX_PER_ENTRY_BYTES / (1024 * 1024)}MB (${uncompressedSize} bytes)`,
      );
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_INFLATED_BYTES) {
      throw new RangeError(
        `ZIP archive total uncompressed size exceeds ${MAX_INFLATED_BYTES / (1024 * 1024)}MB limit`,
      );
    }

    if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO) {
      throw new RangeError(
        `ZIP entry '${fileName}' compression ratio exceeds ${MAX_COMPRESSION_RATIO}:1 (potential zip bomb)`,
      );
    }

    if (compressedSize === 0 && uncompressedSize > 0) {
      throw new RangeError(
        `ZIP entry '${fileName}' has invalid compression ratio (potential zip bomb)`,
      );
    }

    currentOffset += headerLength;
  }
  if (listed !== totalEntries) throw notItsList();
}
