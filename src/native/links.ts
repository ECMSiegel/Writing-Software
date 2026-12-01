import { listen } from "@tauri-apps/api/event";
import { desktop } from "../storage";

// Links opened with the app arrive as the event "folio:open-link" (macOS Opened event).
const listeners = new Set<(urls: string[]) => void>();

/** Calls `handler` with the URL strings whenever the Mac opens a link with the app. */
export async function onOpenLink(handler: (urls: string[]) => void): Promise<() => void> {
  if (desktop) return listen<string[]>("folio:open-link", (event) => handler(event.payload));
  listeners.add(handler);
  return () => void listeners.delete(handler);
}
/** Preview and tests only: pretend the Mac opened these links with the app. */
export function previewOpenLink(urls: string[]) {
  for (const handler of [...listeners]) handler(urls);
}
