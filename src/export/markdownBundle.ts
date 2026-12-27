import JSZip from "jszip";
import MarkdownIt, { type Token } from "markdown-it";
import { textOf, validateProject } from "../model";
import { prepareMarkdownNotes, unescapeMarkdown } from "../import/markdownNotes";
import { readScriptTags } from "../import/scriptTags";
import { readMarkdownTokens } from "../import/manuscript";
import { reopenable } from "./reopenable";
import { assetFileName, projectMarkdown } from "./textExport";
import type { ExportProject } from "./document";
import { missingImage } from "./document/images";
import {
  inspectImage,
  sha256Hex,
  collectAssetIds,
} from "../assets/assets";
import type { AssetId, AssetMeta, PendingAsset } from "../assets/types";
import {
  validateZipContainer,
  checkAbortSignal,
  countBlocks,
  draftProject,
  strictText,
  titleFromFilename,
  type ImportDraft,
} from "../import/importLimits";
import type { JSONContent } from "@tiptap/react";

export type MarkdownBundleManifestAsset = {
  id: string;
  path: string;
  mime: string;
  byteLength: number;
  width: number;
  height: number;
};

export type MarkdownBundleManifest = {
  format: "personal-word-markdown-bundle";
  version: 1;
  title: string;
  createdAt: string;
  assets: MarkdownBundleManifestAsset[];
};

/**
 * Exports a Writing Software project and its referenced media assets into a standard .zip archive.
 *
 * Contents:
 * - manuscript.md: GFM markdown with relative image paths `assets/<sha256>.<ext>`
 * - manifest.json: bundle metadata, document title, and cryptographically verified asset manifests
 * - assets/<sha256>.<ext>: raw binary image bytes
 */
export async function exportMarkdownBundle(
  project: ExportProject,
  assets: Map<AssetId, PendingAsset>,
): Promise<Blob> {
  // Only the manuscript's pictures: manuscript.md names no other.
  const sections = project.entries.filter((e) => e.kind === "section");
  const referencedIds = collectAssetIds({ type: "doc", content: sections.map((e) => e.content) });
  const resolvedAssets = new Map<AssetId, PendingAsset>();

  for (const id of referencedIds) {
    const asset = assets.get(id);
    if (!asset) throw missingImage(id);
    resolvedAssets.set(id, asset);
  }

  const markdownText = projectMarkdown(project, resolvedAssets);

  const manifestAssets: MarkdownBundleManifestAsset[] = Array.from(
    resolvedAssets.values(),
  ).map((asset) => {
    return {
      id: asset.id,
      path: `assets/${assetFileName(asset)}`,
      mime: asset.meta.mime,
      byteLength: asset.meta.byteLength,
      width: asset.meta.width,
      height: asset.meta.height,
    };
  });

  const manifest: MarkdownBundleManifest = {
    format: "personal-word-markdown-bundle",
    version: 1,
    title: project.title,
    createdAt: new Date().toISOString(),
    assets: manifestAssets,
  };

  const zip = new JSZip();
  zip.file("manuscript.md", markdownText);
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));

  const assetsFolder = zip.folder("assets");
  for (const asset of resolvedAssets.values()) {
    assetsFolder?.file(assetFileName(asset), asset.bytes);
  }

  return await reopenable(await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  }));
}

/** A picture the bundle holds is one again; any other stays as its words, with a warning. */
function bundlePicture(token: Token, stagedAssets: Map<AssetId, PendingAsset>, warnings: string[]): JSONContent | string {
  const src = String(token.attrGet("src") ?? "");
  const alt = String(token.content || token.attrGet("alt") || "");
  const rawTitle = token.attrGet("title");
  const title = rawTitle !== null && rawTitle !== undefined ? String(rawTitle) : null;
  const sha = src.match(/(?:assets\/)?([0-9a-f]{64})\.(?:png|jpe?g)$/i)?.[1].toLowerCase();
  if (sha && stagedAssets.has(sha)) return { type: "image", attrs: { assetId: sha, alt: unescapeMarkdown(alt), title, width: null, height: null } };
  // Unresolvable or remote URL: zero network requests, retain as text
  warnings.push(`Image ${src} could not be resolved from bundle assets and was retained as text.`);
  return `![${alt}](${src}${title ? ` "${title}"` : ""})`;
}

/**
 * Imports a Writing Software Markdown Bundle (.zip) archive into an ImportDraft.
 *
 * Enforces pre-inflation zip bounds, cryptographic SHA-256 asset validation,
 * AST reconstruction for tables, images, and multi-paragraph footnotes, with zero external network requests.
 */
