import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { toBase64 } from "../assets/assets";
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

export async function saveFile({ name, data, type, filters }: FileRequest): Promise<SaveResult> {
  try {
    if (desktop) {
      const path = await save({ defaultPath: name, filters });
      if (!path) return { outcome: "cancelled" };
      if (typeof data === "string") await invoke("export_file", { path, data });
      else await invoke("export_bytes", data, { headers: { path: toBase64(new TextEncoder().encode(path)) } });
      return { outcome: "saved", path };
    }

    // The browser can accept the download without the writer keeping it.
    const blob = new Blob([typeof data === "string" ? data : new Uint8Array(data)], { type });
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
