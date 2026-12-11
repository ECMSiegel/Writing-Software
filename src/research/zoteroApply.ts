import type { ResearchData } from "./types";
import type { ZoteroImportResult } from "./zotero";

/**
 * What a confirmed Zotero refresh changes besides the sources the writer picked:
 * the library version, and a "No longer in Zotero" flag on sources Zotero stopped
 * listing (removed when it lists them again). Nothing is ever deleted.
 */
export function applyZoteroOutcome(
  research: ResearchData,
  zotero: NonNullable<ZoteroImportResult["zotero"]>,
): ResearchData {
  if (zotero.mode === "unchanged") return research;
  const removed = new Set(zotero.removedSourceIds);
  const back = new Set(zotero.backSourceIds);
  const sources = research.sources.map((source) => {
    if (removed.has(source.id)) return source.notInZotero ? source : { ...source, notInZotero: true };
    if (back.has(source.id) && source.notInZotero) {
      const { notInZotero: _flag, ...rest } = source;
      return rest;
    }
    return source;
  });
  return {
    ...research,
    sources,
    ...(zotero.version !== undefined ? { zoteroVersion: zotero.version } : {}),
  };
}
