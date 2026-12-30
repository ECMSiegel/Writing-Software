import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { readLastCopy } from "../carry/lastCopy";
import type { Project } from "../model";
import { wordsOf } from "../save-queue";
import { desktop, storage } from "../storage";
import { home } from "../storeHomes/home";

export type Health = {
  /** Null when the database could not be read (a damaged file). */
  savedAt: string | null;
  /** Null when the database could not be read (a damaged file). */
  revision: number | null;
  check: string;
  safetyCopyAt: string | null;
  readableCopyCurrent: boolean;
  /** Web version only: how the last copy left, and whether the project has moved on since. */
  copyOutcome?: "saved" | "handed";
  changedSinceCopy?: boolean;
};

export async function projectHealth(id: string): Promise<Health> {
  if (desktop) {
    // While you type the readable copy waits up to a minute: written now, "Out of date" can only mean that it failed.
    const written = await storage.flushMirrors(id).then(() => true, () => false);
    // The background pass has nothing left to do for this project, so it would never take an earlier message away.
    if (written) void emit("folio:mirror-status", { id, error: null }).catch(() => {});
    const health = await invoke<Health>("project_health", { id });
    // It looks at project.json alone, and a text copy may be what failed.
    return written ? health : { ...health, readableCopyCurrent: false };
  }
  if (home().kind === "web") return webHealth(id);
  // Browser preview: saved in the browser's own storage, so only the shape is real.
  return { savedAt: new Date().toISOString(), revision: 0, check: "ok", safetyCopyAt: null, readableCopyCurrent: true };
}

async function webHealth(id: string): Promise<Health> {
  const record = readLastCopy(id);
  let project: Project | null = null;
  let check = "ok";
  try {
    project = await storage.load(id);
  } catch (e) {
    check = wordsOf(e);
  }
  const current = !!record && record.revision === project?.revision;
  return {
    savedAt: project?.updatedAt ?? null,
    revision: project?.revision ?? null,
    check,
    safetyCopyAt: record?.at ?? null,
    copyOutcome: record?.outcome,
    changedSinceCopy: !!record && !!project && !current,
    // A browser never says whether a file it was handed was kept, so only a saved one can be current.
    readableCopyCurrent: current && record.outcome === "saved",
  };
}
