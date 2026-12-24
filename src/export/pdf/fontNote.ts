import { isTauri } from "@tauri-apps/api/core";
import { customTypeface } from "../../editor/documentFont";
import { defaultFontSource, type ExportFontSource } from "../fontSource";
import { pdfTypefaceVerdict } from "./typeface";

export async function pdfFontNote(
  family: string | undefined,
  engine: "classic" | "typst",
  source?: ExportFontSource,
): Promise<null | { used: string; reason: string }> {
  const chosen = customTypeface(family);
  if (!chosen) return null;

  const resolved = await (source ?? defaultFontSource()).resolve(chosen, false, false).catch(() => null);
  const verdict = pdfTypefaceVerdict(chosen, resolved);
  if (verdict.ok) return null;

  return {
    used: engine === "typst" ? "Times New Roman" : "Times New Roman (as Tinos)",
    reason: !isTauri() && !resolved
      ? "this browser cannot read installed fonts; add the font with Add font..."
      : verdict.reason,
  };
}
