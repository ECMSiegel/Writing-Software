/**
 * What this browser remembers of each project's file in Drive, one record for each project and account. A record
 * that is lost only means a second file later. `revision` and `stamp` move only once Drive has confirmed.
 */
export const ACCOUNT_KEY = "folio.drive.account";
export const MARK_PREFIX = "folio.drive.mark.";
/** Files in Drive that were replaced because they could not be read, by id, with the head they had. */
export const UNREADABLE_KEY = "folio.drive.unreadable";

export type Mark = {
  fileId?: string;
  /** The revision of the file that this browser last sent or received, and when Drive made it. */
  head?: string;
  headAt?: string;
  /** The fingerprint of what that revision holds, and of what it was made from, the latest first (shortened). */
  fp?: string;
  was?: string[];
  /** The project here as it was then. */
  revision?: number;
  stamp?: string;
  sentAt?: number;
  bytes?: number;
  /** Written before an upload and removed once it is looked at: what may have landed without this browser knowing. */
  sending?: { from?: string; fromAt?: string; fp: string; was: string[]; revision: number; stamp: string };
  /**
   * Uploads given up without knowing whether they land (their fingerprints, shortened, the latest first): one that
   * lands after all is this project's own older writing, and no other computer's.
   */
  given?: string[];
  /** This head of the file is no project file any more. `gone` stands with it. */
  damaged?: string;
  /** The file is in Drive's trash, or deleted. It is not sent again until the writer says so. */
  gone?: true;
  /** It was also changed elsewhere, and both were kept. */
  conflict?: true;
  /** A newer revision seen and not brought in yet. */
  newer?: string;
};
export type Marks = Record<string, Mark>;

export function readMarks(kv: Pick<Storage, "getItem">, id: string): Marks {
  try {
    const found: unknown = JSON.parse(kv.getItem(MARK_PREFIX + id) ?? "{}");
    return found && typeof found === "object" ? (found as Marks) : {};
  } catch {
    return {};
  }
}

/** Throws when the browser has no room: an upload that cannot be noted is not made. */
export function writeMarks(kv: Pick<Storage, "setItem">, id: string, marks: Marks): void {
  kv.setItem(MARK_PREFIX + id, JSON.stringify(marks));
}

/**
 * A save, or a project just made: it is the signed-in account's from then on. One made anew under an id that was
 * used before (a backup brought back) does not take the old project's file.
 */
export function noteSave(kv: Storage, id: string, account: string | null, made: boolean): void {
  let marks = readMarks(kv, id);
  const all = Object.values(marks);
  if (made && all.some((m) => m.fileId) && !all.some((m) => m.sending)) {
    kv.removeItem(MARK_PREFIX + id);
    marks = {};
  }
  if (account && !Object.keys(marks).length) writeMarks(kv, id, { [account]: {} });
}

/** Signed in, and the project has a file in that account's Drive (not in its trash): what is known of it. */
export function driveFile(id: string, kv: Pick<Storage, "getItem"> = globalThis.localStorage): Mark | null {
  const account = kv.getItem(ACCOUNT_KEY);
  const mark = account ? readMarks(kv, id)[account] : undefined;
  return mark?.head && !mark.gone ? mark : null;
}

/** The latest copy of a project that Drive has confirmed, for the warnings; null when there is none. */
export function driveCopy(id: string, kv: Pick<Storage, "getItem"> = globalThis.localStorage): { at: string; revision: number } | null {
  let found: { at: string; revision: number } | null = null;
  for (const { head, gone, revision, sentAt } of Object.values(readMarks(kv, id))) {
    if (!head || gone || typeof revision !== "number" || (found && found.revision >= revision)) continue;
    found = { at: new Date(sentAt ?? 0).toISOString(), revision };
  }
  return found;
}
