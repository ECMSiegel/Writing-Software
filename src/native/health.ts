import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

export type Health = {
  savedAt: string;
  revision: number;
  check: string;
  safetyCopyAt: string | null;
  readableCopyCurrent: boolean;
};

export async function projectHealth(id: string): Promise<Health> {
  if (desktop) return invoke<Health>("project_health", { id });
  // Browser preview: saved in the browser's own storage, so only the shape is real.
  return { savedAt: new Date().toISOString(), revision: 0, check: "ok", safetyCopyAt: null, readableCopyCurrent: true };
}
