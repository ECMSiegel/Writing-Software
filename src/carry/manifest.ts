/** The complete project file (.pwproject): a zip whose `manifest.json` lists every other entry. */
import type { AssetId } from "../assets/types";
import type { Project } from "../model";

export const CARRY_EXTENSION = ".pwproject";
export const CARRY_LABEL = "Complete project (.pwproject)";
export const CARRY_FORMAT_LEVEL = 1;
export const NOT_OURS = "This is not a Writing Software project file.";

const MIB = 1024 * 1024;
/** What the packer may write, checked before it zips; the reader takes at least as much. */
export const LIMITS = {
  /** Every entry unpacked, the manifest apart. */
  total: 512 * MIB,
  /** The zip itself: most of it is stored as it is, so it is never much larger than what it holds. */
  zip: 544 * MIB,
  entries: 10_000,
  /** A picture or a PDF. */
  file: 25 * MIB,
  page: 5 * MIB,
  manifest: 16 * MIB,
};

export type FileKind = "image" | "pageCopy" | "pdf";
export type Missing = { assetId: AssetId; kind: FileKind; name: string };
type Listed = { path: string; bytes: number; sha256: string };
export type Manifest = {
  format: "personal-word";
  version: 3;
  formatLevel: number;
  app: string;
  createdAt: string;
  originId: string;
  basedOn?: string;
  was?: string[];
  fingerprint: string;
  project: Listed;
  versions: (Listed & { name: string; createdAt: string })[];
  files: (Listed & { kind: FileKind; assetId: AssetId })[];
  texts: Listed[];
  missing: Missing[];
};

export const NEWER = "This file was made by a newer Writing Software. Update the app to open it.";
/** Nothing is damaged when a project is over a limit, and the words say so. */
const tooLarge = (has: string, limit: string) =>
  new Error(`This project is too large for one file. It has ${has}; one file holds up to ${limit}.`);
/** Ask before reading. `listed` is what the file's list would name: the project, its two texts, versions and files. */
export function checkCount(listed: number): void {
  if (listed >= LIMITS.entries) throw tooLarge(`${listed} saved versions and files`, `${LIMITS.entries - 1}`);
}
/** Throws when all this is more than one file may hold. */
export function checkSize(listed: { bytes: number }[]): void {
  const bytes = listed.reduce((sum, l) => sum + l.bytes, 0);
  if (bytes > LIMITS.total) throw tooLarge(`${Math.ceil(bytes / MIB)} MB`, `${LIMITS.total / MIB} MB`);
}
/** The list itself, as written: the reader would call a longer one damage. */
export function checkList(bytes: number): void {
  if (bytes > LIMITS.manifest)
    throw tooLarge(`${Math.ceil(bytes / MIB)} MB of version and file names`, `${LIMITS.manifest / MIB} MB`);
}
export const damaged = (what: string) => new Error(`This file is damaged (${what}), so nothing was opened.`);

/** Each referenced file's kind, by where the project or a version names it. */
export const kindsOf = (refs: { images: Set<AssetId>; pageCopies: Set<AssetId>; pdfs: Map<AssetId, string> }) =>
  new Map<AssetId, FileKind>([
    ...[...refs.images].map((id) => [id, "image"] as const),
    ...[...refs.pageCopies].map((id) => [id, "pageCopy"] as const),
    ...[...refs.pdfs.keys()].map((id) => [id, "pdf"] as const),
  ]);

/** What a writer knows a file by: a PDF's file name, a saved page's source title. A picture has no name. */
export function fileName(id: AssetId, pdfs: Map<AssetId, string>, projects: Project[]): string {
  const page = projects.flatMap((p) => p.research?.sources ?? []).find((s) => s.snapshot?.assetId === id);
  const name = pdfs.get(id) ?? page?.title;
  // A blank name would tell the writer nothing.
  return name?.trim() ? name : `${name === undefined ? "picture" : "file"} ${id.slice(0, 8)}`;
}

const HASH = /^[0-9a-f]{64}$/;
const PATHS: Record<FileKind, RegExp> = { image: /\.(png|jpg)$/, pageCopy: /\.html$/, pdf: /\.pdf$/ };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string";

/** Checks the manifest's shape; nothing in it is believed beyond that. Throws a sentence fit for the writer. */
export function readManifest(source: string): Manifest {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(source);
  } catch {
    throw damaged("its list cannot be read");
  }
  if (!object(m) || m.format !== "personal-word") throw new Error(NOT_OURS);
  // Before anything else: a newer file may be shaped differently all over.
  if (typeof m.formatLevel === "number" && m.formatLevel > CARRY_FORMAT_LEVEL) throw new Error(NEWER);
  const bad = () => damaged("its list is not complete");
  const listed = (v: unknown, path: (p: string) => boolean, limit: number): v is Record<string, unknown> => {
    if (!object(v) || !text(v.path) || !path(v.path) || !Number.isSafeInteger(v.bytes) || (v.bytes as number) < 0 ||
      !text(v.sha256) || !HASH.test(v.sha256)) return false;
    if ((v.bytes as number) > limit) throw damaged(`${v.path} is larger than this app can open`);
    return true;
  };
  const list = <T>(v: unknown, row: (r: T) => boolean): boolean => Array.isArray(v) && v.every((r) => row(r as T));
  const kindOk = (k: unknown): k is FileKind => k === "image" || k === "pageCopy" || k === "pdf";
  if (
    m.version !== 3 || m.formatLevel !== CARRY_FORMAT_LEVEL || !text(m.app) || !text(m.createdAt) ||
    !text(m.originId) || !m.originId || m.originId.length > 200 ||
    (m.basedOn !== undefined && !text(m.basedOn)) ||
    (m.was !== undefined && !list(m.was, text)) ||
    !text(m.fingerprint) || !/^fp1:[0-9a-f]{64}$/.test(m.fingerprint) ||
    !listed(m.project, (p) => p === "project.json", LIMITS.total) ||
    !list<Record<string, unknown>>(m.versions, (v) =>
      listed(v, (p) => /^versions\/\d+\.json$/.test(p), LIMITS.total) && text(v.name) && !!v.name && text(v.createdAt)) ||
    !list<Record<string, unknown>>(m.files, (f) =>
      object(f) && kindOk(f.kind) && text(f.assetId) && HASH.test(f.assetId) &&
      listed(f, (p) => p.startsWith(`attachments/${f.assetId}.`) && PATHS[f.kind as FileKind].test(p) &&
        p.split(".").length === 2, f.kind === "pageCopy" ? LIMITS.page : LIMITS.file)) ||
    !list<Record<string, unknown>>(m.texts, (t) =>
      listed(t, (p) => p === "manuscript.txt" || p === "fragments.txt", LIMITS.total)) ||
    !list<Record<string, unknown>>(m.missing, (x) =>
      object(x) && text(x.assetId) && HASH.test(x.assetId) && kindOk(x.kind) && x.kind !== "image" && text(x.name))
  )
    throw bad();
  return m as unknown as Manifest;
}
