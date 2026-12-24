import { type LibraryState, parseLibrary } from "../../library/folders";
import { ask, openWebDb, tx } from "./idb";

// The Projects page's folders in the web version: the one row of the `library` store.

/** `rev` counts the writes; `previous` is the text before this one, which was readable. */
export type LibraryRow = { rev: number; data: string; previous: string | null };

const KEY = "library";
/** As the Mac's store (store.rs, write_library). */
const LIMIT = 1_048_576;

/** `expectedRev` is the rev this tab read; null means it has read nothing. */
export function checkLibraryWrite(
  stored: LibraryRow | undefined,
  expectedRev: number | null,
  nextText: string,
): { ok: true; next: LibraryRow } | { ok: false; message: string } {
  const refuse = (message: string) => ({ ok: false, message }) as const;
  if ((stored?.rev ?? 0) !== expectedRev) return refuse("The project list was changed somewhere else. Reload to see it.");
  if (stored)
    try {
      parseLibrary(JSON.parse(stored.data));
    } catch {
      return refuse("The saved project list cannot be read, so it was left as it is.");
    }
  if (new TextEncoder().encode(nextText).length > LIMIT)
    return refuse("The project list is larger than 1 MB; nothing was saved.");
  return { ok: true, next: { rev: (stored?.rev ?? 0) + 1, data: nextText, previous: stored?.data ?? null } };
}

/**
 * Moves only when this tab reads or writes. A refused write leaves it: the page still shows the older list, so its next
 * change must be refused too, until it reads again.
 */
let readRev: number | null = null;

export async function readLibrary(): Promise<unknown> {
  const row: LibraryRow | undefined = await tx(await openWebDb(), ["library"], "readonly", (t) =>
    ask(t.objectStore("library").get(KEY)));
  // A text that cannot be read throws: answering "none" would let the page write over it.
  const value: unknown = row ? JSON.parse(row.data) : null;
  readRev = row?.rev ?? 0;
  return value;
}

export async function writeLibrary(state: LibraryState): Promise<void> {
  const text = JSON.stringify(state);
  const next = await tx(await openWebDb(), ["library"], "readwrite", async (t) => {
    const store = t.objectStore("library");
    const answer = checkLibraryWrite(await ask(store.get(KEY)), readRev, text);
    // The name tells the Projects page to say these words and not its own.
    if (!answer.ok) throw Object.assign(new Error(answer.message), { name: "LibraryRefused" });
    store.put(answer.next, KEY);
    return answer.next;
  });
  readRev = next.rev;
}
