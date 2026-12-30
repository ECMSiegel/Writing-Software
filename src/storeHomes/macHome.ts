import { invoke } from "@tauri-apps/api/core";
import type { Project } from "../model";
import type { Listing } from "../storage";
import { type Change, headerOf } from "../save-queue";
import type { AssetMeta, PendingAsset } from "../assets/types";
import { inspectImage, inspectPageCopy, toBase64 } from "../assets/assets";
import { type PendingPdf, inspectPdf } from "../assets/pdf";
import type { CompleteBundle, StoreHome, StoredMeta } from "./types";

const upload = (a: PendingAsset | PendingPdf) => ({ id: a.id, meta: a.meta, data: toBase64(a.bytes) });

function kindOf(bytes: Uint8Array): StoredMeta {
  for (const inspect of [inspectImage, inspectPdf]) {
    try {
      return inspect(bytes);
    } catch {
      // not this kind
    }
  }
  return inspectPageCopy(bytes);
}

/**
 * A complete project as the one run of bytes `import_complete` reads: the length of a list (four bytes, little end
 * first), the list in JSON, then the files it names end to end. As base64 inside the JSON a large project would take
 * a gigabyte on the way.
 */
export function importBody({ mode, project, versions, files, allowedMissing }: CompleteBundle): Uint8Array {
  const change: Change = { header: headerOf(project), entries: project.entries, baseRevision: null };
  const list = new TextEncoder().encode(JSON.stringify(
    { mode, change, versions, assets: files.map(({ id, meta }) => ({ id, meta })), allowedMissing }));
  const body = new Uint8Array(files.reduce((size, file) => size + file.bytes.length, 4 + list.length));
  new DataView(body.buffer).setUint32(0, list.length, true);
  body.set(list, 4);
  let at = 4 + list.length;
  for (const { bytes } of files) {
    body.set(bytes, at);
    at += bytes.length;
  }
  return body;
}

let listed: Promise<unknown> = Promise.resolve();

/** The Mac app: every member is a command of the Rust store. */
export const macHome: StoreHome = {
  kind: "mac",
  async readLibrary() {
    const data = await invoke<string | null>("read_library");
    return data === null ? null : JSON.parse(data);
  },
  async writeLibrary(state) {
    return invoke("write_library", { data: JSON.stringify(state) });
  },
  // One at a time: an older list never arrives after a newer one.
  async list() {
    const list = listed.then(() => invoke<Listing>("list_projects"));
    listed = list.catch(() => {});
    return list;
  },
  async loadRaw(id) {
    return invoke<Project | null>("read_project", { id });
  },
  async loadToOpen(id) {
    return invoke<Project>("load_project", { id });
  },
  async rawProject(id) {
    return invoke("load_project", { id });
  },
  // The Rust store checks the base itself, and there is one window.
  adoptBase() {},
  async save(change) {
    return invoke("save_changes", { change });
  },
  async delete(id) {
    return invoke("delete_project", { id });
  },
  async snapshot(id, name) {
    return invoke("create_snapshot", { id, name });
  },
  async snapshotStored(id, name) {
    return invoke("create_snapshot", { id, name });
  },
  async versions(id, history) {
    return invoke("list_versions", { id, history });
  },
  async version(id, key, history) {
    return invoke("load_version", { id, key, history });
  },
  async path() {
    return invoke("storage_path");
  },
  async flushMirrors(id) {
    return invoke("flush_mirrors", { id });
  },
  async stageAssets(projectId, assets) {
    return invoke<AssetMeta[]>("stage_assets", { projectId, assets: assets.map(upload) });
  },
  async readAsset(projectId, id) {
    const buf = await invoke<ArrayBuffer | Uint8Array>("read_asset", { projectId, assetId: id });
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    return {
      bytes,
      // Read only when asked for: storage.ts checks the bytes itself and words its own complaint.
      get meta() {
        return kindOf(bytes);
      },
    };
  },
  async assetMeta(projectId, id) {
    return (await this.readAsset(projectId, id))?.meta ?? null;
  },
  async createProject(project, assets) {
    const change: Change = { header: headerOf(project), entries: project.entries, baseRevision: null };
    return invoke("create_project_with_assets", { change, assets: assets.map(upload) });
  },
  async importComplete(bundle) {
    await invoke("import_complete", importBody(bundle));
    return { revision: bundle.project.revision };
  },
  async keepRecoveryCopy(copy) {
    return invoke<string>("keep_recovery_copy", { id: copy.projectId, copy: JSON.stringify(copy) });
  },
  /** Sets aside, then records the deletion date; false when only the date could not be written. */
  async setAside(id) {
    await this.delete(id);
    try {
      await invoke("trash_mark", { id });
      return true;
    } catch {
      // The set-aside already succeeded. Older folders use their modified time as a fallback.
      return false;
    }
  },
  async listAside() {
    return invoke("list_trash");
  },
  async restoreAside(id) {
    return invoke("restore_project", { id });
  },
  async purgeAside(id) {
    return invoke("trash_now", { id });
  },
  async sweepAside(days) {
    return invoke<number>("sweep_trash", { days });
  },
};
