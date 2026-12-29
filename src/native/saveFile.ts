import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { toBase64 } from "../assets/assets";
import { safeFilename } from "../export/document";
import { desktop } from "../storage";

type FileRequest = {
  name: string;
  data: string | Uint8Array;
  type: string;
  filters?: { name: string; extensions: string[] }[];
};

export type SaveResult =
  | { outcome: "saved"; path: string }
  | { outcome: "handed" }
  | { outcome: "cancelled" }
  | { outcome: "failed"; message: string };

/**
 * For an app on an iPad's Home Screen, where a download opens a preview that cannot be left (WebKit bugs 236943 and
 * 290847): the share sheet, with its "Save to Files". What it answers is what became of the file, so it waits for a
 * second press where one is needed.
 */
async function share(file: File, again = false): Promise<SaveResult> {
  try {
    await navigator.share({ files: [file] });
    return { outcome: "handed" };
  } catch (error) {
    const { name } = error as Error;
    if (name === "AbortError") return { outcome: "cancelled" };
    // Making the file outlasted the press that asked for it, and the sheet opens only from a press.
    if (name === "NotAllowedError" && !again) {
      const { pressToSave } = await import("../web/pressToSave");
      return pressToSave<SaveResult>(file.name, () => share(file, true), { outcome: "cancelled" });
    }
    return { outcome: "failed", message: "The share sheet did not open, so the file was not saved." };
  }
}

/**
 * An iPad's Home Screen app. `navigator.standalone` is also true of a site in a Mac's Dock, where a download works; the
 * main pointer is coarse on every iPad, also with a trackpad, and on no Mac.
 */
const homeScreenApp = () => !!(globalThis.navigator as { standalone?: boolean } | undefined)?.standalone
  && matchMedia("(pointer: coarse)").matches;

export async function saveFile({ name, data, type, filters }: FileRequest): Promise<SaveResult> {
  try {
    if (desktop) {
      // The Mac's window reads a slash in the name as a folder, and suggests only what follows it.
      const path = await save({ defaultPath: safeFilename(name), filters });
      if (!path) return { outcome: "cancelled" };
      if (typeof data === "string") await invoke("export_file", { path, data });
      else await invoke("export_bytes", data, { headers: { path: toBase64(new TextEncoder().encode(path)) } });
      return { outcome: "saved", path };
    }

    // The browser can accept the download without the writer keeping it.
    const blob = new Blob([typeof data === "string" ? data : new Uint8Array(data)], { type });
    if (homeScreenApp()) {
      const file = new File([blob], name, { type });
      if (navigator.canShare?.({ files: [file] })) return await share(file);
    }
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      return { outcome: "handed" };
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch (error) {
    return { outcome: "failed", message: error instanceof Error ? error.message : String(error) };
  }
}

/** A JSON file saved for the writer: false when the save was cancelled; a refused write throws its reason. */
export async function saveJson(name: string, data: string): Promise<boolean> {
  const result = await saveFile({ name, data, type: "application/json" });
  if (result.outcome === "failed") throw result.message;
  return result.outcome !== "cancelled";
}
