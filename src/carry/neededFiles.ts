import { bundleAssetRefs } from "../assets/refs";
import type { AssetId } from "../assets/types";
import type { CompleteBundle } from "../storeHomes/types";

/**
 * The files a complete project does not bring and cannot be written without: all that it and its versions use, but
 * for a PDF or a saved page its source lacked. A picture may never be missing. Rust's `import_complete` has the same
 * rule.
 */
export function neededFiles({ project, versions, files, allowedMissing }: CompleteBundle): AssetId[] {
  const { images, pageCopies, pdfs } = bundleAssetRefs(project, versions.map((v) => v.project));
  const spared = new Set(allowedMissing.filter((id) => !images.has(id)));
  const brought = new Set(files.map((f) => f.id));
  return [...new Set([...images, ...pageCopies, ...pdfs.keys()])].filter((id) => !brought.has(id) && !spared.has(id));
}

export const lacking = (ids: AssetId[]): string => {
  const count = ids.length === 1 ? "1 file it needs" : `${ids.length} files it needs`;
  return `This file is missing ${count}, so nothing was imported: ${ids.map((id) => id.slice(0, 8)).sort().join(", ")}.`;
};
