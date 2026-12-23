/** Upper bound on automatic history rows, whatever the time buckets allow. */
export const HISTORY_CAP = 2000;

export type RetainedRow = {
  revision: number;
  savedAt: number;
};

/**
 * Which history revisions to keep. `rows` have `savedAt` in whole unix seconds.
 * Keeps every save from the last 10 minutes; the newest per clock-aligned
 * 5-minute window for the last day; the newest per hour beyond that; at most
 * HISTORY_CAP rows, newest first.
 */
export function retained(rows: readonly RetainedRow[], now: number): Set<number> {
  const sorted = [...rows].sort((a, b) => b.revision - a.revision);
  const windows = new Set<string>();
  const keep = new Set<number>();
  for (const { revision, savedAt } of sorted) {
    const age = now - savedAt;
    let windowKey: string | null = null;
    if (age <= 10 * 60) {
      windowKey = null;
    } else if (age <= 24 * 60 * 60) {
      windowKey = `300:${Math.floor(savedAt / 300)}`;
    } else {
      windowKey = `3600:${Math.floor(savedAt / 3600)}`;
    }
    if (windowKey === null || !windows.has(windowKey)) {
      if (windowKey !== null) windows.add(windowKey);
      keep.add(revision);
      if (keep.size === HISTORY_CAP) break;
    }
  }
  return keep;
}

export type CheckSaveInput = {
  stored: {
    revision: number;
    headerText: string;
    entryTexts: Record<string, string>;
    writeId: string;
  } | null;
  sent: {
    revision: number;
    headerText: string;
    entryTexts: Record<string, string>;
  };
  baseRevision: number | null;
  editingBase: number | null;
  attempts: readonly { writeId: string; revision: number }[];
  createOnly: boolean;
};

export type CheckSaveResult = (
  | { action: "write" | "noop" }
  | { action: "refuse"; message: string }
) & { editingBase: number | null };

const ALREADY_EXISTS_MSG =
  "A project with this identity already exists; nothing was replaced.";
const NEWER_REVISION_MSG =
  "A newer revision is already on disk. Your recovery journal has been kept.";
const OLDER_THAN_EXPECTED_MSG =
  "The saved project is older than this editor expected. Retry to save every section.";
const DID_NOT_OPEN_MSG =
  "This tab did not open this project. Reload to open it.";
const CHANGED_IN_OTHER_TAB_MSG =
  "This project was changed in another tab or window. Your writing is kept in this tab's recovery journal. Reload to open the newer copy.";

function sameSentContent(
  stored: { headerText: string; entryTexts: Record<string, string> },
  sent: { headerText: string; entryTexts: Record<string, string> },
): boolean {
  if (stored.headerText !== sent.headerText) return false;
  for (const [id, text] of Object.entries(sent.entryTexts)) {
    if (!Object.hasOwn(stored.entryTexts, id) || stored.entryTexts[id] !== text) {
      return false;
    }
  }
  return true;
}

/**
 * Decides whether a web store save should write, succeed as an idempotent no-op,
 * or refuse, and returns the updated in-memory `editingBase` after checking `writeId`.
 */
export function checkSave(input: CheckSaveInput): CheckSaveResult {
  const { stored, sent, baseRevision, attempts, createOnly } = input;
  const editingBase =
    stored !== null && attempts.some((a) => a.writeId === stored.writeId)
      ? stored.revision
      : input.editingBase;

  // Rule 3 (when no row is stored, Rules 1 and 2 cannot match).
  if (stored === null) {
    if (createOnly || (baseRevision === null && editingBase === null)) {
      return { action: "write", editingBase };
    }
    return { action: "refuse", message: OLDER_THAN_EXPECTED_MSG, editingBase };
  }

  // Rule 1: createOnly refuses when a stored row already exists.
  if (createOnly) {
    return { action: "refuse", message: ALREADY_EXISTS_MSG, editingBase };
  }

  // Rule 2: identical retry at the same revision is a no-op before any base check.
  if (stored.revision === sent.revision) {
    return sameSentContent(stored, sent)
      ? { action: "noop", editingBase }
      : { action: "refuse", message: NEWER_REVISION_MSG, editingBase };
  }

  // Rule 4: baseRevision above stored revision.
  if (baseRevision !== null && baseRevision > stored.revision) {
    return { action: "refuse", message: OLDER_THAN_EXPECTED_MSG, editingBase };
  }

  // Rule 5: sent revision below stored revision.
  if (sent.revision < stored.revision) {
    return { action: "refuse", message: NEWER_REVISION_MSG, editingBase };
  }

  // Rule 6: tab editingBase rule.
  if (editingBase === null) {
    return { action: "refuse", message: DID_NOT_OPEN_MSG, editingBase };
  }
  if (stored.revision !== editingBase) {
    return { action: "refuse", message: CHANGED_IN_OTHER_TAB_MSG, editingBase };
  }

  // Rule 7: write.
  return { action: "write", editingBase };
}

export type BlobRefCollection<K extends string | number = string> =
  | Iterable<K | null | undefined>
  | Record<string, K | null | undefined>;

function addBlobRefs<K extends string | number>(
  refs: BlobRefCollection<K>,
  used: Set<K>,
): void {
  if (
    typeof refs === "object" &&
    refs !== null &&
    Symbol.iterator in refs &&
    typeof refs[Symbol.iterator] === "function"
  ) {
    for (const key of refs) {
      if (key !== null && key !== undefined) used.add(key);
    }
    return;
  }
  for (const key of Object.values(refs as Record<string, K | null | undefined>)) {
    if (key !== null && key !== undefined) used.add(key);
  }
}

export type PlanBlobsInput<K extends string | number = string> = {
  stored: Iterable<K>;
  entries: BlobRefCollection<K>;
  history: Iterable<BlobRefCollection<K>>;
  snapshots: Iterable<BlobRefCollection<K>>;
};

/**
 * Returns the stored blob keys that no current entry, kept history row, or
 * snapshot still references.
 */
export function planBlobs<K extends string | number = string>(
  input: PlanBlobsInput<K>,
): K[] {
  const used = new Set<K>();
  addBlobRefs(input.entries, used);
  for (const row of input.history) addBlobRefs(row, used);
  for (const snap of input.snapshots) addBlobRefs(snap, used);

  const unused: K[] = [];
  const seen = new Set<K>();
  for (const key of input.stored) {
    if (!seen.has(key) && !used.has(key)) {
      seen.add(key);
      unused.push(key);
    }
  }
  return unused;
}
