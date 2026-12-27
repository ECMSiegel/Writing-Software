import { MAX_ASSET_BYTES } from "../assets/assets";
import { inspectPdf } from "../assets/pdf";
import { projectAssetRefs } from "../assets/refs";
import { writeCameIn } from "../carry/lastCopy";
import { TableShapeError } from "../model";
import type { RestoreIo } from "../native/restore";
import { storage } from "../storage";

// The Mac's reading of a backup folder (src-tauri/src/backup.rs, `read_backup`), for the files a browser hands over,
// and its sentences.
const NOT_A_BACKUP =
  "This folder is not a finished backup: choose one of the dated folders inside a project's backup folder.";
const UNREADABLE = "This backup's project.json cannot be read.";
/**
 * Written last by the Mac, so it says the copy is finished. Safari leaves hidden files out of a chosen folder, so it
 * is checked where it is handed over and never asked for.
 */
const MARKER = ".personal-word-backup.json";

async function json(file: File, refusal: string): Promise<{ text: string; value: unknown }> {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    return { text, value: JSON.parse(text) };
  } catch (cause) {
    throw new Error(refusal, { cause });
  }
}

/** A lowercase id, or "" for anything that is not a string. */
const idIn = (value: unknown, key: string): string => {
  const id = (value as Record<string, unknown> | null)?.[key];
  return typeof id === "string" ? id.toLowerCase() : "";
};

/**
 * What the dialog says of a failed restore. A TypeError, the browser's own exception and the editor library's
 * RangeError ("Unknown node type: ...") are program text, not sentences for the writer.
 */
export function saidOf(error: unknown): string {
  const raw =
    !(error instanceof Error) || error instanceof TypeError || error instanceof DOMException ||
    (error instanceof RangeError && !(error instanceof TableShapeError));
  return raw ? "That did not work." : error.message;
}

/**
 * `restoreFromBackup`'s reads and writes for one chosen folder. The project, its pictures and its PDFs are written in
 * one piece, so a refused or full store is left as it was.
 */
export function webRestoreIo(files: File[]): RestoreIo {
  // By the path inside the chosen folder: a backup further down is not this one.
  const inside = new Map(
    files.map((file) => [file.webkitRelativePath.slice(file.webkitRelativePath.indexOf("/") + 1), file]),
  );
  const pdfs = new Map<string, Uint8Array>();
  return {
    async readBackup() {
      const marker = inside.get(MARKER);
      const file = inside.get("project.json");
      if (!file) throw new Error(marker ? "This backup has no project.json." : NOT_A_BACKUP);
      const project = await json(file, UNREADABLE);
      if (marker) {
        const made = idIn((await json(marker, NOT_A_BACKUP)).value, "projectId");
        if (!made) throw new Error(NOT_A_BACKUP);
        if (made !== idIn(project.value, "id")) throw new Error("This backup's marker does not match its project.");
      }
      return {
        projectJson: project.text,
        files: [...inside]
          .filter(([path]) => path.startsWith("attachments/"))
          .map(([path, found]) => ({ name: path.slice("attachments/".length), byteLength: found.size })),
      };
    },
    async readBackupFile(_folder, name) {
      const file = inside.get("attachments/" + name)!;
      if (file.size > MAX_ASSET_BYTES) throw new Error("A backup file is too large.");
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch (cause) {
        throw new Error("A backup file cannot be read.", { cause });
      }
      if (name.endsWith(".pdf")) pdfs.set(name.slice(0, -".pdf".length), bytes);
      return bytes;
    },
    // Every file the project names has been read and checked by now, its PDFs too.
    async createProjectWithAssets(project, assets) {
      await storage.importComplete({
        mode: { kind: "create" },
        project,
        versions: [],
        files: [...assets, ...[...pdfs].map(([id, bytes]) => ({ id, meta: inspectPdf(bytes), bytes }))],
        allowedMissing: [...projectAssetRefs(project).pdfs.keys()].filter((id) => !pdfs.has(id)),
      });
      writeCameIn(project.id, project.revision);
    },
    async stagePdf() {},
  };
}