export async function importMarkdownBundle(
  data: ArrayBuffer | Uint8Array | Blob,
  filename = "document.zip",
  options?: { signal?: AbortSignal },
): Promise<ImportDraft> {
  checkAbortSignal(options?.signal);

  let bytes: Uint8Array;
  if (data instanceof Blob) {
    bytes = new Uint8Array(await data.arrayBuffer());
  } else if (data instanceof ArrayBuffer) {
    bytes = new Uint8Array(data);
  } else {
    bytes = data;
  }

  // Pre-inflation Central Directory security validation
  try {
    validateZipContainer(bytes, options?.signal);
  } catch (err) {
    if (err instanceof Error && err.message.includes("encrypted DOCX")) {
      throw new Error("Password-protected or encrypted archives are not supported.");
    }
    throw err;
  }

  checkAbortSignal(options?.signal);

  const zip = await JSZip.loadAsync(bytes);

  const manuscriptEntry = zip.file("manuscript.md");
  if (!manuscriptEntry) {
    throw new Error("Archive does not contain manuscript.md.");
  }
  const manuscriptText = strictText(await manuscriptEntry.async("uint8array"));

  const warnings: string[] = [];

  let manifestTitle: string | undefined;
  let manifestAssets: unknown[] = [];
  const manifestEntry = zip.file("manifest.json");
  if (manifestEntry) {
    let parsed: any;
    try {
      parsed = JSON.parse(await manifestEntry.async("string"));
    } catch {
      warnings.push("manifest.json is invalid JSON and was ignored.");
    }
    if (parsed && typeof parsed === "object") {
      if (
        parsed.format !== undefined &&
        parsed.format !== "personal-word-markdown-bundle"
      ) {
        throw new Error(
          `Unsupported manifest format '${String(parsed.format)}' (expected personal-word-markdown-bundle).`,
        );
      }
      if (parsed.version !== undefined && parsed.version !== 1) {
        throw new Error(
          `Unsupported manifest version ${String(parsed.version)} (this app reads version 1).`,
        );
      }
      if (typeof parsed.title === "string" && parsed.title.trim()) {
        manifestTitle = parsed.title.trim();
      }
      if (Array.isArray(parsed.assets)) manifestAssets = parsed.assets;
    }
  }

  const stagedAssets = new Map<AssetId, PendingAsset>();
  const assetRegex = /^assets\/([0-9a-f]{64})\.(png|jpe?g)$/i;

  for (const [entryPath, entry] of Object.entries(zip.files)) {
    checkAbortSignal(options?.signal);
    if (entry.dir) continue;
    if (!entryPath.startsWith("assets/")) continue;

    const match = entryPath.match(assetRegex);
    if (!match) {
      warnings.push(`Ignored unexpected file in assets directory: '${entryPath}'.`);
      continue;
    }

    const expectedSha = match[1].toLowerCase();
    const rawBytes = await entry.async("uint8array");

    const actualSha = await sha256Hex(rawBytes);
    if (actualSha !== expectedSha) {
      throw new Error(
        `Asset ${entryPath} SHA-256 mismatch (expected ${expectedSha}, got ${actualSha}).`,
      );
    }

    let meta: AssetMeta;
    try {
      meta = inspectImage(rawBytes);
    } catch (e) {
      throw new Error(
        `Asset ${entryPath} is not a valid image: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    const pendingAsset: PendingAsset = {
      id: actualSha,
      meta,
      bytes: rawBytes,
    };
    stagedAssets.set(actualSha, pendingAsset);
  }

  // Content-addressed assets/<sha>.<ext> stay the source of truth. A manifest
  // asset that is missing from the archive means a truncated or edited bundle
  // and is refused; stale id/size metadata is reported as a warning.
  for (const entry of manifestAssets) {
    const a = (entry ?? {}) as { id?: unknown; path?: unknown; byteLength?: unknown };
    const id = typeof a.id === "string" ? a.id.toLowerCase() : "";
    const pathHash =
      typeof a.path === "string" ? a.path.match(assetRegex)?.[1].toLowerCase() : undefined;
    if (!id || pathHash !== id) {
      // A tampered id must not hide an asset whose file is absent.
      if (pathHash && !stagedAssets.has(pathHash)) {
        throw new Error(
          `Manifest lists asset ${pathHash.slice(0, 12)} that is missing from the archive.`,
        );
      }
      warnings.push(
        `Manifest asset '${String(a.path)}' does not match its recorded id '${String(a.id)}'; the file hash was used.`,
      );
      continue;
    }
    const staged = stagedAssets.get(id);
    if (!staged) {
      throw new Error(
        `Manifest lists asset ${id.slice(0, 12)} that is missing from the archive.`,
      );
    }
    if (a.byteLength !== undefined && a.byteLength !== staged.bytes.byteLength) {
      warnings.push(
        `Manifest asset ${id.slice(0, 12)} byte length ${String(a.byteLength)} does not match the archive (${staged.bytes.byteLength}).`,
      );
    }
  }

  checkAbortSignal(options?.signal);

  const md = readScriptTags(new MarkdownIt({
    html: false,
    linkify: false,
    typographer: false,
  }));

  const preparedNotes = prepareMarkdownNotes(manuscriptText, md);

  const tokens = md.parse(preparedNotes.markdown, {});
  const document = readMarkdownTokens(tokens, (warning) => warnings.push(warning), (token) => bundlePicture(token, stagedAssets, warnings));

  const finishedNotes = preparedNotes.finish(document);
  const finalDoc = finishedNotes.document;
  finishedNotes.warnings.forEach((w) => warnings.push(w));

  let title = manifestTitle;
  if (!title) {
    const firstNode = finalDoc.content?.[0];
    if (firstNode?.type === "heading" && firstNode.attrs?.level === 1) {
      title = textOf(firstNode).trim();
    }
  }
  if (!title) {
    title = titleFromFilename(filename, /\.zip$/i);
  }

  const project = draftProject(title, finalDoc.content ?? [], finishedNotes.footnotes);
  validateProject(project);

  const counts = countBlocks([finalDoc]);
  const notes = project.research?.footnotes?.length ?? 0;

  const referencedAssetIds = collectAssetIds(finalDoc);
  const keptAssets = [...referencedAssetIds].flatMap((id) => stagedAssets.get(id) ?? []);

  for (const [id] of stagedAssets) {
    if (!referencedAssetIds.has(id)) {
      warnings.push(`Unreferenced asset ${id} in bundle was ignored.`);
    }
  }

  return {
    project,
    assets: keptAssets,
    warnings,
    counts: { ...counts, notes },
    format: "Markdown bundle",
    filename,
  };
}
