import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";
import { home } from "../storeHomes/home";

export type DockRecent = { id: string; title: string };

/** What the browser preview "set": the last recent list sent for the Dock icon's menu. */
export const previewDockRecent: { list: DockRecent[] } = { list: [] };

/** Sends the recent projects (the File > Open Recent list) to the Dock icon's menu. */
export async function setDockRecent(items: DockRecent[]): Promise<void> {
  if (desktop) return invoke("set_dock_recent", { items });
  if (home().kind === "web") return;
  previewDockRecent.list = items.map((i) => ({ ...i }));
}
