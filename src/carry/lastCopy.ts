/**
 * The browser's note of the last copy of a project (CONTRACTS K5). A browser never says whether a file was kept,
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

/** `_now` is part of the agreed call; a date is always written out in full, so nothing here depends on it. */
export function describeLastCopy(record: LastCopy | null, projectRevision: number, _now?: Date): string {
  if (!record) return "No copy has been saved.";
  const on = formatDate(new Date(record.at));
  const made = record.outcome === "handed"
    ? `A copy was handed to your browser on ${on}.`
    : `A copy was saved on ${on}.`;
  return record.revision === projectRevision ? made : `${made} You have changed the project since.`;
}
