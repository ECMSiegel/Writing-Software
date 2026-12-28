/** What a writer must know when this browser holds their writing. */
import type { DriveState } from "../drive/driveStore";
import { unsent } from "../drive/words";
import type { BrowserFacts } from "./browserFacts";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const ONLY_COPY = "This browser holds the only copy of your writing.";
export const LOW_SPACE = "This browser is nearly out of room.";
export const SAFARI =
  "Safari may remove this writing seven days after you last use this page; an app you add to the Dock or Home Screen " +
  "starts empty, so save a copy here and open it there.";
export const NOT_PROMISED = "This browser has not promised to keep your writing.";
export const OFFLINE = "You are offline; everything still saves in this browser.";

/** The foot of the Projects page: where the writing is, by the state of Google Drive. */
export function storageNote(drive: DriveState | null = null): string {
  if (!drive?.account) return "Stored in this browser only -- save a copy now and then.";
  if (drive.phase === "reconnect" || drive.phase === "signing-in")
    return "Kept in this browser -- reconnect Google Drive to send your changes.";
  if (drive.phase === "unavailable") return "Kept in this browser -- Google Drive cannot be reached just now.";
  const projects = Object.values(drive.projects);
  if (projects.some(unsent)) return "Kept in this browser -- some changes are not in Google Drive yet.";
  if (drive.phase !== "on" || !drive.looked) return "Kept in this browser -- looking at Google Drive…";
  if (projects.some((p) => p.state === "not-in-drive")) return "Kept in this browser -- not every project is in Google Drive.";
  return "Kept in this browser and in your Google Drive.";
}

const cut = (title: string) => (title.length > 40 ? `${[...title].slice(0, 40).join("").trimEnd()}…` : title);

/**
 * The sentences of the one notice, three at most, or it is gone before it is read. None at all when the browser has
 * promised to keep the writing, no project lacks a copy, and there is room.
 */
export function webWarnings({ projects, safari, online, estimate, persisted }: BrowserFacts, now = Date.now()): string[] {
  if (!projects.length) return [];
  // A browser never says whether a file was kept, so one that was handed over within the week has to do.
  const bare = projects.filter(({ lastCopy, updatedAt, asBrought }) => !asBrought && (!lastCopy ||
    (now - Date.parse(lastCopy.at) > WEEK_MS && Date.parse(updatedAt) > Date.parse(lastCopy.at))));
  const said: string[] = [];
  if (projects.every((p) => !p.lastCopy && !p.asBrought)) said.push(ONLY_COPY);
  if (bare.length === 1) said.push(`“${cut(bare[0].title)}” has changes with no copy.`);
  if (bare.length > 1) said.push(`${bare.length} projects have changes with no copy.`);
  if (estimate && estimate.used > 0.8 * estimate.quota) said.push(LOW_SPACE);
  if (persisted === false) said.push(safari ? SAFARI : NOT_PROMISED);
  // With all four, the first goes: the second says it too.
  const most = said.slice(-3);
  // No risk, so it is only told along with one, where there is room.
  return !online && (most.length === 1 || most.length === 2) ? [...most, OFFLINE] : most;
}
