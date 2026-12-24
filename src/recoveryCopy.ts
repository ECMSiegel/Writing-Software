import { type Project, now } from "./model";
import { entryKeys, journalKey } from "./save-queue";
import type { RecoveryCopy } from "./storeHomes/types";
export type { RecoveryCopy } from "./storeHomes/types";

// Keeping and removing are two calls (CONTRACTS K1): storage.keepRecoveryCopy keeps a copy and removes nothing;
// clearJournalIfUnchanged removes the journal, and only while it is exactly the copy it is given.

export class JournalChanged extends Error {
  constructor() {
    super("The recovery journal changed since you were asked.");
  }
}
export class ReadBackMismatch extends Error {
  constructor(options?: ErrorOptions) {
    super("The saved copy did not read back the same as what was written.", options);
  }
}
/** The web view's storage refused the winner; nothing in it was changed. */
export class NoRoomToHold extends Error {
  constructor(options?: ErrorOptions) {
    super("There is not enough room to keep the chosen copy safe.", options);
  }
}

const copyOf = (of: RecoveryCopy["of"], projectId: string, header: string, keptAt: string): RecoveryCopy => ({
  format: "personal-word-recovery-copy",
  version: 1,
  of,
  projectId,
  keptAt,
  key: journalKey(projectId),
  header,
  entries: {},
});

/** The project's journal as raw text, entries no header names included; null when there is no header. */
export function collectJournal(s: Storage, id: string, keptAt = now()): RecoveryCopy | null {
  const header = s.getItem(journalKey(id));
  if (header === null) return null;
  const copy = copyOf("journal", id, header, keptAt);
  for (const key of entryKeys(s, id)) copy.entries[key] = s.getItem(key)!;
  return copy;
}

/** Entries an old crash left without a header, in the same form with an empty header; null when there are none. */
export function strayEntries(s: Storage, id: string, keptAt = now()): RecoveryCopy | null {
  const keys = s.getItem(journalKey(id)) === null ? entryKeys(s, id) : [];
  if (!keys.length) return null;
  return { ...copyOf("journal", id, "", keptAt), entries: Object.fromEntries(keys.map((key) => [key, s.getItem(key)!])) };
}

/** The saved copy, whole, in the same form. */
export const copyOfStored = (project: Project, keptAt = now()): RecoveryCopy =>
  copyOf("saved copy", project.id, JSON.stringify(project), keptAt);

/** True while the journal in storage is exactly this copy: the same texts, and no key more. */
export function journalUnchanged(s: Storage, copy: RecoveryCopy): boolean {
  return (
    copy.of === "journal" &&
    (s.getItem(copy.key) ?? "") === copy.header && // a header of "" is no header, as `recover` reads it
    Object.entries(copy.entries).every(([key, text]) => s.getItem(key) === text) &&
    entryKeys(s, copy.projectId).every((key) => Object.hasOwn(copy.entries, key))
  );
}

/** Removes the journal if it is still exactly this copy; otherwise removes nothing and answers false. */
export function clearJournalIfUnchanged(s: Storage, copy: RecoveryCopy): boolean {
  if (!journalUnchanged(s, copy)) return false;
  // The header first: a stop in between leaves entries nothing reads, never a header that names missing ones.
  s.removeItem(copy.key);
  for (const key of Object.keys(copy.entries)) s.removeItem(key);
  return true;
}

/**
 * Makes the journal hold `winner` whole, before it is written to the store, so that a stop at any later point still
 * finds it. `seen` is the journal as the choice knew it (null: there was nothing) and must already be kept.
 * Throws JournalChanged when it is another one now, NoRoomToHold when the storage refuses the winner.
 */
export function holdInJournal(
  s: Storage,
  seen: RecoveryCopy | null,
  winner: Project,
): { held: RecoveryCopy; putBack(): void } {
  const key = journalKey(winner.id);
  if (seen ? seen.key !== key || !journalUnchanged(s, seen) : s.getItem(key) !== null || entryKeys(s, winner.id).length)
    throw new JournalChanged();
  // The whole-project form, which `recover` reads without any entry key.
  const text = JSON.stringify(winner);
  const before = s.getItem(key); // null: there was no header. An empty text is one, and goes back.
  try {
    s.setItem(key, text);
  } catch (cause) {
    throw new NoRoomToHold({ cause });
  }
  return {
    // What was seen and what was just written, not a second look: what another tab writes meanwhile is not known.
    held: { ...(seen ?? copyOf("journal", winner.id, "", now())), header: text },
    putBack() {
      if (s.getItem(key) !== text) return;
      if (before === null) return s.removeItem(key);
      try {
        s.setItem(key, before);
      } catch {
        // No room for the old text: the winner stays, and `seen` was kept before this began.
      }
    },
  };
}
