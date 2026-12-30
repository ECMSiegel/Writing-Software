import type { Entry, Project, Version } from "../model";
import type { Change } from "../save-queue";
import type { Listing } from "../storage";
import type { LibraryState } from "../library/folders";
import type { TrashListing } from "../native/trash";
import type { AssetId, AssetMeta, PendingAsset } from "../assets/types";
import type { PdfMeta, PendingPdf } from "../assets/pdf";

/** Where projects live: the Mac app, the browser preview the tests use, or the web version. */
export type HomeKind = "mac" | "preview" | "web";

/** The browser's note of the last copy a writer saved of a project. */
export const lastCopyKey = (projectId: string): string => "folio.web.lastCopy." + projectId;

/** A raw copy of a damaged journal or of the saved project, kept before anything replaces either (CONTRACTS K1). */
export type RecoveryCopy = {
  format: "personal-word-recovery-copy";
  version: 1;
  of: "journal" | "saved copy";
  projectId: string;
  keptAt: string;
  key: string;
  header: string;
  entries: Record<string, string>;
};

/**
 * A complete project file, ready to be written in one piece. Ids are already mapped; `files` holds every file
 * the project and its versions use; `allowedMissing` names only PDFs and page copies the source itself lacked.
 */
export type CompleteBundle = {
  mode: { kind: "create" } | { kind: "replace"; expectRevision: number };
  project: Project;
  versions: { key: string; name: string; createdAt: string; project: Project }[];
  files: (PendingAsset | PendingPdf)[];
  allowedMissing: AssetId[];
};

/** A stored file is a picture, a saved source page or a PDF. */
export type StoredMeta = AssetMeta | PdfMeta;

/**
 * One stored file as the home holds it, not checked against what the caller wants. `recorded` means `meta` is
 * what the store wrote down beside the bytes; the Mac keeps only bytes, so there it is read off them.
 */
export type StoredFile = { bytes: Uint8Array; meta: StoredMeta; recorded?: boolean };

/** What the Projects search keeps between two letters: the words of each project's sections, in small letters, and the save they are from. */
export type KeptWords = Map<string, { writeId: string; sections: { id: string; low: string }[] }>;
export type FoundSection = { projectId: string; projectTitle: string; section: Entry };

export interface StoreHome {
  readonly kind: HomeKind;
  readLibrary(): Promise<unknown>;
  writeLibrary(state: LibraryState): Promise<void>;
  list(): Promise<Listing>;
  /** A plain read: no validation, and it changes nothing. */
  loadRaw(id: string): Promise<Project | null>;
  /**
   * Mac home only: the read that opens a project. It also keeps the previous-session backup and queues a mirror pass
   * that is behind; where it is missing, `loadRaw` opens a project.
   */
  loadToOpen?(id: string): Promise<Project>;
  /** Web home only: waited for before a project is opened, while Drive may have a newer copy of it (src/drive). */
  beforeOpen?(id: string): Promise<void>;
  rawProject(id: string): Promise<unknown | null>;
  /** The revision this window is now editing from; only storage.open and a committed save move it (K3.4). */
  adoptBase(id: string, revision: number): void;
  save(change: Change): Promise<void>;
  delete(id: string): Promise<void>;
  /** A named version of the stored project. */
  snapshot(id: string, name: string): Promise<string>;
  /** A named version of a stored copy that does not pass validation (the table repair keeps the original). */
  snapshotStored(id: string, name: string, stored: Project): Promise<string>;
  versions(id: string, history: boolean): Promise<Version[]>;
  version(id: string, key: string, history: boolean): Promise<Project>;
  path(): Promise<string>;
  flushMirrors(id?: string): Promise<void>;
  stageAssets(projectId: string, assets: (PendingAsset | PendingPdf)[]): Promise<StoredMeta[]>;
  /**
   * Null when there is no such file; the Mac rejects with its store's own message instead. `want` only decides
   * whose complaint is passed on when a stored file is damaged.
   */
  readAsset(projectId: string, id: string, want?: "pdf"): Promise<StoredFile | null>;
  assetMeta(projectId: string, id: string): Promise<StoredMeta | null>;
  createProject(project: Project, assets: (PendingAsset | PendingPdf)[]): Promise<void>;
  importComplete(bundle: CompleteBundle): Promise<{ revision: number }>;
  /** Writes the copy, reads it back, compares it, and answers where it is. It removes nothing (K1.1). */
  keepRecoveryCopy(copy: RecoveryCopy): Promise<string>;
  setAside(id: string): Promise<boolean>;
  listAside(): Promise<TrashListing>;
  restoreAside(id: string): Promise<void>;
  purgeAside(id: string): Promise<void>;
  sweepAside(days: number): Promise<number>;
  /**
   * Web home only: the first `limit` sections that hold `needle` (in small letters), in the list's order. It reads into
   * `kept` what is not there or was saved since, and ends early once `stop` answers true. A project that cannot be read
   * is left out, as the Mac's search does.
   */
  findSections?(needle: string, limit: number, kept: KeptWords, stop: () => boolean): Promise<FoundSection[]>;
  /** Web home only. */
  listKeptCopies?(): Promise<RecoveryCopy[]>;
  /** Web home only: one project with its versions and files, read at one moment (K3.6). */
  readWhole?(id: string): Promise<{
    project: unknown;
    versions: { key: string; name: string; createdAt: string; project: unknown }[];
    files: { id: AssetId; meta: StoredMeta; bytes: Uint8Array }[];
  } | null>;
}
