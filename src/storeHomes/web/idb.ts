/**
 * The web version's database. Nothing here touches IndexedDB until the first call. Version 1:
 *
 * | store | key | value |
 * | --- | --- | --- |
 * | projects | id | revision, savedAt (whole seconds), writeId, header (JSON text), the counts and one short line per entry |
 * | entries | projectId, id | data: the entry as it is now (JSON text) |
 * | blobs | projectId, key | data: an entry a history row or a version names; key is the sha-256 of the text |
 * | history | projectId, revision, savedAt | header and blob keys of an earlier save |
 * | snapshots | projectId, id | name, createdAt, header and blob keys of a named version |
 * | assets | projectId, id | meta and bytes of a picture, saved page or PDF |
 * | library, meta | given with the value | one value each |
 * | setAsideJournals | id | a kept recovery copy (JSON text) |
 *
 * Every key but the last three starts with the project, so clearing up one project can never reach another.
 */

import { MACHINE } from "../../machineWord";

const NAME = "folio-web";
const VERSION = 1;

export type StoreName =
  | "projects" | "entries" | "blobs" | "history" | "snapshots" | "assets" | "library" | "meta" | "setAsideJournals";

// Names only what works while a save is refused: a copy of the whole project, and a move to Recently deleted of the
// project being written, both need what is not saved yet to be saved first.
export const NO_ROOM =
  `This browser has no room left to save. Free some space on this ${MACHINE}, then try again. ` +
  "Until then, export an open project's manuscript as Word or PDF, and copy its unsaved fragments, research notes and " +
  "comments somewhere safe.";

let opened: Promise<IDBDatabase> | null = null;
const forget = () => {
  opened = null;
};

/** True for the error below, which every full browser is told as. */
export const isNoRoom = (error: unknown): boolean =>
  (error as { cause?: { name?: unknown } } | null)?.cause?.name === "QuotaExceededError";

/** A full disk in plain words; any other error as it is. */
function plain(error: unknown): unknown {
  if ((error as { name?: unknown } | null)?.name === "QuotaExceededError") return new Error(NO_ROOM, { cause: error });
  return error ?? new Error("This browser stopped before it had finished saving.");
}

function create(db: IDBDatabase) {
  db.createObjectStore("projects", { keyPath: "id" });
  db.createObjectStore("entries", { keyPath: ["projectId", "id"] });
  db.createObjectStore("blobs", { keyPath: ["projectId", "key"] });
  // savedAt is part of the key so that thinning the history reads keys only, never the headers.
  const history = db.createObjectStore("history", { keyPath: ["projectId", "revision", "savedAt"] });
  history.createIndex("blobs", "blobs", { multiEntry: true });
  const snapshots = db.createObjectStore("snapshots", { keyPath: ["projectId", "id"] });
  snapshots.createIndex("blobs", "blobs", { multiEntry: true });
  // The kind and size of a file without its bytes, which can be 25 MB.
  const assets = db.createObjectStore("assets", { keyPath: ["projectId", "id"] });
  assets.createIndex("meta", ["projectId", "id", "meta.mime", "meta.byteLength", "meta.width", "meta.height"]);
  db.createObjectStore("library");
  db.createObjectStore("meta");
  db.createObjectStore("setAsideJournals", { keyPath: "id" });
}

export function openWebDb(): Promise<IDBDatabase> {
  if (opened) return opened;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (!globalThis.indexedDB) throw new Error("This browser does not let Writing Software keep projects.");
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => create(request.result);
    request.onerror = () => reject(plain(request.error));
    request.onsuccess = () => {
      const db = request.result;
      // Another tab removes or upgrades the database: never stand in its way.
      db.onversionchange = () => {
        db.close();
        forget();
      };
      // The browser itself closed it; the next call opens it again.
      db.onclose = forget;
      resolve(db);
    };
  });
  opened = opening;
  opening.catch(forget);
  return opening;
}

/** The answer of one request. Inside a transaction nothing else may be awaited, or the browser commits what is there. */
export const ask = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Every key that starts with these parts. */
export const within = (...key: string[] | [string, number]): IDBKeyRange => IDBKeyRange.bound(key, [...key, []]);

/**
 * Runs `fn` in one transaction and answers once it is committed. If `fn` throws, or any request fails, all of it is
 * undone. Writes need no await of their own: a failed one undoes the transaction too.
 */
export function tx<T>(
  db: IDBDatabase,
  stores: StoreName[],
  mode: "readonly" | "readwrite",
  fn: (t: IDBTransaction) => Promise<T>,
): Promise<T> {
  let t: IDBTransaction;
  try {
    t = db.transaction(stores, mode, mode === "readwrite" ? { durability: "strict" } : {});
  } catch (error) {
    forget();
    return Promise.reject(plain(error));
  }
  return new Promise((resolve, reject) => {
    let result: { value: T } | null = null;
    let failure: unknown;
    // Shut by force, the browser may answer neither way; an unclear save is recognised later by its writeId.
    const shut = () => reject(plain(null));
    db.addEventListener("close", shut, { once: true });
    t.oncomplete = () => {
      db.removeEventListener("close", shut);
      if (result) resolve(result.value);
      else reject(new Error("The browser closed this save before it was finished."));
    };
    t.onabort = () => {
      db.removeEventListener("close", shut);
      reject(plain(t.error ?? failure));
    };
    const undo = (error: unknown) => {
      failure = error;
      try {
        t.abort();
      } catch {
        // it has already ended; oncomplete or onabort says how
      }
    };
    try {
      fn(t).then((value) => (result = { value }), undo);
    } catch (error) {
      undo(error);
    }
  });
}
