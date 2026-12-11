import { isTauri } from "@tauri-apps/api/core";
import type { AssetId, PendingAsset } from "../assets/types";
import { readSetting } from "../settings/store";
import { pdfEngineSetting } from "../settings/defs/pdfEngine";
import type { ExportProject } from "./document";
import { defaultFontSource, type ExportFontSource } from "./fontSource";
import type { PdfFontBytes } from "./pdf";

export type PdfEngine = "classic" | "typst";

// The one place that picks a PDF engine. Classic (./pdf) is imported only when it runs, and Typst (./typst) only
// when it is chosen in the Mac app, so a Classic export never loads the Typst module.
export async function exportPdfChosen(
  project: ExportProject,
  injectedFontBytes?: PdfFontBytes,
  assets: Map<AssetId, PendingAsset> = new Map(),
  fontSource: ExportFontSource = defaultFontSource(),
): Promise<Blob> {
  if (readSetting(pdfEngineSetting) === "typst" && isTauri()) {
    const { exportTypstPdf } = await import("./typst");
    return exportTypstPdf(project, assets, fontSource);
  }
  const { exportPdf } = await import("./pdf");
  return exportPdf(project, injectedFontBytes, assets, fontSource);
}
