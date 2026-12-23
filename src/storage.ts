import { isTauri } from "@tauri-apps/api/core";
import {
  type Project,
  type Summary,
  type Version,
  TableShapeError,
  validateProject,
} from "./model";
import { repairProjectTables, sameProject, tableRepairNotice, TABLE_REPAIR_SNAPSHOT } from "./tableRepair";
import { type Change, discardJournal, headerOf } from "./save-queue";
import { type AssetMeta, type PendingAsset } from "./assets/types";
import { inspectImage, inspectPageCopy, verifyPendingAsset } from "./assets/assets";
import { projectAssetRefs } from "./assets/refs";
import { type PendingPdf, inspectPdf, verifyPendingPdf } from "./assets/pdf";
import type { LibraryState } from "./library/folders";
import { home } from "./storeHomes/home";
export let desktop = isTauri();
export function setDesktopForTesting(val: boolean) {
  desktop = val;
}
/** The browser preview's localStorage keys all start with this. */
export const prefix = "folio.preview.";
export async function requireBrowserAssets(project: Project): Promise<void> {
  const { images: imageIds, pageCopies: pageCopyIds } = projectAssetRefs(project);
  for (const id of imageIds) {
    const meta = await home().assetMeta(project.id, id);
    if (!meta)
      throw new Error(
        "An image in this edit is missing from the project's storage; nothing was saved. Your recovery journal has been kept.",
      );
    if (meta.mime === "text/html")
      throw new Error("A saved web page cannot be used as an image.");
    if (meta.mime === "application/pdf")
      throw new Error("Only PNG and JPEG images are supported");
  }
  for (const id of pageCopyIds) {
    const meta = await home().assetMeta(project.id, id);
    if (!meta)
      throw new Error(
        "A saved source page is missing from the project's storage; nothing was saved.",
      );
    if (meta.mime !== "text/html")
      throw new Error("A source page copy must be stored as HTML.");
  }
}
function requireSourcePageCopies(project: Project, assets: { id: string; meta: { mime: string } }[]): void {
  const { images, pageCopies } = projectAssetRefs(project);
  if ([...images].some((id) => pageCopies.has(id)))
    throw new Error("An asset cannot be both an image and a source snapshot.");
  for (const asset of assets) {
    if (asset.meta.mime === "text/html" && !pageCopies.has(asset.id))
      throw new Error("HTML assets can only be attached as a source page copy.");
  }
  for (const id of pageCopies) {
    const asset = assets.find((candidate) => candidate.id === id);
    if (asset && asset.meta.mime !== "text/html")
      throw new Error("A source page copy must be stored as HTML.");
  }
}
export type Listing = { projects: Summary[]; damaged: string[] };
export const storage = {
  async readLibrary(): Promise<unknown> {
    return home().readLibrary();
  },
  async writeLibrary(state: LibraryState): Promise<void> {
    return home().writeLibrary(state);
  },
  async list(): Promise<Listing> {
    return home().list();
  },
  async delete(id: string): Promise<void> {
    return home().delete(id);
  },
  async load(id: string): Promise<Project> {
    const p = await home().loadRaw(id);
    validateProject(p);
    return p;
  },
  /**
   * OW-2, OW-6. Reads a project for App's open and writes nothing (every other reader uses load and still refuses).
   * A stored copy refused only because a table's grid does not fit, and that the repair can fix, comes back as it is
   * stored with `refusal` set: App's open compares it with the recovery journal first (today's rules, at the stored
   * revision) and then hands the copy that won to `settle`. Any other refusal is thrown as today.
   */
  async open(id: string): Promise<{ project: Project; refusal?: unknown }> {
    const stored = await home().loadRaw(id);
    if (stored) home().adoptBase(id, stored.revision);
    const original = structuredClone(stored);
    try {
      validateProject(stored);
      return { project: stored };
    } catch (refusal) {
      if (!(refusal instanceof TableShapeError) || !original || !repairProjectTables(original)) throw refusal;
      return { project: original, refusal };
    }
  },
  /** OW-6: true when the table repair can fix this copy (the journal test while the stored copy is damaged). */
  repairable: (p: Project): boolean => !!repairProjectTables(p),
  /**
   * OW-6. `winner` is the copy that won (or that the writer kept) beside a `stored` copy `open` found damaged. Null when
   * it opens as it is: App then takes today's path. Otherwise it is repaired, the untouched stored copy is kept as
   * "Before repairing a table" (one an earlier opening kept is used again), read back and compared, the repaired copy
   * is saved as the winner's revision + 1 (so a journal left behind by a crash is older and passed over), and only then
   * is the recovery journal in `journal` removed. If any step fails, nothing more is written, the journal stays and
   * `refusal` (today's message) is thrown.
   */
  async settle(
    stored: Project,
    winner: Project,
    refusal: unknown,
    journal: Storage,
  ): Promise<{ project: Project; notice: string } | null> {
    try {
      validateProject(structuredClone(winner));
      return null;
    } catch {
      // repaired below, or refused
    }
    const repair = repairProjectTables(winner);
    if (!repair) throw refusal;
    const id = stored.id;
    try {
      // A snapshot an earlier opening kept of this same original is used again (its save may have failed).
      let kept: Project | undefined;
      for (const v of await this.versions(id, false)) {
        if (v.name !== TABLE_REPAIR_SNAPSHOT) continue;
        const candidate = await this.version(id, v.id, false);
        if (sameProject(candidate, stored)) {
          kept = candidate;
          break;
        }
        // OW-5: one kept of this same revision reads back differently; another would too, so keep no more.
        if (candidate.revision === stored.revision) throw refusal;
      }
      if (!kept) {
        const key = await home().snapshotStored(id, TABLE_REPAIR_SNAPSHOT, stored);
        kept = await this.version(id, key, false);
      }
      if (!sameProject(kept, stored)) throw refusal;
      const unchanged = new Map(stored.entries.map((e) => [e.id, JSON.stringify(e)]));
      const change: Change = {
        header: headerOf(repair.project),
        entries: repair.project.entries.filter((e) => unchanged.get(e.id) !== JSON.stringify(e)),
        baseRevision: stored.revision,
      };
      await this.save(change);
    } catch {
      throw refusal;
    }
    discardJournal(journal, id);
    return { project: repair.project, notice: tableRepairNotice(repair.sections, repair.tables) };
  },
  async save(change: Change): Promise<void> {
    return home().save(change);
  },
  /** Writes project.json and text copies now instead of waiting for the background pass. */
  async flushMirrors(id: string): Promise<void> {
    return home().flushMirrors(id);
  },
  async snapshot(id: string, name: string): Promise<string> {
    return home().snapshot(id, name);
  },
  async versions(id: string, history: boolean): Promise<Version[]> {
    return home().versions(id, history);
  },
  async version(id: string, key: string, history: boolean): Promise<Project> {
    return home().version(id, key, history);
  },
  async path(): Promise<string> {
    return home().path();
  },
  async stageAssets(
    projectId: string,
    assets: PendingAsset[],
  ): Promise<AssetMeta[]> {
    return home().stageAssets(projectId, assets) as Promise<AssetMeta[]>;
  },
  /** Stores inert HTML bytes for a source that is already in this project. */
  async stagePageCopy(projectId: string, sourceId: string, asset: PendingAsset): Promise<void> {
    if (!sourceId.trim() || asset.meta.mime !== "text/html")
      throw new Error("A source and a valid HTML page copy are required.");
    const project = await this.load(projectId);
    const source = project.research?.sources.find((item) => item.id === sourceId);
    if (!source?.url)
      throw new Error("That web source is no longer in this project.");
    await verifyPendingAsset(asset);
    await this.stageAssets(projectId, [asset]);
  },
  async readAsset(projectId: string, id: string): Promise<PendingAsset> {
    const found = await home().readAsset(projectId, id);
    if (!found) throw new Error("This image is not stored in the project.");
    if (found.recorded && found.meta.mime === "text/html")
      throw new Error("This saved source page is not an image.");
    const asset: PendingAsset = { id, meta: inspectImage(found.bytes), bytes: found.bytes };
    await verifyPendingAsset(asset);
    return asset;
  },
  /** Reads a source's saved HTML bytes; callers must display only extracted text. */
  async readPageCopy(projectId: string, sourceId: string, id: string): Promise<PendingAsset> {
    const project = await this.load(projectId);
    const source = project.research?.sources.find((item) => item.id === sourceId);
    if (source?.snapshot?.assetId !== id)
      throw new Error("This page copy is not attached to that source.");
    const found = await home().readAsset(projectId, id);
    if (!found || (found.recorded && found.meta.mime !== "text/html"))
      throw new Error("This source page copy is not stored in the project.");
    const asset: PendingAsset = { id, meta: inspectPageCopy(found.bytes), bytes: found.bytes };
    await verifyPendingAsset(asset);
    return asset;
  },
  /** Stores a source PDF through the image asset path (desktop: stage_assets). */
  async stagePdf(projectId: string, pdf: PendingPdf): Promise<void> {
    await verifyPendingPdf(pdf);
    await home().stageAssets(projectId, [pdf]);
  },
  async readPdf(projectId: string, id: string): Promise<PendingPdf> {
    const found = await home().readAsset(projectId, id, "pdf");
    if (!found) throw new Error("This PDF is not stored in this project.");
    const pdf: PendingPdf = { id, meta: inspectPdf(found.bytes), bytes: found.bytes };
    await verifyPendingPdf(pdf);
    return pdf;
  },
  async createProjectWithAssets(
    project: Project,
    assets: (PendingAsset | PendingPdf)[],
  ): Promise<void> {
    validateProject(project);
    requireSourcePageCopies(project, assets);
    return home().createProject(project, assets);
  },
};
