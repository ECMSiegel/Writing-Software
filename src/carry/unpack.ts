/**
 * Opens a complete project file. Nothing is stored here; it answers only when every check has passed, so a caller
 * that writes what it answers never writes part of a damaged file.
 */
import JSZip from "jszip";
import { inspectImage, inspectPageCopy, sha256Hex, verifyPendingAsset } from "../assets/assets";
import { inspectPdf, type PendingPdf, verifyPendingPdf } from "../assets/pdf";
import { bundleAssetRefs } from "../assets/refs";
import type { PendingAsset } from "../assets/types";
import { type Project, validateProject } from "../model";
import { checkedVersion, fingerprint, versionFingerprint } from "./fingerprint";
import { damaged, fileName, kindsOf, LIMITS, type Manifest, type Missing, NOT_OURS, readManifest } from "./manifest";
import { zipNames } from "./zipNames";

export type Unpacked = {
  manifest: Manifest;
  fingerprint: string;
  project: Project;
  versions: { name: string; createdAt: string; project: Project; fingerprint: string }[];
  files: (PendingAsset | PendingPdf)[];
  missing: Missing[];
};

const MISMATCH = "This file does not match its own record, so nothing was opened.";

/** One entry's bytes, counted as they come out: past `limit` nothing more is kept and the read is stopped. */
function readEntry(entry: JSZip.JSZipObject, limit: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const stream = (entry as unknown as { internalStream(type: "uint8array"): JSZip.JSZipStreamHelper<Uint8Array> })
      .internalStream("uint8array");
    let parts: Uint8Array[] = [];
    let total = 0;
    stream
      .on("data", (chunk) => {
        if (total > limit) return;
        total += chunk.length;
        if (total <= limit) return void parts.push(chunk);
        parts = [];
        stream.pause();
        reject(damaged(`${entry.name} is larger than it says`));
      })
      .on("error", () => reject(damaged(`${entry.name} cannot be read`)))
      .on("end", () => {
        const whole = new Uint8Array(total > limit ? 0 : total);
        let at = 0;
        for (const part of parts) {
          whole.set(part, at);
          at += part.length;
        }
        resolve(whole);
      })
      .resume();
  });
}

/** The zip's entries by name, once no two names can be read as one and none can point outside. */
async function entriesOf(bytes: Uint8Array): Promise<Map<string, JSZip.JSZipObject>> {
  const names = zipNames(bytes);
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) throw damaged("two files in it have one name");
  if (names.some((n) => n.startsWith("/") || n.includes("\\") || n.split("/").includes("..")))
    throw damaged("a file in it has a name that points elsewhere");
  const zip = await JSZip.loadAsync(bytes).catch(() => {
    throw damaged("it cannot be unzipped");
  });
  const entries = new Map(
    Object.values(zip.files).map((f) => [f.dir ? "" : (f.unsafeOriginalName ?? ""), f] as const),
  );
  // The library takes names from beside each file's bytes; they must be the ones the list gives.
  if (entries.size !== names.length || names.some((n) => !entries.has(n))) throw damaged("its file names disagree");
  return entries;
}

