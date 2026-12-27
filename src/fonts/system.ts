// Installed (system) fonts. The native app lists them with Core Text
// (src-tauri/src/sysfonts.rs); outside the native app or on any error the
// list is empty and file lookups return null, so callers fall back to
// bundled and added fonts.
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { FontFile } from "./types";

export async function listSystemFamilies(): Promise<string[]> {
  if (!isTauri()) return [];
  try {
    return await invoke<string[]>("system_font_families");
  } catch {
    return [];
  }
}

export async function systemFontFile(
  family: string,
  bold: boolean,
  italic: boolean,
): Promise<FontFile | null> {
  if (!isTauri()) return null;
  try {
    const file = await invoke<{
      data: number[];
      postscriptName: string;
      collection: boolean;
    } | null>("system_font_file", { family, bold, italic });
    if (!file || file.collection) return null;
    return {
      bytes: Uint8Array.from(file.data),
      postscriptName: file.postscriptName,
    };
  } catch {
    return null;
  }
}
