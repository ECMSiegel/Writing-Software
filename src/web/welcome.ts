/** The Welcome project: brought in on a first visit, and by "About" in Settings. */
import { bringBack, type BringBackUi } from "../carry/bringBack";
import { storage } from "../storage";
import { home } from "../storeHomes/home";

/** Under `folio.web.`, so "Remove everything" forgets it. Holds the Welcome project's id, or "" where none was brought. */
const WELCOMED = "folio.web.welcomed";
/** Put into the build from web/welcome (web/build/shell.ts). */
const FILE = "/welcome.pwproject";

export function welcomedId(): string | null {
  try {
    return localStorage.getItem(WELCOMED);
  } catch {
    return "";
  }
}
/**
 * The tab keeps its own note: "Remove everything" loads the tab anew and leaves session storage, and nothing is to be
 * put back into a browser that was just emptied.
 */
function noteTab(): void {
  try {
    sessionStorage.setItem(WELCOMED, "1");
  } catch {
    // Refused storage: welcomedId says nobody is to be welcomed.
  }
}
function note(id: string): void {
  noteTab();
  try {
    localStorage.setItem(WELCOMED, id);
  } catch {
    // Full storage: a later visit finds a project here, and welcomes nobody.
  }
}
function removedInTab(): boolean {
  try {
    return sessionStorage.getItem(WELCOMED) === "1";
  } catch {
    return false;
  }
}

/** Nothing stored and never welcomed. A writer who has something is noted, so that deleting it brings no welcome. */
export async function isFirstVisit(): Promise<boolean> {
  if (welcomedId() !== null) {
    noteTab();
    return false;
  }
  if (removedInTab()) return false;
  const [{ projects }, aside] = await Promise.all([storage.list(), home().listAside()]);
  if (!projects.length && !aside.items.length && !aside.unreadable) return true;
  note("");
  return false;
}

/** Brings the file in as any complete project file comes in. False: it could not be had. */
export async function bringWelcome(open: (id: string) => Promise<void>, ui: BringBackUi): Promise<boolean> {
  const answer = await fetch(FILE).catch(() => null);
  const bytes = answer?.ok ? await answer.blob().catch(() => null) : null;
  if (!bytes) return false;
  await bringBack(new File([bytes], "welcome.pwproject"), (id) => {
    note(id);
    return open(id);
  }, ui);
  return true;
}
