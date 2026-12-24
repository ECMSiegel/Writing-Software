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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The id an entry gets in the project `projectId`: the two ids laid over each other digit by digit (the version and
 * variant digits stay the entry's). Laid over once more it gives the entry's id back, so a file that went somewhere
 * and came back can be matched to what is here without anything being remembered about the trip. An id of another
 * shape gets a new one, which matches nothing.
 */
export function derivedId(projectId: string, entryId: string): string {
  if (!UUID.test(entryId)) return crypto.randomUUID();
  return Array.from(entryId, (digit, i) =>
    digit === "-" || i === 14 || i === 19 ? digit : (parseInt(digit, 16) ^ parseInt(projectId[i], 16)).toString(16),
  ).join("");
}

/** What a replace has to know of the project here; `fingerprint` is `versionFingerprint` of each version. */
export type Here = {
  project: Project;
  versions: { name: string; createdAt: string; fingerprint: string; project: Project }[];
};

/**
 * Which entry id of the file is which one here, so that a replace keeps History joined to the writing. Only shown
 * matches count: the same id; an id one of the two projects was made with from the other's, or both from a third
 * one's; or the same place in a saved version both hold, never a place in writing that may have been edited. Null
 * when two matches disagree, or when they account for every entry of neither side (the rest might be the same
 * writing under other ids): then only "Keep both" is safe.
 */
export function pairIds(file: Unpacked, here: Here): Map<string, string> | null {
  const ids = (projects: Project[]) => new Set(projects.flatMap((p) => p.entries.map((e) => e.id)));
  const theirs = ids([file.project, ...file.versions.map((v) => v.project)]);
  const ours = ids([here.project, ...here.versions.map((v) => v.project)]);
  const pairs = new Map<string, string>();
  const taken = new Map<string, string>();
  let disagree = false;
  const match = (their: string, our: string) => {
    if (!theirs.has(their) || !ours.has(our)) return;
    if ((pairs.get(their) ?? our) !== our || (taken.get(our) ?? their) !== their) disagree = true;
    pairs.set(their, our);
    taken.set(our, their);
  };
  const from = file.project.id;
  const to = here.project.id;
  for (const our of ours) {
    match(our, our);
    match(derivedId(from, our), our);
    match(derivedId(from, derivedId(to, our)), our);
  }
  for (const their of theirs) match(their, derivedId(to, their));
  for (const version of file.versions)
    for (const same of here.versions)
      if (same.name === version.name && same.createdAt === version.createdAt && same.fingerprint === version.fingerprint)
        version.project.entries.forEach((e, i) => match(e.id, same.project.entries[i].id));
  const all = (project: Project, matched: Map<string, string>) => project.entries.every((e) => matched.has(e.id));
  return !disagree && (all(here.project, taken) || all(file.project, pairs)) ? pairs : null;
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
      /** From `pairIds`: the file's entry ids that are written under the ids used here. */
      pairs: ReadonlyMap<string, string>;
    };

/**
 * A file, ready to be written: one id for every entry id found in the project or in any version, used for all of
 * them, so a section that lives on only in a version keeps its fragments' and comments' references. A new project
 * gets ids derived from its own (`derivedId`); a replace keeps the ids used here, and the file's own for the rest.
 */
export function mapIds(file: Unpacked, options: MapOptions): CompleteBundle {
  const all = [file.project, ...file.versions.map((v) => v.project)];
  const id = options.mode === "replace" ? options.localId : crypto.randomUUID();
  const ids = new Map(all.flatMap((p) => p.entries.map((e) =>
    [e.id, options.mode === "replace" ? options.pairs.get(e.id) ?? e.id : derivedId(id, e.id)] as const)));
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
