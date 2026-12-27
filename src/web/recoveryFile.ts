import JSZip from "jszip";
import { sha256Hex } from "../assets/assets";
import { EXTENSIONS } from "../carry/pack";
import { home } from "../storeHomes/home";
import type { RecoveryCopy } from "../storeHomes/types";

const NAME = "Writing Software recovery copies";

/** The name of each stored file that a text tells one for: a PDF's. Damaged text tells none. */
function namesIn(text: string, names: Map<string, string>): void {
  try {
    JSON.parse(text, (_key, value) => {
      if (typeof value?.assetId === "string" && typeof value.name === "string") names.set(value.assetId, value.name);
      return value;
    });
  } catch {
    // its files are still found, and called by their numbers
  }
}

/**
 * One file with every recovery copy, and with the pictures and PDFs they name: a copy may be all that still names
 * one, so no project's own file has it. `missing` is what this browser cannot read.
 */
export async function recoveryFile(copies: RecoveryCopy[]): Promise<{
  file: { name: string; data: string | Uint8Array; type: string };
  missing: string[];
}> {
  const json = JSON.stringify(copies);
  const zip = new JSZip();
  const names = new Map<string, string>();
  const found = new Set<string>();
  const lost = new Set<string>();
  for (const { projectId, header, entries } of copies)
    for (const text of [header, ...Object.values(entries)]) {
      namesIn(text, names);
      // By the text and not by its shape: a copy may be cut short.
      for (const [, id] of text.matchAll(/"assetId":\s*"([0-9a-f]{64})"/g)) {
        if (found.has(id)) continue;
        const stored = await home().readAsset(projectId, id).catch(() => null);
        if (!stored || (await sha256Hex(stored.bytes)) !== id) {
          lost.add(id);
          continue;
        }
        found.add(id);
        zip.file(`files/${id}.${EXTENSIONS[stored.meta.mime]}`, stored.bytes, { createFolders: false });
      }
    }
  const missing = [...lost].filter((id) => !found.has(id)).map((id) => names.get(id) ?? `file ${id.slice(0, 8)}`);
  if (!found.size) return { file: { name: `${NAME}.json`, data: json, type: "application/json" }, missing };
  zip.file("recovery copies.json", json, { compression: "DEFLATE" });
  return { file: { name: `${NAME}.zip`, data: await zip.generateAsync({ type: "uint8array" }), type: "application/zip" }, missing };
}
