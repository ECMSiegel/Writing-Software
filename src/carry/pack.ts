/**
 * Writes a complete project file. The finished file is opened again before it is answered, so one this app could
 * not open is never handed over as a copy. The automatic recovery history is not carried.
 */
import JSZip from "jszip";
import packageInfo from "../../package.json";
import { sha256Hex } from "../assets/assets";
import { type Entry, projectOrigin } from "../model";
import { bundleFingerprint, type StoredBundle } from "./bundle";
import { CARRY_FORMAT_LEVEL, checkCount, checkList, checkSize, type Manifest } from "./manifest";
import { unpackCarryFile } from "./unpack";

export const EXTENSIONS = { "image/png": "png", "image/jpeg": "jpg", "text/html": "html", "application/pdf": "pdf" };

/** `was`: for a file in Drive, what `basedOn` was made from in turn (drive/sync.ts). */
export async function packCarryFile(
  bundle: StoredBundle,
  { basedOn, was }: { basedOn?: string; was?: string[] },
): Promise<Uint8Array> {
  checkCount(3 + bundle.versions.length + bundle.files.length);
  const zip = new JSZip();
  const add = async (path: string, data: Uint8Array, compression: "STORE" | "DEFLATE") => {
    zip.file(path, data, { createFolders: false, compression });
    return { path, bytes: data.length, sha256: await sha256Hex(data) };
  };
  const text = (path: string, value: string) => add(path, new TextEncoder().encode(value), "DEFLATE");

  const originId = projectOrigin(bundle.project);
  const project = await text("project.json", JSON.stringify({ ...bundle.project, originId }));
  const versions: Manifest["versions"] = [];
  for (const [i, v] of bundle.versions.entries())
    versions.push({ ...(await text(`versions/${i}.json`, JSON.stringify(v.project))), name: v.name, createdAt: v.createdAt });
  const files: Manifest["files"] = [];
  for (const { id, meta, bytes } of bundle.files) {
    const kind = meta.mime === "application/pdf" ? "pdf" : meta.mime === "text/html" ? "pageCopy" : "image";
    files.push({ ...(await add(`attachments/${id}.${EXTENSIONS[meta.mime]}`, bytes, "STORE")), kind, assetId: id });
  }
  // For a person with no app, never read back: the same two files the Mac keeps beside a project.
  const { entries, order } = bundle.project;
  const readable = (list: Entry[]) => list.map((e) => `${e.title}\n\n${e.text}\n`).join("\n\n");
  const texts = [
    await text("manuscript.txt", readable(order.flatMap((id) => entries.find((e) => e.id === id) ?? []))),
    await text("fragments.txt", readable(entries.filter((e) => e.kind === "fragment"))),
  ];
  checkSize([project, ...versions, ...files, ...texts]);
  const manifest: Manifest = {
    format: "personal-word",
    version: 3,
    formatLevel: CARRY_FORMAT_LEVEL,
    app: packageInfo.version,
    createdAt: new Date().toISOString(),
    originId,
    ...(basedOn ? { basedOn } : {}),
    ...(was?.length ? { was } : {}),
    fingerprint: await bundleFingerprint(bundle),
    project,
    versions,
    files,
    texts,
    missing: bundle.missing,
  };
  const list = new TextEncoder().encode(JSON.stringify(manifest));
  checkList(list.length);
  zip.file("manifest.json", list, { createFolders: false, compression: "DEFLATE" });
  const packed = await zip.generateAsync({ type: "uint8array" });
  await unpackCarryFile(packed).catch((e: Error) => {
    throw new Error(`The finished file did not pass its own check. ${e.message}`);
  });
  return packed;
}
