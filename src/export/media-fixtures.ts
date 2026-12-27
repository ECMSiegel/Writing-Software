import JSZip from "jszip";
import { createPendingAsset } from "../assets/assets";
import type { AssetId, PendingAsset } from "../assets/types";
import type { JSONContent } from "@tiptap/react";
import { newProject } from "../model";
import type { ExportProject } from "./document";

/** A real 1x1 red PNG (valid IDAT, so pdf-lib embedPng accepts it). */
export const tinyPng = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  ),
  (c) => c.charCodeAt(0),
);
/** Header-only JPEG (SOI, SOF0 1x1 with 3 components, EOI): enough for pdf-lib/docx, not a decodable picture. */
export const tinyJpeg = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, 0x01,
  0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00, 0xff, 0xd9,
]);

export const PNG_ID: AssetId = "a".repeat(64);
export const JPG_ID: AssetId = "b".repeat(64);

export function imageAssets(): Map<AssetId, PendingAsset> {
  return new Map<AssetId, PendingAsset>([
    [
      PNG_ID,
      {
        id: PNG_ID,
        bytes: tinyPng,
        meta: { mime: "image/png", byteLength: tinyPng.length, width: 2000, height: 1000 },
      },
    ],
    [
      JPG_ID,
      {
        id: JPG_ID,
        bytes: tinyJpeg,
        meta: { mime: "image/jpeg", byteLength: tinyJpeg.length, width: 2000, height: 1000 },
      },
    ],
  ]);
}

/** The two pictures as the assets a bundle test hands to the export. */
export async function bundleAssets() {
  const png = await createPendingAsset(tinyPng);
  const jpeg = await createPendingAsset(tinyJpeg);
  return { png, jpeg, assetsMap: new Map<AssetId, PendingAsset>([[png.id, png], [jpeg.id, jpeg]]) };
}

/** A zip of these files, as bytes. */
export function zipOf(files: Record<string, string | Uint8Array>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [name, data] of Object.entries(files)) zip.file(name, data);
  return zip.generateAsync({ type: "uint8array" });
}

export const text = (t: string): JSONContent => ({ type: "text", text: t });
export const para = (...content: JSONContent[]): JSONContent => ({
  type: "paragraph",
  content,
});
export const note = (id: string): JSONContent => ({
  type: "footnoteReference",
  attrs: { id },
});
/** A project of these blocks in its one section, with a note "n" for a mark to point at. */
export function project(...content: JSONContent[]): ExportProject {
  const made = newProject("Blocks");
  made.entries[0].content = { type: "doc", content };
  made.research = { sources: [], notes: [], footnotes: [{ id: "n", text: "A note." }] };
  return made;
}
export const image = (
  assetId: AssetId,
  extra: Record<string, unknown> = {},
): JSONContent => ({
  type: "image",
  attrs: { assetId, alt: "A red pixel", title: null, width: null, height: null, ...extra },
});
export const cell = (
  type: "tableHeader" | "tableCell",
  ...content: JSONContent[]
): JSONContent => ({ type, content });
export const table = (...rows: JSONContent[][]): JSONContent => ({
  type: "table",
  content: rows.map((cells) => ({ type: "tableRow", content: cells })),
});
