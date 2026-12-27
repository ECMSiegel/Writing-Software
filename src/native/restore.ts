import { invoke } from "@tauri-apps/api/core";
import { inspectImage, inspectPageCopy, verifyPendingAsset } from "../assets/assets";
import { inspectPdf, verifyPendingPdf, type PendingPdf } from "../assets/pdf";
import { projectAssetRefs } from "../assets/refs";
import type { PendingAsset } from "../assets/types";
import type { Project } from "../model";
import { recoveredProject } from "../organization/duplicate";
import { readProjectArchive } from "../projectArchive";
import { desktop, storage } from "../storage";

/** Sent by the Restore action to open the overlay that runs a restore. */
export const RESTORE_BACKUP_EVENT = "personal-word:restore-backup";

/** A restore that failed, with why as its detail. Settings > Storage says it itself and cancels the event; else a
 *  notice does, which would wait until Settings is closed. */
export const RESTORE_FAILED_EVENT = "personal-word:restore-failed";

/** What the app can read from a dated backup folder (native `read_backup`). */
export type BackupContents = { projectJson: string; files: { name: string; byteLength: number }[] };

/** The native reads and the two storage writes, injectable so the tests can fake them. */
export type RestoreIo = {
  readBackup: (folder: string) => Promise<BackupContents>;
  readBackupFile: (folder: string, name: string) => Promise<Uint8Array>;
  createProjectWithAssets: (project: Project, assets: PendingAsset[]) => Promise<void>;
  stagePdf: (projectId: string, pdf: PendingPdf) => Promise<void>;
};

const realRestoreIo: RestoreIo = {
  readBackup: (folder) => invoke<BackupContents>("read_backup", { folder }),
  readBackupFile: async (folder, name) => {
    const bytes = await invoke<ArrayBuffer | Uint8Array>("read_backup_file", { folder, name });
    return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  },
  createProjectWithAssets: (project, assets) => storage.createProjectWithAssets(project, assets),
  stagePdf: (projectId, pdf) => storage.stagePdf(projectId, pdf),
};

const IMAGE_TYPES = ["png", "jpg"];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Builds a NEW project (new ids, "(recovered)" after the title) from a backup folder and
 * brings the project's pictures, saved pages and PDFs back with it. Nothing existing is
 * touched, and everything the backup holds is read and checked before the project is
 * created, so a refused restore leaves nothing behind. Once it is created nothing throws:
 * `unattached` names the PDFs that could not be put with it.
 */
export async function restoreFromBackup(
  folder: string,
  io?: RestoreIo,
): Promise<{ id: string; title: string; missingPdfs: number; unattached: string[] }> {
  if (!io && !desktop) throw new Error("Restore needs the Mac app.");
  const use = io ?? realRestoreIo;

  const contents = await use.readBackup(folder);
  const project = recoveredProject((await readProjectArchive(contents.projectJson)).project);

  // Backup files by the id in their name; a file that does not look like an attachment is ignored.
  const held = new Set(contents.files.map((file) => file.name));
  const fileFor = (id: string, kinds: string[]) => kinds.map((kind) => `${id}.${kind}`).find((name) => held.has(name));

  // Only what the project names is read; every other file in the backup is left alone.
  const refs = projectAssetRefs(project);
  const images = [...refs.images];
  const pageCopies = [...refs.pageCopies];
  const pdfNames = refs.pdfs;

  const lacking =
    images.filter((id) => !fileFor(id, IMAGE_TYPES)).length + pageCopies.filter((id) => !fileFor(id, ["html"])).length;
  if (lacking)
    throw new Error(`This backup is missing ${plural(lacking, "picture")}, so it cannot be restored. Nothing was created.`);

  const refused = (name: string, error: unknown) =>
    new Error(
      `The backup file ${name.slice(0, 8)}... is damaged (${error instanceof Error ? error.message : String(error)}), so it cannot be restored. Nothing was created.`,
    );
  const read = async (name: string, make: (bytes: Uint8Array) => PendingAsset | PendingPdf) => {
    const bytes = await use.readBackupFile(folder, name);
    try {
      const item = make(bytes);
      if (item.meta.mime === "application/pdf") await verifyPendingPdf(item as PendingPdf);
      else await verifyPendingAsset(item as PendingAsset);
      return item;
    } catch (error) {
      throw refused(name, error);
    }
  };

  const uploads: PendingAsset[] = [];
  for (const id of images)
    uploads.push((await read(fileFor(id, IMAGE_TYPES)!, (bytes) => ({ id, meta: inspectImage(bytes), bytes }))) as PendingAsset);
  for (const id of pageCopies)
    uploads.push((await read(fileFor(id, ["html"])!, (bytes) => ({ id, meta: inspectPageCopy(bytes), bytes }))) as PendingAsset);

  let missingPdfs = 0;
  const pdfs: { pdf: PendingPdf; label: string }[] = [];
  for (const [id, label] of pdfNames) {
    const name = fileFor(id, ["pdf"]);
    if (!name) {
      missingPdfs++;
      continue;
    }
    pdfs.push({ pdf: (await read(name, (bytes) => ({ id, meta: inspectPdf(bytes), bytes }))) as PendingPdf, label });
  }

  await use.createProjectWithAssets(project, uploads);

  // The project exists now; a PDF that will not attach is reported, the project stays.
  const unattached: string[] = [];
  for (const { pdf, label } of pdfs) {
    try {
      await use.stagePdf(project.id, pdf);
    } catch {
      unattached.push(label);
    }
  }
  return { id: project.id, title: project.title, missingPdfs, unattached };
}
