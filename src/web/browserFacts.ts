/** What this browser is and what it holds, for the warnings. */
import { hasJournal } from "../app/sessionState";
import { type LastCopy, readCameIn, readLastCopy } from "../carry/lastCopy";
import { readSync } from "../carry/sync";
import { driveCopy } from "../drive/marks";
import type { Summary } from "../model";
import { storage } from "../storage";
import { home } from "../storeHomes/home";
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

/** The revision at which a project was brought in from a file on this computer, or null. */
function cameAt(id: string): number | null {
  const brought = readSync(id);
  return brought?.receivedFp && !brought.drive ? brought.revision : readCameIn(id);
}

/** True while the project is at one of these revisions, at which a copy of it is elsewhere. */
async function still(id: string, ...revisions: (number | null | undefined)[]): Promise<boolean> {
  // What waits in the recovery journal was changed since, though the stored revision does not say so.
  if (revisions.every((r) => r == null) || hasJournal(id)) return false;
  const now = (await home().loadRaw(id).catch(() => null))?.revision;
  return now !== undefined && revisions.includes(now);
}

/** Nothing was changed since the project was brought in. */
export const broughtIn = (id: string): Promise<boolean> => still(id, cameAt(id));

/** The Welcome project (web/welcome.ts) as it was brought in: nothing of the writer's own. */
export const untouchedWelcome = async (id: string): Promise<boolean> =>
  globalThis.localStorage?.getItem("folio.web.welcomed") === id && broughtIn(id);

export async function readBrowserFacts(): Promise<BrowserFacts> {
  const [estimate, kept, { projects }] = await Promise.all([storageEstimate(), persisted(), storage.list()]);
  const welcome = await Promise.all(projects.map(({ id }) => untouchedWelcome(id)));
  return {
    safari: isSafari() && !matchMedia("(display-mode: standalone)").matches,
    online: navigator.onLine,
    estimate,
    persisted: kept,
    projects: await Promise.all(projects.filter((_, i) => !welcome[i]).map(async ({ id, title, updatedAt }) => {
      // What Drive has confirmed counts as a copy, as one saved by the writer does.
      const kept = driveCopy(id);
      const saved = readLastCopy(id);
      const lastCopy = kept && !(saved && saved.at > kept.at) ? { ...kept, outcome: "saved" as const } : saved;
      return { title, updatedAt, lastCopy, asBrought: await still(id, cameAt(id), kept?.revision) };
    })),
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
