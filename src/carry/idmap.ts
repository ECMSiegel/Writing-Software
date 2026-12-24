import type { Entry, Project } from "../model";
import { renewWith } from "../organization/duplicate";
import type { CompleteBundle } from "../storeHomes/types";
import type { Unpacked } from "./unpack";

/** The model's fields that hold a reference to an entry or to the project, besides `entries[].id`. */
export const REFERENCE_FIELDS = ["order", "frontMatterEnd", "entryId", "sectionId", "projectId"];

/**
 * A copy of `project` in which the model's reference fields, and only they, are rewritten: each entry id through
 * `entry`, and the project's own id in a fragment's use as `self`. A use belongs here when it names this project
 * or one of its entries; another project's use stays as written. A text, a name or an unknown field that happens
 * to hold the same letters as an id is never touched. A new field that holds an entry id belongs here.
 */
export function mapReferences(project: Project, entry: (id: string) => unknown, self: unknown): Project {
  const copy = structuredClone(project);
  const here = new Set(copy.entries.map((e) => e.id));
  const to = (id: string) => entry(id) as string;
  copy.order = copy.order.map(to);
  for (const each of copy.entries) {
    each.id = to(each.id);
    if (each.origin && typeof each.origin.sectionId === "string") each.origin.sectionId = to(each.origin.sectionId);
    for (const use of (Array.isArray(each.uses) ? each.uses : []) as NonNullable<Entry["uses"]>)
      if (use && (use.projectId === project.id || here.has(use.sectionId))) {
        use.projectId = self as string;
        use.sectionId = to(use.sectionId);
      }
  }
  for (const annotation of copy.annotations ?? []) annotation.entryId = to(annotation.entryId);
  if (typeof copy.documentSettings?.frontMatterEnd === "string")
    copy.documentSettings.frontMatterEnd = to(copy.documentSettings.frontMatterEnd);
  return copy;
}

export type MapOptions =
  | { mode: "both"; title: string }
  | {
      mode: "replace";
      title: string;
      localId: string;
      expectRevision: number;
      /** The versions the local project already has; `fingerprint` is `versionFingerprint` of each. */
      localVersions: { name: string; createdAt: string; fingerprint: string }[];
    };

/**
 * A file, ready to be written: one new id for every entry id found in the project or in any version, used for all
 * of them, so a section that lives on only in a version keeps its fragments' and comments' references.
 */
export function mapIds(file: Unpacked, options: MapOptions): CompleteBundle {
  const all = [file.project, ...file.versions.map((v) => v.project)];
  const ids = new Map(all.flatMap((p) => p.entries.map((e) => [e.id, crypto.randomUUID() as string] as const)));
  const id = options.mode === "replace" ? options.localId : crypto.randomUUID();
  // Replace is only offered for the same lineage, so the file's origin is the local project's too.
  const originId = file.manifest.originId;
  const revision = options.mode === "replace" ? options.expectRevision + 1 : 1;
  const kept = options.mode === "replace" ? options.localVersions : [];
  return {
    mode: options.mode === "replace" ? { kind: "replace", expectRevision: options.expectRevision } : { kind: "create" },
    project: { ...renewWith(file.project, ids, id), originId, title: options.title, revision },
    versions: file.versions
      .filter((v) => !kept.some((k) => k.name === v.name && k.createdAt === v.createdAt && k.fingerprint === v.fingerprint))
      .map((v) => ({
        key: crypto.randomUUID(),
        name: v.name,
        createdAt: v.createdAt,
        project: { ...renewWith(v.project, ids, id), originId },
      })),
    files: file.files,
    allowedMissing: file.missing.map((m) => m.assetId),
  };
}
