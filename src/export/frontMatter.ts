import type { AssetId, PendingAsset } from "../assets/types";
import { documentBlocks, type ExportProject } from "./document";
import { pageNumberingOf } from "./pageLabel";

/**
 * How many blocks come before the section where the body starts (the "Body starts at" setting), or 0 when the
 * setting is unset, names a section that is gone, or names the first section. The blocks of the sections before
 * it are exactly the front of the full document, so the count comes from building just those sections.
 */
export function frontMatterBlockCount(
  project: ExportProject,
  assets: Map<AssetId, PendingAsset> = new Map(),
): number {
  const { frontMatterEnd } = pageNumberingOf(project);
  if (!frontMatterEnd) return 0;
  const sectionIds = project.order.filter((id) => project.entries.some((e) => e.id === id && e.kind === "section"));
  const at = sectionIds.indexOf(frontMatterEnd);
  if (at <= 0) return 0;
  const keep = new Set(sectionIds.slice(0, at));
  const front = documentBlocks({ ...project, order: project.order.filter((id) => keep.has(id)) }, assets);
  return front.blocks.length;
}
