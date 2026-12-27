/**
 * The browser's note of the last copy of a project. A browser never says whether a file was kept,
 * so the words here say what happened and nothing about safety.
 */
import { formatDate } from "../dates";
import { home } from "../storeHomes/home";
import { lastCopyKey } from "../storeHomes/types";

export type LastCopy = { at: string; revision: number; outcome: "saved" | "handed" };

export function readLastCopy(projectId: string): LastCopy | null {
  try {
    const r = JSON.parse(localStorage.getItem(lastCopyKey(projectId)) ?? "null") as LastCopy | null;
    return r && !Number.isNaN(Date.parse(r.at)) && typeof r.revision === "number" &&
      (r.outcome === "saved" || r.outcome === "handed")
      ? r
      : null;
  } catch {
    return null;
  }
}

/** Kept in the web version only. */
export function writeLastCopy(projectId: string, record: LastCopy): void {
  if (home().kind !== "web") return;
  try {
    localStorage.setItem(lastCopyKey(projectId), JSON.stringify(record));
  } catch {
    // Full storage: the copy is made either way.
  }
}

const cameInKey = (projectId: string) => "folio.web.cameIn." + projectId;

/**
 * The revision a project came in at from a file that leaves no sync record: a .json, or a backup folder. While the
 * project is still at it, that file is a copy of it. Kept in the web version only.
 */
export function readCameIn(projectId: string): number | null {
  try {
    const revision: unknown = JSON.parse(localStorage.getItem(cameInKey(projectId)) ?? "null");
    return typeof revision === "number" ? revision : null;
  } catch {
    return null;
  }
}

export function writeCameIn(projectId: string, revision: number): void {
  if (home().kind !== "web") return;
  try {
    localStorage.setItem(cameInKey(projectId), String(revision));
  } catch {
    // Full storage: the project is in all the same, and is told of as one with no copy.
  }
}

export function describeLastCopy(record: LastCopy | null, projectRevision: number): string {
  if (!record) return "No copy has been saved.";
  const on = formatDate(new Date(record.at));
  const made = record.outcome === "handed"
    ? `A copy was handed to your browser on ${on}.`
    : `A copy was saved on ${on}.`;
  return record.revision === projectRevision ? made : `${made} You have changed the project since.`;
}
