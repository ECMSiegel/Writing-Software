import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  type Project,
  type Summary,
  type Version,
  TableShapeError,
  validateProject,
} from "./model";
import { repairProjectTables, sameProject, tableRepairNotice, TABLE_REPAIR_SNAPSHOT } from "./tableRepair";
import { type Change, discardJournal, headerOf } from "./save-queue";
import { projectCounts } from "./projectCounts";
import { type AssetMeta, type PendingAsset } from "./assets/types";
import {
  browserAssetStore,
  collectAssetIds,
  collectPageCopyAssetIds,
  inspectImage,
  inspectPageCopy,
  isAssetId,
  toBase64,
  verifyPendingAsset,
} from "./assets/assets";
import { type PendingPdf, inspectPdf, verifyPendingPdf } from "./assets/pdf";
import type { LibraryState } from "./library/folders";
export let desktop = isTauri();
export function setDesktopForTesting(val: boolean) {
  desktop = val;
}
const prefix = "folio.preview.";
function read<T>(key: string, fallback: T): T {
  const data = localStorage.getItem(prefix + key);
  return data ? (JSON.parse(data) as T) : fallback;
}
function write(key: string, value: unknown) {
  localStorage.setItem(prefix + key, JSON.stringify(value));
}
async function requireBrowserAssets(project: Project): Promise<void> {
  const imageIds = collectAssetIds(project);
  const pageCopyIds = collectPageCopyAssetIds(project);
  for (const id of imageIds) {
    const asset = await browserAssetStore.get(project.id, id);
    if (!asset)
      throw new Error(
        "An image in this edit is missing from the project's storage; nothing was saved. Your recovery journal has been kept.",
      );
    if (asset.meta.mime === "text/html")
      throw new Error("A saved web page cannot be used as an image.");
  }
  for (const id of pageCopyIds) {
    const asset = await browserAssetStore.get(project.id, id);
    if (!asset)
      throw new Error(
        "A saved source page is missing from the project's storage; nothing was saved.",
      );
    if (asset.meta.mime !== "text/html")
      throw new Error("A source page copy must be stored as HTML.");
  }
}
function requireSourcePageCopies(project: Project, assets: { id: string; meta: { mime: string } }[]): void {
  const images = collectAssetIds(project);
  const pageCopies = collectPageCopyAssetIds(project);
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
    if (!desktop) return read<unknown | null>("library", null);
    const data = await invoke<string | null>("read_library");
    return data === null ? null : JSON.parse(data);
  },
  async writeLibrary(state: LibraryState): Promise<void> {
    if (desktop) return invoke("write_library", { data: JSON.stringify(state) });
    write("library", state);
  },
  async list(): Promise<Listing> {
    if (desktop) return invoke("list_projects");
    const projects = Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix + "project."))
      .map((k) => JSON.parse(localStorage.getItem(k)!) as Project)
      .map((project) => ({
        id: project.id,
        title: project.title,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        ...projectCounts(project),
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { projects, damaged: [] };
  },
  async delete(id: string): Promise<void> {
    if (desktop) return invoke("delete_project", { id });
    for (const k of ["project.", "history.", "snapshots."])
      localStorage.removeItem(prefix + k + id);
  },
  async load(id: string): Promise<Project> {
    const p = desktop
      ? await invoke<Project>("load_project", { id })
      : read<Project | null>("project." + id, null);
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
    const stored = desktop
      ? await invoke<Project>("load_project", { id })
      : read<Project | null>("project." + id, null);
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
        let key: string = crypto.randomUUID();
        if (desktop) key = await invoke<string>("create_snapshot", { id, name: TABLE_REPAIR_SNAPSHOT });
        else
          write("snapshots." + id, [
            { id: key, name: TABLE_REPAIR_SNAPSHOT, createdAt: new Date().toISOString(), project: stored },
            ...read<(Version & { project: Project })[]>("snapshots." + id, []),
          ]);
        kept = await this.version(id, key, false);
      }
      if (!sameProject(kept, stored)) throw refusal;
      const unchanged = new Map(stored.entries.map((e) => [e.id, JSON.stringify(e)]));
      const change: Change = {
        header: headerOf(repair.project),
        entries: repair.project.entries.filter((e) => unchanged.get(e.id) !== JSON.stringify(e)),
        baseRevision: stored.revision,
      };
      if (desktop) await invoke("save_changes", { change });
      else await this.save(change);
    } catch {
      throw refusal;
    }
    discardJournal(journal, id);
    return { project: repair.project, notice: tableRepairNotice(repair.sections, repair.tables) };
  },
  async save(change: Change): Promise<void> {
    if (desktop) return invoke("save_changes", { change });
    const { header, entries } = change;
    // Browser preview keeps one whole-project blob; only the desktop app stores entries separately.
    const old = read<Project | null>("project." + header.id, null);
    const byId = new Map(old?.entries.map((e) => [e.id, e]));
    for (const e of entries) byId.set(e.id, e);
    const { entryIds, ...rest } = header;
    const project = { ...rest, entries: entryIds.map((id) => byId.get(id)!) };
    validateProject(project);
    if (
      old &&
      (old.revision > project.revision ||
        (old.revision === project.revision &&
          JSON.stringify(old) !== JSON.stringify(project)))
    )
      throw new Error("Conflicting revision. Recovery journal retained.");
    await requireBrowserAssets(project);
    if (old && old.revision < project.revision) {
      const history = read<Project[]>("history." + project.id, []);
      write("history." + project.id, [old, ...history].slice(0, 100));
    }
    write("project." + project.id, project);
  },
  /** Writes project.json and text copies now instead of waiting for the background pass. */
  async flushMirrors(id: string): Promise<void> {
    if (desktop) return invoke("flush_mirrors", { id });
  },
  async snapshot(id: string, name: string): Promise<string> {
    if (desktop) return invoke("create_snapshot", { id, name });
    const key = crypto.randomUUID();
    const p = await this.load(id);
    const versions = read<(Version & { project: Project })[]>(
      "snapshots." + id,
      [],
    );
    write("snapshots." + id, [
      { id: key, name, createdAt: new Date().toISOString(), project: p },
      ...versions,
    ]);
    return key;
  },
  async versions(id: string, history: boolean): Promise<Version[]> {
    if (desktop) return invoke("list_versions", { id, history });
    if (history)
      return read<Project[]>("history." + id, []).map((p) => ({
        id: String(p.revision),
        name: "Automatic recovery",
        createdAt: p.updatedAt,
      }));
    return read<Version[]>("snapshots." + id, []);
  },
  async version(id: string, key: string, history: boolean): Promise<Project> {
    if (desktop) return invoke("load_version", { id, key, history });
    const p = history
      ? read<Project[]>("history." + id, []).find(
          (p) => String(p.revision) === key,
        )
      : read<(Version & { project: Project })[]>("snapshots." + id, []).find(
          (v) => v.id === key,
        )?.project;
    if (!p) throw new Error("Version not found");
    return p;
  },
  async path(): Promise<string> {
    return desktop
      ? invoke("storage_path")
      : "Browser preview storage -- use the desktop app for SQLite and portable files.";
  },
  async stageAssets(
    projectId: string,
    assets: PendingAsset[],
  ): Promise<AssetMeta[]> {
    if (desktop) {
      const uploads = assets.map((a) => ({
        id: a.id,
        meta: a.meta,
        data: toBase64(a.bytes),
      }));
      return invoke<AssetMeta[]>("stage_assets", {
        projectId,
        assets: uploads,
      });
    }
    for (const asset of assets) {
      await browserAssetStore.put(projectId, asset);
    }
    return assets.map((a) => a.meta);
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
    if (desktop) {
      const buf = await invoke<ArrayBuffer | Uint8Array>("read_asset", {
        projectId,
        assetId: id,
      });
      const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      const meta = inspectImage(bytes);
      const asset: PendingAsset = { id, meta, bytes };
      await verifyPendingAsset(asset);
      return asset;
    }
    if (!isAssetId(id)) {
      throw new Error("Invalid image identifier");
    }
    const asset = await browserAssetStore.get(projectId, id);
    if (!asset) {
      throw new Error("This image is not stored in the project.");
    }
    if (asset.meta.mime === "text/html")
      throw new Error("This saved source page is not an image.");
    return asset;
  },
  /** Reads a source's saved HTML bytes; callers must display only extracted text. */
  async readPageCopy(projectId: string, sourceId: string, id: string): Promise<PendingAsset> {
    const project = await this.load(projectId);
    const source = project.research?.sources.find((item) => item.id === sourceId);
    if (source?.snapshot?.assetId !== id)
      throw new Error("This page copy is not attached to that source.");
    if (desktop) {
      const buf = await invoke<ArrayBuffer | Uint8Array>("read_asset", {
        projectId,
        assetId: id,
      });
      const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      const meta = inspectPageCopy(bytes);
      const asset: PendingAsset = { id, meta, bytes };
      await verifyPendingAsset(asset);
      return asset;
    }
    if (!isAssetId(id)) throw new Error("Invalid source page identifier");
    const asset = await browserAssetStore.get(projectId, id);
    if (!asset || asset.meta.mime !== "text/html")
      throw new Error("This source page copy is not stored in the project.");
    return asset;
  },
  /** Stores a source PDF through the image asset path (desktop: stage_assets). */
  async stagePdf(projectId: string, pdf: PendingPdf): Promise<void> {
    await verifyPendingPdf(pdf);
    if (desktop) {
      await invoke("stage_assets", {
        projectId,
        assets: [{ id: pdf.id, meta: pdf.meta, data: toBase64(pdf.bytes) }],
      });
      return;
    }
    await browserAssetStore.putPdf(projectId, pdf);
  },
  async readPdf(projectId: string, id: string): Promise<PendingPdf> {
    if (desktop) {
      const buf = await invoke<ArrayBuffer | Uint8Array>("read_asset", {
        projectId,
        assetId: id,
      });
      const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      const pdf: PendingPdf = { id, meta: inspectPdf(bytes), bytes };
      await verifyPendingPdf(pdf);
      return pdf;
    }
    if (!isAssetId(id)) {
      throw new Error("Invalid image identifier");
    }
    const pdf = await browserAssetStore.getPdf(projectId, id);
    if (!pdf) {
      throw new Error("This PDF is not stored in this project.");
    }
    return pdf;
  },
  async createProjectWithAssets(
    project: Project,
    assets: (PendingAsset | PendingPdf)[],
  ): Promise<void> {
    validateProject(project);
    requireSourcePageCopies(project, assets);
    if (desktop) {
      const change: Change = {
        header: headerOf(project),
        entries: project.entries,
        baseRevision: null,
      };
      const uploads = assets.map((a) => ({
        id: a.id,
        meta: a.meta,
        data: toBase64(a.bytes),
      }));
      return invoke("create_project_with_assets", {
        change,
        assets: uploads,
      });
    }
    const existing = read<Project | null>("project." + project.id, null);
    if (existing) {
      throw new Error(
        "A project with this identity already exists; nothing was replaced.",
      );
    }
    for (const asset of assets) {
      if (asset.meta.mime === "application/pdf")
        await browserAssetStore.putPdf(project.id, asset as PendingPdf);
      else await browserAssetStore.put(project.id, asset as PendingAsset);
    }
    await requireBrowserAssets(project);
    write("project." + project.id, project);
  },
};
