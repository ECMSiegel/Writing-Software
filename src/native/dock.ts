import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

export type DockRecent = { id: string; title: string };

/** Sends the recent projects (the File > Open Recent list) to the Dock icon's menu. */
export async function setDockRecent(items: DockRecent[]): Promise<void> {
  if (desktop) return invoke("set_dock_recent", { items });
}
