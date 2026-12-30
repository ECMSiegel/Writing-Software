/** What this browser is and what it holds, for the warnings. */
import { hasJournal } from "../app/sessionState";
import { type LastCopy, readCameIn, readLastCopy } from "../carry/lastCopy";
import { readSync } from "../carry/sync";
import type { Summary } from "../model";
import { storage } from "../storage";
import { persisted, storageEstimate } from "./persist";

export type BrowserFacts = {
  /** Safari in a window of its own, not added to the Dock or the Home Screen. */
  safari: boolean;
  online: boolean;
  estimate: { used: number; quota: number } | null;
  persisted: boolean | null;
  /** `asBrought`: nothing was changed since it was brought in from a file, so that file is a copy of it. */
  projects: (Pick<Summary, "title" | "updatedAt"> & { lastCopy: LastCopy | null; asBrought?: boolean })[];
};

/** To the end of the name: Chrome, Firefox and an app's own browser on a phone put another in it. */
const isSafari = () => /Version\/[\d.]+ (Mobile\/\w+ )?Safari\/[\d.]+$/.test(navigator.userAgent);

/** What WebKit gives a session that is forgotten at its end; an ordinary one gets far more. */
const PRIVATE_QUOTA = 1000 * 1024 * 1024;

/** Only for Safari is there a sure sign: such a window has no file system, and little room. Any doubt is a no. */
export async function isPrivateWindow(): Promise<boolean> {
  if (!isSafari()) return false;
  try {
    await navigator.storage.getDirectory();
    return false;
  } catch (e) {
    return (e as Error).name === "UnknownError" && ((await storageEstimate())?.quota ?? Infinity) <= PRIVATE_QUOTA;
  }
}

function asBroughtIn({ id, revision }: Summary): boolean {
  const brought = readSync(id);
  // What waits in the recovery journal was changed since, though the stored revision does not say so.
  return revision === (brought?.receivedFp ? brought.revision : readCameIn(id)) && !hasJournal(id);
}

export async function readBrowserFacts(): Promise<BrowserFacts> {
  const [estimate, kept, { projects }] = await Promise.all([storageEstimate(), persisted(), storage.list()]);
  return {
    safari: isSafari() && !matchMedia("(display-mode: standalone)").matches,
    online: navigator.onLine,
    estimate,
    persisted: kept,
    projects: projects.map((project) =>
      ({ title: project.title, updatedAt: project.updatedAt, lastCopy: readLastCopy(project.id), asBrought: asBroughtIn(project) })),
  };
}

/** What this tab has done, until it is closed; where session storage is refused, until the page is loaded anew. */
export function doneThisSession(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
export function noteDone(key: string): void {
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    // asked or told again after a reload
  }
}
