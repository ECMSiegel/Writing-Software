import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

export async function setDockIcon(png: Uint8Array): Promise<void> {
  if (desktop) return invoke("set_dock_icon", { png: Array.from(png) });
}
