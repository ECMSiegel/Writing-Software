/** What this browser is and what it holds, for the warnings (card O14). Nothing here changes anything. */
import { type LastCopy, readLastCopy } from "../carry/lastCopy";
import type { Summary } from "../model";
import { storage } from "../storage";
import { persisted, storageEstimate } from "./persist";

export type BrowserFacts = {
  /** Safari in a window of its own, not added to the Dock or the Home Screen. */
  safari: boolean;
  online: boolean;
  estimate: { used: number; quota: number } | null;
  persisted: boolean | null;
  projects: (Pick<Summary, "title" | "updatedAt"> & { lastCopy: LastCopy | null })[];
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

export async function readBrowserFacts(): Promise<BrowserFacts> {
  const [estimate, kept, { projects }] = await Promise.all([storageEstimate(), persisted(), storage.list()]);
  return {
    safari: isSafari() && !matchMedia("(display-mode: standalone)").matches,
    online: navigator.onLine,
    estimate,
    persisted: kept,
    projects: projects.map(({ id, title, updatedAt }) => ({ title, updatedAt, lastCopy: readLastCopy(id) })),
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
