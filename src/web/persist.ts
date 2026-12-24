/** What this browser promises about the writing it keeps, and how much room it takes. */
import { ask, openWebDb, tx } from "../storeHomes/web/idb";

export type Persistence = "granted" | "denied" | "unsupported";

let asked: Promise<Persistence> | null = null;

/** Asks the browser not to clear this site's storage. Once: the answer is kept in the `meta` store. It never throws. */
export function requestPersistence(): Promise<Persistence> {
  return (asked ??= askOnce().catch((): Persistence => {
    asked = null;
    return "unsupported";
  }));
}

async function askOnce(): Promise<Persistence> {
  const db = await openWebDb();
  const kept: Persistence | undefined = await tx(db, ["meta"], "readonly", (t) => ask(t.objectStore("meta").get("persist")));
  if (kept) return kept;
  if (!navigator.storage?.persist) return "unsupported";
  const answer = (await navigator.storage.persist()) ? "granted" : "denied";
  await tx(db, ["meta", "projects"], "readwrite", async (t) => {
    // An answer can come long after it was asked for: into an emptied database nothing is written.
    if (await ask(t.objectStore("projects").count())) t.objectStore("meta").put(answer, "persist");
  });
  return answer;
}

/** Whether the browser keeps this site's storage when room runs low; null when it does not say. */
export async function persisted(): Promise<boolean | null> {
  try {
    return (await navigator.storage?.persisted?.()) ?? null;
  } catch {
    return null;
  }
}

export async function storageEstimate(): Promise<{ used: number; quota: number } | null> {
  try {
    const { usage, quota } = (await navigator.storage?.estimate?.()) ?? {};
    return usage === undefined || quota === undefined ? null : { used: usage, quota };
  } catch {
    return null;
  }
}
