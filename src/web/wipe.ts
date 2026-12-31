/**
 * "Remove everything from this browser" (CONTRACTS K2.4). Nothing is deleted until every check has passed, and
 * every stop before that releases the hold on typing and the hand-over refusal.
 */
import { atWork } from "../app/atWork";
import { holdEdits, NOT_SAVED_YET, saveEverything, STILL_TYPING } from "../app/saveGate";
import { collectJournal, strayEntries } from "../recoveryCopy";
import { wordsOf } from "../save-queue";
import { storage } from "../storage";
import type { RecoveryCopy } from "../storeHomes/types";
import { openWebDb } from "../storeHomes/web/idb";
import { refuseHandoff } from "./handoff";
import { everythingRemoved } from "./leaving";

/** How long a save, or the emptying of the database, may wait; an answer after that is ignored. */
const WAIT_MS = 10_000;
const BLOCKED = "Close the other tab of Writing Software, then try again.";
const AT_WORK = "Something is still being saved, exported or imported. Press Remove everything again when it is done.";
const TOO_SLOW = "Nothing was removed: saving your writing took too long. " + BLOCKED;

/** A stop with its own sentence; any other error is said after "Nothing was removed:". */
class Stop extends Error {}

/** The localStorage keys the wipe removes. */
export const wipeKeys = (keys: string[]): string[] =>
  keys.filter((key) => key.startsWith("folio.") || key.startsWith("personal-word."));

/** Every journal in storage, raw, one for each project; sections with no header are one too, with `header: ""`. */
export function leftoverJournals(journal: Storage): RecoveryCopy[] {
  const ids = new Set<string>();
  for (const key of Object.keys(journal)) {
    const header = /^folio\.recovery\.(.*)$/s.exec(key);
    const section = /^folio\.recovery-entry\.([^.]*)\./.exec(key);
    if (header ?? section) ids.add((header ?? section)![1]);
  }
  return [...ids].flatMap((id) => collectJournal(journal, id) ?? strayEntries(journal, id) ?? []);
}

/** The same writing: the same project's header and the same sections, whenever they were read. */
const textOf = ({ projectId, header, entries }: RecoveryCopy) =>
  JSON.stringify([projectId, header, Object.entries(entries).sort()]);

function within<T>(work: Promise<T>, tooSlow: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Stop(tooSlow)), WAIT_MS);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** "“T” has changes that were never saved." for each, and what to do about it. */
async function namedStop(left: RecoveryCopy[]): Promise<string> {
  // Named by the stored project's title; one that is not stored, by its journal's.
  const listed = await within(storage.list().then((l) => l.projects, () => []), TOO_SLOW);
  const names = left.map(({ projectId, header }) => {
    let title: unknown = listed.find((p) => p.id === projectId)?.title;
    try {
      title ??= JSON.parse(header).title;
    } catch {
      // damaged or absent: it has no title to give
    }
    return typeof title === "string" && title.trim() ? `“${title}”` : "A project that cannot be read";
  });
  return `${names.map((name) => `${name} has changes that were never saved.`).join(" ")} ` +
    "Save a copy of them, or press Remove everything again to lose them.";
}

/**
 * Clears every store in one transaction, all or nothing. The database is emptied and never deleted: a deletion that
 * is blocked cannot be called back, and would run later under a writer who has gone on typing.
 */
async function emptyDatabase(): Promise<void> {
  const db = await openWebDb();
  const t = db.transaction([...db.objectStoreNames], "readwrite", { durability: "strict" });
  await new Promise<void>((resolve, reject) => {
    let thrown: unknown;
    /** False when it is already finishing; its own event then says how it ended. */
    const abort = () => {
      try {
        t.abort();
        return true;
      } catch {
        return false;
      }
    };
    // Once aborted it can never be committed, so this answers at once: WebKit holds the abort event back until the
    // other tab lets go. Otherwise only the transaction's own two events say whether anything was removed.
    const timer = setTimeout(() => {
      if (abort()) reject(new Stop(BLOCKED));
    }, WAIT_MS);
    t.oncomplete = () => {
      clearTimeout(timer);
      resolve();
    };
    t.onabort = () => {
      clearTimeout(timer);
      reject(thrown ?? t.error ?? new Error("the browser stopped."));
    };
    try {
      for (const name of db.objectStoreNames) t.objectStore(name).clear();
    } catch (e) {
      thrown = e;
      abort();
    }
  });
}

