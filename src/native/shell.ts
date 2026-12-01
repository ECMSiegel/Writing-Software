import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

/** What the browser preview "opened", newest last, so specs can look. */
export type PreviewOpened =
  | { kind: "external"; target: string }
  | { kind: "reveal"; target: string }
  | { kind: "preview"; name: string; size: number };
export const previewOpened: PreviewOpened[] = [];

/** Opens a web link in the default browser. https only. */
export async function openExternal(url: string): Promise<void> {
  if (desktop) return invoke("open_external", { url });
  if (!/^https:\/\/[^\s/?#]/i.test(url) || /[\s\u0000-\u001f]/.test(url)) {
    throw new Error("Only https links can be opened.");
  }
  previewOpened.push({ kind: "external", target: url });
}
/** Shows a file in Finder; only inside the writing folder or the chosen backup folder. */
export async function revealPath(path: string): Promise<void> {
  if (desktop) return invoke("reveal_path", { path });
  previewOpened.push({ kind: "reveal", target: path });
}
/** Writes the bytes to a temporary file and opens it in the default app. */
export async function openInPreview(bytes: Uint8Array, name: string): Promise<void> {
  if (desktop) {
    await invoke("open_in_preview", { bytes: Array.from(bytes), name });
    return;
  }
  previewOpened.push({ kind: "preview", name, size: bytes.byteLength });
}
