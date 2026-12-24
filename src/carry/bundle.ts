/**
 * One stored project with its named versions and every file they use, read for a copy. A file the store holds
 * that nothing names (staged before its edit landed, kept only by the automatic history, taken off) is not read.
 * A named file is never left out silently: a picture stops the read, a PDF or a saved page is listed as missing.
 */
import { inspectImage, inspectPageCopy, sha256Hex } from "../assets/assets";
import { inspectPdf, type PendingPdf } from "../assets/pdf";
import { bundleAssetRefs } from "../assets/refs";
import type { AssetId, PendingAsset } from "../assets/types";
import { type Project, validateProject } from "../model";
import { isNotStored } from "../organization/duplicate";
import { home } from "../storeHomes/home";
import { checkedVersion, fingerprint } from "./fingerprint";
import { checkCount, fileName, kindsOf, type Missing } from "./manifest";

export type StoredBundle = {
  /** As stored: checked, but nothing rewritten. */
  project: Project;
  versions: { key: string; name: string; createdAt: string; project: Project }[];
  files: (PendingAsset | PendingPdf)[];
  missing: Missing[];
};

const NOT_THERE = "This project is not in storage, so a complete file cannot be made.";
const CHANGED = "This project changed while it was being read, so a complete file cannot be made.";
const ANOTHER = "belongs to another project, so a complete file cannot be made.";

type Stored = {
  project: unknown;
  versions: { key: string; name: string; createdAt: string; project: unknown }[];
  read(file: AssetId, pdf: boolean): Promise<Uint8Array | null>;
};

async function stored(id: string): Promise<Stored> {
  const at = home();
  // The browser's home reads everything at one moment.
  if (at.readWhole) {
    const whole = await at.readWhole(id);
    if (!whole) throw new Error(NOT_THERE);
    const files = new Map(whole.files.map((f) => [f.id, f.bytes]));
    return { ...whole, read: async (file) => files.get(file) ?? null };
  }
  // A save can land between these calls, so the revision is looked at again once the versions are listed; if it
  // moved, both are read once more. A version, once listed, never changes.
  const look = async () => {
    const project = await at.loadRaw(id);
    if (!project) throw new Error(NOT_THERE);
    const listed = await at.versions(id, false);
    return { project, listed, moved: (await at.loadRaw(id))?.revision !== project.revision };
  };
  let seen = await look();
  if (seen.moved) seen = await look();
  if (seen.moved) throw new Error(CHANGED);
  const { project, listed } = seen;
  checkCount(3 + listed.length);
  const versions: Stored["versions"] = [];
  for (const { id: key, name, createdAt } of listed)
    versions.push({ key, name, createdAt, project: await at.version(id, key, false) });
  return {
    project,
    versions,
    read: (file, pdf) =>
      at.readAsset(id, file, pdf ? "pdf" : undefined).then(
        (found) => found?.bytes ?? null,
        (e) => {
          if (!isNotStored(e)) throw e;
          return null;
        },
      ),
  };
}

export async function readStoredBundle(id: string): Promise<StoredBundle> {
  const found = await stored(id);
  const project = found.project as Project;
  const versions = found.versions as StoredBundle["versions"];
  const checked = structuredClone(project);
  validateProject(checked);
  if (checked.id !== id) throw new Error(`What is stored for this project ${ANOTHER}`);
  const older = versions.map((v) => {
    try {
      return checkedVersion(v.project);
    } catch (e) {
      throw new Error(`The saved version “${v.name}” cannot be read: ${(e as Error).message}`);
    }
  });
  const other = older.findIndex((v) => v.id !== id);
  if (other >= 0) throw new Error(`The saved version “${versions[other].name}” ${ANOTHER}`);
  const refs = bundleAssetRefs(checked, older);
  if (refs.clash.length)
    throw new Error("One of this project's files is used as two different things, so a complete file cannot be made.");

  const files: StoredBundle["files"] = [];
  const missing: Missing[] = [];
  const kinds = kindsOf(refs);
  checkCount(3 + versions.length + kinds.size);
  for (const [file, kind] of kinds) {
    const bytes = await found.read(file, kind === "pdf");
    const name = () => fileName(file, refs.pdfs, [checked, ...older]);
    if (!bytes) {
      if (kind === "image")
        throw new Error("A picture of this project is not in its storage, so a complete file cannot be made.");
      missing.push({ assetId: file, kind, name: name() });
      continue;
    }
    if ((await sha256Hex(bytes)) !== file)
      throw new Error(`The stored copy of ${name()} is damaged, so a complete file cannot be made.`);
    if (kind === "pdf") files.push({ id: file, meta: inspectPdf(bytes), bytes });
    else files.push({ id: file, meta: kind === "image" ? inspectImage(bytes) : inspectPageCopy(bytes), bytes });
  }
  return { project, versions, files, missing };
}

/** What a bundle holds, as a fingerprint: what its file will say, and what a project here is compared by. */
export const bundleFingerprint = (bundle: StoredBundle) =>
  fingerprint(
    bundle.project,
    [...bundle.files.map((f) => [f.id, f.id] as const), ...bundle.missing.map((m) => [m.assetId, null] as const)],
    bundle.versions,
  );
