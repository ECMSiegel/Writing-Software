/**
 * "The same writing" has one answer (CONTRACTS K4.1): a hash over the whole checked project, every file it uses
 * and every named version. Left out: the project's own id and `originId`, `revision`, every `updatedAt`,
 * `contentRevision` and a comment anchor's `entryRevision`. Entry ids count by position.
 */
import { sha256Hex } from "../assets/assets";
import type { AssetId } from "../assets/types";
import { type Entry, type Project, TableShapeError, validateProject } from "../model";
import { mapReferences } from "./idmap";

export type VersionContent = { name: string; createdAt: string; project: Project };

/** JSON with object keys in UTF-16 code unit order, arrays in theirs, no spaces, `undefined` left out. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : canonical(v))).join(",")}]`;
  if (!value || typeof value !== "object") return JSON.stringify(value);
  const object = value as Record<string, unknown>;
  const fields = Object.keys(object).sort().filter((key) => object[key] !== undefined);
  return `{${fields.map((key) => `${JSON.stringify(key)}:${canonical(object[key])}`).join(",")}}`;
}

/**
 * A checked copy of a saved version: `validateProject`, except that a table whose cells do not fit is let through,
 * as an old version may hold one. The check stops at the first such table, so each entry is then checked alone,
 * and the section order last.
 */
export function checkedVersion(value: unknown): Project {
  const copy = structuredClone(value) as Project;
  const tolerate = (check: () => void) => {
    try {
      check();
    } catch (e) {
      if (!(e instanceof TableShapeError)) throw e;
    }
  };
  try {
    validateProject(copy);
    return copy;
  } catch (e) {
    if (!(e instanceof TableShapeError)) throw e;
  }
  for (const entry of copy.entries)
    tolerate(() => validateProject({ ...copy, entries: [entry], order: entry.kind === "section" ? [entry.id] : [] }));
  const sections = copy.entries.filter((e) => e.kind === "section");
  if (
    new Set(copy.entries.map((e) => e.id)).size !== copy.entries.length ||
    new Set(copy.order).size !== copy.order.length ||
    copy.order.length !== sections.length ||
    sections.some((e) => !copy.order.includes(e.id))
  )
    throw new Error("Project section order is invalid.");
  return copy;
}

/** What of one project is compared, as text. `copy` is already checked. */
function content(copy: Project): string {
  const at = new Map(copy.entries.map((e, i) => [e.id, i]));
  const p: Partial<Project> = mapReferences(
    copy,
    (id) => (at.has(id) ? { entry: at.get(id) } : { gone: true }) as unknown as string,
    { self: true },
  );
  delete p.id;
  delete p.originId;
  delete p.revision;
  delete p.updatedAt;
  for (const entry of p.entries as Partial<Entry>[]) {
    delete entry.contentRevision;
    delete entry.updatedAt;
    // The Mac writes an empty origin as null, whether or not it was there.
    entry.origin ??= null;
  }
  for (const annotation of p.annotations ?? [])
    if (annotation.anchor) delete (annotation.anchor as { entryRevision?: number }).entryRevision;
  return canonical(p);
}

/**
 * `files` holds one pair for every file the project or a version uses: its id and the sha-256 of the bytes really
 * read, or null for a file that is not there. A project that does not pass the check throws.
 */
export async function fingerprint(
  project: Project,
  files: Iterable<readonly [AssetId, string | null]>,
  versions: VersionContent[],
): Promise<string> {
  const current = structuredClone(project);
  validateProject(current);
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const listed = versions
    .map((v) => ({ name: v.name, createdAt: v.createdAt, text: content(checkedVersion(v.project)) }))
    .sort((a, b) => order(a.name, b.name) || order(a.createdAt, b.createdAt) || order(a.text, b.text));
  return hashed(
    `{"files":${canonical([...files].sort((a, b) => order(a[0], b[0])))},"project":${content(current)},"versions":[` +
      listed.map((v) => `{"createdAt":${JSON.stringify(v.createdAt)},"name":${JSON.stringify(v.name)},"project":${v.text}}`).join(",") +
      "]}",
  );
}

const hashed = async (text: string) => "fp1:" + (await sha256Hex(new TextEncoder().encode(text)));

/** One saved version's writing, to tell whether a project already has it. Files are named by their content. */
export const versionFingerprint = async (project: Project): Promise<string> => hashed(content(checkedVersion(project)));
