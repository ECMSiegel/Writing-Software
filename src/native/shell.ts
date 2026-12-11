import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

/** What the browser preview "opened", newest last, so specs can look. */
export type PreviewOpened =
  | { kind: "external"; target: string }
  | { kind: "reveal"; target: string }
  | { kind: "preview"; name: string; size: number }
  | { kind: "print"; name: string; size: number };
export const previewOpened: PreviewOpened[] = [];
// The browser preview only: lets a spec read what the preview "opened" (never set in the Mac app).
if (!desktop) (globalThis as { __previewOpened?: PreviewOpened[] }).__previewOpened = previewOpened;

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
/**
 * Prints a PDF through the Mac's own Print panel. "preview" means the panel could not be used and
 * the PDF was opened in Preview instead; "cancelled" means the panel was closed without printing.
 */
export async function printPdf(
  bytes: Uint8Array,
  name: string,
): Promise<"printed" | "cancelled" | "preview"> {
  if (desktop) {
    return invoke("print_pdf", { bytes: Array.from(bytes), name });
  }
  previewOpened.push({ kind: "print", name, size: bytes.byteLength });
  return "preview";
}
