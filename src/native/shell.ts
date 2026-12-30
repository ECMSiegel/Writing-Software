import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";
import { home } from "../storeHomes/home";
import { saveFile } from "./saveFile";
import { sendBytes } from "./sendBytes";

/** What the browser preview "opened", newest last, so specs can look. */
export type PreviewOpened =
  | { kind: "external"; target: string }
  | { kind: "reveal"; target: string }
  | { kind: "preview"; name: string; size: number }
  | { kind: "print"; name: string; size: number };
export const previewOpened: PreviewOpened[] = [];
/** The web version's print preview listens for this; the detail is a `WebPrintRequest`. */
export const WEB_PRINT_EVENT = "personal-word:web-print";
export type WebPrintRequest = { bytes: Uint8Array; name: string };
// The browser preview only: lets a spec read what the preview "opened" (never set in the Mac app or the web version).
if (home().kind === "preview") (globalThis as { __previewOpened?: PreviewOpened[] }).__previewOpened = previewOpened;

/** Opens a web link: in the default browser, or in a new tab in the web version. https only. */
export async function openExternal(url: string): Promise<void> {
  if (desktop) return invoke("open_external", { url });
  if (!/^https:\/\/[^\s/?#]/i.test(url) || /[\s\u0000-\u001f]/.test(url)) {
    throw new Error("Only https links can be opened.");
  }
  // With nothing waited for before it, so the browser still counts this as the writer's own press.
  if (home().kind === "web") return void window.open(url, "_blank", "noopener,noreferrer");
  previewOpened.push({ kind: "external", target: url });
}
/** Shows a file in Finder; only inside the writing folder or the chosen backup folder. */
export async function revealPath(path: string): Promise<void> {
  if (desktop) return invoke("reveal_path", { path });
  if (home().kind === "web") return; // A browser has no Finder.
  previewOpened.push({ kind: "reveal", target: path });
}
/** Writes the bytes to a temporary file and opens it in the default app; the web version downloads them. */
export async function openInPreview(bytes: Uint8Array, name: string): Promise<void> {
  if (desktop) {
    await sendBytes("open_in_preview", bytes, { name });
    return;
  }
  if (home().kind === "web") {
    const saved = await saveFile({ name, data: bytes, type: "application/pdf" });
    if (saved.outcome === "failed") throw new Error(saved.message);
    return;
  }
  previewOpened.push({ kind: "preview", name, size: bytes.byteLength });
}
/**
 * Prints a PDF through the Mac's own Print panel. "preview" means the panel could not be used and
 * the PDF was opened in Preview instead; "cancelled" means the panel was closed without printing.
 * The web version shows the PDF in the app's own print preview (WebPrint), which is "preview" too.
 */
export async function printPdf(
  bytes: Uint8Array,
  name: string,
): Promise<"printed" | "cancelled" | "preview"> {
  if (desktop) {
    return sendBytes("print_pdf", bytes, { name });
  }
  if (home().kind === "web") {
    window.dispatchEvent(new CustomEvent(WEB_PRINT_EVENT, { detail: { bytes, name } }));
    return "preview";
  }
  previewOpened.push({ kind: "print", name, size: bytes.byteLength });
  return "preview";
}
