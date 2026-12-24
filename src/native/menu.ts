import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { desktop } from "../storage";
import { home } from "../storeHomes/home";

export type MenuItem = {
  id: string;
  label: string;
  accelerator?: string;
  enabled: boolean;
  checked?: boolean;
  separator?: boolean;
  children?: MenuItem[];
};
export type MenuModel = { title: string; items: MenuItem[] }[];

// Browser preview stand-in: keeps the last model and lets a spec click an item.
export const previewMenu: { model: MenuModel | null } = { model: null };
const listeners = new Set<(id: string) => void>();

export async function setAppMenu(model: MenuModel): Promise<void> {
  if (desktop) return invoke("set_app_menu", { model });
  if (home().kind === "web") return; // A browser has no menu bar of ours.
  previewMenu.model = model;
}
/** Calls `handler` with the item id whenever a menu item is clicked. Returns the way to stop. */
export async function onMenuClick(handler: (id: string) => void): Promise<() => void> {
  if (desktop) return listen<string>("folio:menu", (event) => handler(event.payload));
  if (home().kind === "web") return () => {};
  listeners.add(handler);
  return () => void listeners.delete(handler);
}
/** Preview and tests only: pretend the owner clicked a menu item. */
export function clickPreviewMenu(id: string) {
  for (const handler of [...listeners]) handler(id);
}
