// Where the person stopped: the project, the section, the caret and the scroll position.
// Kept under a key of its own. Read at launch when the launch setting is "resume".

export type ResumeState = { projectId: string; sectionId: string; caret: number; scrollTop: number };

const KEY = "personal-word.resume";

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function readResume(storage: Storage = localStorage): ResumeState | null {
  try {
    const v: unknown = JSON.parse(storage.getItem(KEY) ?? "null");
    if (!v || typeof v !== "object") return null;
    const r = v as Record<string, unknown>;
    if (typeof r.projectId !== "string" || !r.projectId) return null;
    if (typeof r.sectionId !== "string") return null;
    return { projectId: r.projectId, sectionId: r.sectionId, caret: num(r.caret), scrollTop: num(r.scrollTop) };
  } catch {
    return null;
  }
}

export function writeResume(state: ResumeState, storage: Storage = localStorage): void {
  try {
    storage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage can be blocked; the place is then simply not remembered.
  }
}

/** Forget the saved place, but only when it names this project (used when that project is trashed). */
export function forgetResume(projectId: string, storage: Storage = localStorage): void {
  if (readResume(storage)?.projectId === projectId) storage.removeItem(KEY);
}

/** A caret position kept inside a document of the given size (whole number, never below zero). */
export const clampPosition = (pos: number, max: number): number =>
  Math.min(Math.max(0, Math.floor(pos)), Math.max(0, max));
