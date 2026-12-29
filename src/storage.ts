import { isTauri } from "@tauri-apps/api/core";
import {
  type Project,
  type Summary,
  type Version,
  TableShapeError,
  validateProject,
} from "./model";
import { repairProjectTables, tableRepairNotice, TABLE_REPAIR_SNAPSHOT } from "./tableRepair";
import { sameJson } from "./undo/patch";
import { type Change, headerOf, sameStored } from "./save-queue";
import {
  clearJournalIfUnchanged,
  collectJournal,
  holdInJournal,
  JournalChanged,
  NoRoomToHold,
  ReadBackMismatch,
  strayEntries,
} from "./recoveryCopy";
import { type AssetMeta, type PendingAsset } from "./assets/types";
import { inspectImage, inspectPageCopy, verifyPendingAsset } from "./assets/assets";
import { projectAssetRefs } from "./assets/refs";
import { type PendingPdf, inspectPdf, verifyPendingPdf } from "./assets/pdf";
import type { LibraryState } from "./library/folders";
import { home } from "./storeHomes/home";
import type { CompleteBundle, RecoveryCopy } from "./storeHomes/types";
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
/** Reads a project the way an opening does. On the Mac that is more than a plain read; elsewhere it is one. */
function readToOpen(id: string): Promise<Project | null> {
  const at = home();
  return at.loadToOpen ? at.loadToOpen(id) : at.loadRaw(id);
}
/** The entries of `project` that differ from the ones in `stored`. */
function changedEntries(project: Project, stored: Project): Project["entries"] {
  const unchanged = new Map(stored.entries.map((e) => [e.id, JSON.stringify(e)]));
  return project.entries.filter((e) => unchanged.get(e.id) !== JSON.stringify(e));
}
/** Reads the stored project again and answers it, only if it is `sent` whole (`sent` has passed validation). */
async function readBack(sent: Project): Promise<Project> {
  let stored: Project | null;
  try {
    stored = await home().loadRaw(sent.id);
    // As every open does: it cleans unsafe font values, so a section nobody touched does not read as changed.
    validateProject(stored);
  } catch (cause) {
    throw new ReadBackMismatch({ cause });
  }
  if (!sameStored(sent, stored)) throw new ReadBackMismatch();
  return stored;
}
export type Listing = { projects: Summary[]; damaged: string[] };
export const storage = {
  async readLibrary(): Promise<unknown> {
    return home().readLibrary();
  },
  keepLibrary(state: LibraryState): void {
    home().keepLibrary?.(state);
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
    const p = await readToOpen(id);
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
    if (import.meta.env.VITE_FOLIO_HOME === "web") await home().beforeOpen?.(id);
    const stored = await readToOpen(id);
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
   * "Before repairing a table" (one an earlier opening kept is used again), read back and compared; the recovery
   * journal in `journal` is kept as a recovery copy and then made to hold the repaired copy, which is saved as the
   * winner's revision + 1 and read back whole; only then is the journal removed, and only if nothing changed it.
   * `seen` is the journal a dialog showed, which its caller has already kept (null: there was none); leave it out when
   * nobody was asked. If any step fails, nothing more is written and nothing is removed. A failed snapshot or save
   * throws `refusal` (today's message), with the journal as it was; the other steps throw what went wrong.
   * A repaired copy the web view's storage has no room for is saved all the same, or its project would never open
   * again: until it is read back it is then in the store alone, and the journal stays as it was.
   */
  async settle(
    stored: Project,
    winner: Project,
    refusal: unknown,
    journal: Storage,
    seen?: RecoveryCopy | null,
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
    // Entries an old crash left without a header are cleared with the journal, so they count as one nobody has kept.
    const own = (seen === undefined ? collectJournal(journal, id) : seen) ?? strayEntries(journal, id);
    try {
      // A snapshot an earlier opening kept of this same original is used again (its save may have failed).
      let kept: Project | undefined;
      for (const v of await this.versions(id, false)) {
        if (v.name !== TABLE_REPAIR_SNAPSHOT) continue;
        const candidate = await this.version(id, v.id, false);
        if (sameJson(candidate, stored)) {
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
      if (!sameJson(kept, stored)) throw refusal;
    } catch {
      throw refusal;
    }
    if (own && own !== seen) await this.keepRecoveryCopy(own);
    let hold: ReturnType<typeof holdInJournal> | null = null;
    try {
      hold = holdInJournal(journal, own, repair.project);
    } catch (e) {
      if (!(e instanceof NoRoomToHold)) throw e;
    }
    try {
      await this.save({
        header: headerOf(repair.project),
        entries: changedEntries(repair.project, stored),
        baseRevision: stored.revision,
      });
    } catch {
      hold?.putBack();
      throw refusal;
    }
    await readBack(repair.project);
    const left = hold?.held ?? own;
    const cleared = left
      ? clearJournalIfUnchanged(journal, left)
      : !(collectJournal(journal, id) ?? strayEntries(journal, id));
    if (!cleared) throw new JournalChanged();
    return { project: repair.project, notice: tableRepairNotice(repair.sections, repair.tables) };
  },
  /**
   * Writes the copy the writer chose over the `saved` one, as its next revision, and answers it as the store gives it
   * back. A refused or failed save throws as it is; ReadBackMismatch means something else is stored now.
   */
  async commitWinner(saved: Project, winner: Project): Promise<Project> {
    if (winner.id !== saved.id || winner.revision !== saved.revision + 1)
      throw new Error("The chosen copy does not follow the saved one; nothing was saved.");
    const whole = structuredClone(winner);
    validateProject(whole);
    await this.save({
      header: headerOf(winner),
      entries: changedEntries(winner, saved),
      baseRevision: saved.revision,
    });
    return readBack(whole);
  },
  async save(change: Change): Promise<void> {
    return home().save(change);
  },
  /** Writes project.json and text copies now instead of waiting for the background pass. Without an id: of every project. */
  async flushMirrors(id?: string): Promise<void> {
    return home().flushMirrors(id);
  },
  /** Keeps a recovery copy, read back and compared, and answers where it is. It removes nothing. */
  async keepRecoveryCopy(copy: RecoveryCopy): Promise<string> {
    return home().keepRecoveryCopy(copy);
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
  // ---- import-complete: a complete project file, written in one piece; the home checks it ----
  async importComplete(bundle: CompleteBundle): Promise<{ revision: number }> {
    return home().importComplete(bundle);
  },
};
