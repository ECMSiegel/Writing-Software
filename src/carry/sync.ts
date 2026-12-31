/**
 * What this app or browser last brought a project into step with, kept in its own local storage and nowhere else.
 * A record that is lost or unreadable only means a later import offers less.
 */
export type SyncRecord = {
  originId: string;
  /** The local project's revision then. */
  revision: number;
  /** The fingerprint of the file last brought in, if any. */
  receivedFp?: string;
  /** The revision at which the project held what that file holds. Unlike `revision`, a copy saved later does not move it. */
  asReceived?: number;
  /** The file is one in Drive: whether it is still there is told by Drive's own marks (drive/marks.ts). */
  drive?: true;
};

const key = (projectId: string) => "folio.carry.sync." + projectId;

export function readSync(projectId: string): SyncRecord | null {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(key(projectId)) ?? "null");
    const r = found as SyncRecord;
    return r && typeof r.originId === "string" && typeof r.revision === "number" &&
      (r.receivedFp === undefined || typeof r.receivedFp === "string")
      ? r
      : null;
  } catch {
    return null;
  }
}

export function writeSync(projectId: string, record: SyncRecord): void {
  try {
    localStorage.setItem(key(projectId), JSON.stringify(record));
  } catch {
    // Full storage: the file is already saved, and a missing record is safe.
  }
}