/** Empties another of this site's databases, if it is there. */
const emptyOther = (name: string) =>
  new Promise<void>((resolve) => {
    const request = indexedDB.open(name);
    // Not there: opening must not make it.
    request.onupgradeneeded = () => request.transaction!.abort();
    request.onerror = request.onblocked = () => resolve();
    request.onsuccess = () => {
      const db = request.result;
      const done = () => {
        db.close();
        resolve();
      };
      if (!db.objectStoreNames.length) return done();
      const t = db.transaction([...db.objectStoreNames], "readwrite");
      t.oncomplete = t.onabort = done;
      for (const store of db.objectStoreNames) t.objectStore(store).clear();
    };
  });

/** Added fonts, pictures of the old browser preview, the site's caches, workers and login: none of them holds writing. */
const emptyTheRest = () =>
  Promise.allSettled([
    // This browser's Google login too. Through the store, which lets no request on its way renew it.
    import("../drive/driveStore").then((m) => m.driveStore.signOut()),
    emptyOther("personal-word.fonts"),
    emptyOther("personal-word-browser-assets"),
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("ws-")) await caches.delete(key);
    })(),
    (async () => {
      for (const worker of await navigator.serviceWorker.getRegistrations()) await worker.unregister();
    })(),
  ]);

// Every page of the web version loads this file (the settings list imports it), the other tabs' gate page too: after a
// wipe those load anew. They wait, so that the tab that wiped is the one that gets the writer's lock back.
let wiped: BroadcastChannel | null = null;
// A copy that the gate page is still making leaves first.
const loadAnew = (): unknown => (atWork() ? setTimeout(loadAnew, 1000) : location.reload());
if (import.meta.env.VITE_FOLIO_HOME === "web")
  try {
    wiped = new BroadcastChannel("folio.wiped");
    wiped.onmessage = () => setTimeout(loadAnew, 3000);
  } catch {
    // This browser refuses its storage: the start-up says so (WriterGate).
  }

/**
 * `shown` is the unsaved journals the writer has been told of by name; a journal that is not among them stops the
 * removal, and the answer carries all of them to pass next time. It answers only when it stopped: on success the
 * page reloads.
 */
export async function removeEverything(shown: RecoveryCopy[]): Promise<{ message: string; unsaved?: RecoveryCopy[] }> {
  const allowHandoff = refuseHandoff("This tab is removing everything.");
  let release: (() => void) | null = null;
  const stop = (message: string, unsaved?: RecoveryCopy[]) => {
    release?.();
    allowHandoff();
    return { message, unsaved };
  };
  try {
    if (atWork()) return stop(AT_WORK);
    release = await holdEdits();
    if (!release) return stop(STILL_TYPING);
    const all = await within(saveEverything(), TOO_SLOW);
    if (!all.saved) {
      // Writing left from before, in a tab not opened since, saves only when that tab is opened.
      const hint = all.message.includes(NOT_SAVED_YET) ? " Open that project's tab, then try again." : "";
      return stop(all.message + hint);
    }
    if (atWork()) return stop(AT_WORK);
    const left = leftoverJournals(localStorage);
    const known = new Set(shown.map(textOf));
    if (left.some((copy) => !known.has(textOf(copy)))) return stop(await namedStop(left), left);
    await emptyDatabase();
  } catch (e) {
    return stop(e instanceof Stop ? e.message : `Nothing was removed: ${wordsOf(e)}`);
  }
  // The writing is gone. Nothing stops from here, and the hold stays on until the page has ended.
  try {
    for (const key of wipeKeys(Object.keys(localStorage))) localStorage.removeItem(key);
    await within(emptyTheRest(), "").catch(() => {});
  } finally {
    wiped?.postMessage(null);
    everythingRemoved();
    location.reload();
  }
  return new Promise(() => {});
}
