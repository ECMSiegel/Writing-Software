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

export const ALREADY_EXISTS_MSG =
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

  if (stored === null) {
    if (createOnly || (baseRevision === null && editingBase === null)) {
      return { action: "write", editingBase };
    }
    return { action: "refuse", message: OLDER_THAN_EXPECTED_MSG, editingBase };
  }

  if (createOnly) {
    return { action: "refuse", message: ALREADY_EXISTS_MSG, editingBase };
  }

  // Identical retry at the same revision is a no-op before any base check.
  if (stored.revision === sent.revision) {
    return sameSentContent(stored, sent)
      ? { action: "noop", editingBase }
      : { action: "refuse", message: NEWER_REVISION_MSG, editingBase };
  }

  if (baseRevision !== null && baseRevision > stored.revision) {
    return { action: "refuse", message: OLDER_THAN_EXPECTED_MSG, editingBase };
  }

  if (sent.revision < stored.revision) {
    return { action: "refuse", message: NEWER_REVISION_MSG, editingBase };
  }

  if (editingBase === null) {
    return { action: "refuse", message: DID_NOT_OPEN_MSG, editingBase };
  }
  if (stored.revision !== editingBase) {
    return { action: "refuse", message: CHANGED_IN_OTHER_TAB_MSG, editingBase };
  }

  return { action: "write", editingBase };
}

/**
 * Returns the stored blob keys that no current entry, kept history row, or
 * snapshot still references.
 */
export function planBlobs(stored: string[], ...named: string[][]): string[] {
  const used = new Set(named.flat());
  return stored.filter((key) => !used.has(key));
}
