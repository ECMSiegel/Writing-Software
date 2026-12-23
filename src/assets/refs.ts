/**
 * The one list of the files a project uses: pictures in any entry, saved source pages, and the PDFs of sources
 * and of Research. It is what a copy of the project must carry, never what may be deleted: a project's store can
 * hold more (a file staged before its edit landed, one only the automatic history still uses, a PDF taken off).
 * A new field that names a stored file must be added here and to `used_assets` in src-tauri/src/store.rs.
 */
import type { Project } from "../model";
import { collectAssetIds, collectPageCopyAssetIds } from "./assets";
import type { AssetId } from "./types";

type AssetRefs = {
  images: Set<AssetId>;
  pageCopies: Set<AssetId>;
  /** Each PDF's id and file name. */
  pdfs: Map<AssetId, string>;
};

export function projectAssetRefs(p: Project): AssetRefs {
  const pdfs = new Map<AssetId, string>();
  for (const source of p.research?.sources ?? [])
    if (source?.pdf?.assetId) pdfs.set(source.pdf.assetId, source.pdf.name);
  for (const pdf of p.research?.pdfs ?? []) pdfs.set(pdf.assetId, pdf.name);
  return { images: collectAssetIds(p), pageCopies: collectPageCopyAssetIds(p), pdfs };
}

/**
 * The files used by the project and by every named version together. A version never renames a PDF already
 * listed. `clash` names each id used as more than one kind.
 */
export function bundleAssetRefs(project: Project, versions: Project[]): AssetRefs & { clash: AssetId[] } {
  const images = new Set<AssetId>();
  const pageCopies = new Set<AssetId>();
  const pdfs = new Map<AssetId, string>();
  for (const each of [project, ...versions]) {
    const refs = projectAssetRefs(each);
    for (const id of refs.images) images.add(id);
    for (const id of refs.pageCopies) pageCopies.add(id);
    for (const [id, name] of refs.pdfs) if (!pdfs.has(id)) pdfs.set(id, name);
  }
  const clash = new Set([
    ...[...images].filter((id) => pageCopies.has(id) || pdfs.has(id)),
    ...[...pageCopies].filter((id) => pdfs.has(id)),
  ]);
  return { images, pageCopies, pdfs, clash: [...clash] };
}
