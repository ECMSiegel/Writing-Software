import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

/** What the browser preview "set": how many times, and the last bytes. */
export const previewDockIcon: { size: number; last: Uint8Array | null } = { size: 0, last: null };

export async function setDockIcon(png: Uint8Array): Promise<void> {
  if (desktop) return invoke("set_dock_icon", { png: Array.from(png) });
  previewDockIcon.size += 1;
  previewDockIcon.last = png;
}