function read(bytes: Uint8Array, what: string, check: (value: unknown) => Project): Project {
  try {
    return check(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch (e) {
    throw damaged(`${what} cannot be read: ${e instanceof SyntaxError ? "it is not complete" : (e as Error).message}`);
  }
}

export async function unpackCarryFile(source: File | Uint8Array): Promise<Unpacked> {
  const size = source instanceof Uint8Array ? source.length : source.size;
  if (size > LIMITS.zip) throw new Error("This file is larger than this app can open.");
  const bytes = source instanceof Uint8Array ? source : new Uint8Array(await source.arrayBuffer());
  const entries = await entriesOf(bytes);

  const list = entries.get("manifest.json");
  if (!list) throw new Error(NOT_OURS);
  const manifest = readManifest(new TextDecoder().decode(await readEntry(list, LIMITS.manifest)));
  const listed = [manifest.project, ...manifest.versions, ...manifest.files, ...manifest.texts];
  const paths = new Set(listed.map((l) => l.path));
  if (paths.size !== listed.length) throw damaged("its list names a file twice");
  const extra = [...entries.keys()].filter((name) => name !== "manifest.json" && !paths.has(name));
  if (extra.length) throw damaged(`it holds files that are not on its list: ${extra.join(", ")}`);
  const absent = listed.filter((l) => !entries.has(l.path));
  if (absent.length) throw damaged(`files on its list are not in it: ${absent.map((l) => l.path).join(", ")}`);
  if (listed.reduce((sum, l) => sum + l.bytes, 0) > LIMITS.total) throw damaged("it is larger than this app can open");

  const data = new Map<string, Uint8Array>();
  for (const each of listed) {
    const found = await readEntry(entries.get(each.path)!, each.bytes);
    if (found.length !== each.bytes || (await sha256Hex(found)) !== each.sha256)
      throw damaged(`${each.path} is not what its list says`);
    data.set(each.path, found);
  }

  const project = read(data.get("project.json")!, "the project in it", (value) => {
    validateProject(value as Project);
    return value as Project;
  });
  if (project.originId !== manifest.originId) throw new Error(MISMATCH);
  const versions = manifest.versions.map((v) => ({
    name: v.name,
    createdAt: v.createdAt,
    project: read(data.get(v.path)!, `the saved version “${v.name}”`, checkedVersion),
  }));

  // Before any id is rewritten: the fingerprint leaves project ids out, so it cannot tell.
  const other = versions.find((v) => v.project.id !== project.id);
  if (other) throw damaged(`the saved version “${other.name}” belongs to another project`);

  const projects = [project, ...versions.map((v) => v.project)];
  const refs = bundleAssetRefs(project, projects.slice(1));
  if (refs.clash.length) throw damaged("one of its files is used as two different things");
  const kinds = kindsOf(refs);

  const files: (PendingAsset | PendingPdf)[] = [];
  const held = new Set<string>();
  for (const file of manifest.files) {
    if (kinds.get(file.assetId) !== file.kind || held.has(file.assetId))
      throw damaged(`it holds a file its project does not use: ${file.path}`);
    held.add(file.assetId);
    const content = data.get(file.path)!;
    try {
      if (file.kind === "pdf") {
        const pdf = { id: file.assetId, meta: inspectPdf(content), bytes: content };
        await verifyPendingPdf(pdf);
        files.push(pdf);
      } else {
        const meta = file.kind === "image" ? inspectImage(content) : inspectPageCopy(content);
        await verifyPendingAsset({ id: file.assetId, meta, bytes: content });
        files.push({ id: file.assetId, meta, bytes: content });
      }
    } catch (e) {
      throw damaged(`${file.path}: ${(e as Error).message}`);
    }
  }

  const listedMissing = new Map(manifest.missing.map((m) => [m.assetId, m.kind]));
  if (listedMissing.size !== manifest.missing.length ||
    [...listedMissing].some(([id, kind]) => held.has(id) || kinds.get(id) !== kind))
    throw damaged("its list of missing files is wrong");
  const lacking = [...kinds.keys()].filter((id) => !held.has(id) && !listedMissing.has(id));
  if (lacking.length)
    throw damaged(`it lacks ${lacking.map((id) => fileName(id, refs.pdfs, projects)).join(", ")}`);

  const found = await fingerprint(
    project,
    [...manifest.files.map((f) => [f.assetId, f.sha256] as const), ...manifest.missing.map((m) => [m.assetId, null] as const)],
    versions,
  );
  if (found !== manifest.fingerprint) throw new Error(MISMATCH);
  // Named from the writing; what the list calls them is not believed.
  const missing = manifest.missing.map((m) => ({ ...m, name: fileName(m.assetId, refs.pdfs, projects) }));
  return {
    manifest,
    fingerprint: found,
    project,
    versions: await Promise.all(versions.map(async (v) => ({ ...v, fingerprint: await versionFingerprint(v.project) }))),
    files,
    missing,
  };
}
