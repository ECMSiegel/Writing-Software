import { isTauri } from "@tauri-apps/api/core";
import type { AssetId, PendingAsset } from "../assets/types";
import { readSetting } from "../settings/store";
import { pdfEngineSetting } from "../settings/defs/pdfEngine";
import type { ExportProject } from "./document";
import { defaultFontSource, type ExportFontSource } from "./fontSource";
import type { PdfFacts, PdfFontBytes } from "./pdf";

export type PdfEngine = "classic" | "typst";

// The one place that picks a PDF engine. Typst (./typst) is the default in the Mac app; a browser always runs
// Classic (./pdf), and each module is imported only when it runs.
export function chosenPdfEngine(): PdfEngine {
  return readSetting(pdfEngineSetting) === "typst" && isTauri() ? "typst" : "classic";
}

export async function exportPdfChosen(
  project: ExportProject,
  injectedFontBytes?: PdfFontBytes,
  assets: Map<AssetId, PendingAsset> = new Map(),
  fontSource: ExportFontSource = defaultFontSource(),
  onFacts?: (facts: PdfFacts) => void,
): Promise<Blob> {
  if (chosenPdfEngine() === "typst") {
    const { exportTypstPdf } = await import("./typst");
    return exportTypstPdf(project, assets, fontSource, onFacts);
  }
  const { exportPdf } = await import("./pdf");
  return exportPdf(project, injectedFontBytes, assets, fontSource, onFacts);
}
