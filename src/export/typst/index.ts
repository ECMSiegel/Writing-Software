// The Typst PDF engine, as the app calls it (PLAN-TY D1, D4, D5): the shared document model becomes data
// (`typstData`), the fonts are planned (`planFonts`), and the Tauri command `typst_pdf` returns the PDF bytes.
// A failure reaches the writer as one of two fixed sentences; the engine's own text goes to `error.cause`
// and the console only.
import { invoke } from "@tauri-apps/api/core";
import type { AssetId, PendingAsset } from "../../assets/types";
import { withApaFormatting } from "../apaExport";
import { documentBlocks, type ExportProject } from "../document";
import { defaultFontSource, type ExportFontSource } from "../fontSource";
import { bytesToBase64 } from "./bytes";
import { typstData } from "./data";
import { planFonts } from "./fonts";

export const TYPST_FAILED =
  "The new PDF engine could not make this PDF. Choose Classic under PDF engine in the Export menu and export again.";
export const TYPST_NO_FONTS =
  "The new PDF engine could not find the fonts it needs on this Mac. Choose Classic under PDF engine in the Export menu and export again.";

/** The engine's failure ("<code>|<detail>") as the writer's one sentence. The detail is kept in `cause` and logged. */
function failure(reason: unknown): Error {
  const code = typeof reason === "string" ? reason.split("|", 1)[0] : "";
  console.error("Typst PDF engine failed:", reason);
  return new Error(code === "fonts" ? TYPST_NO_FONTS : TYPST_FAILED, { cause: reason });
}

export async function exportTypstPdf(
  source: ExportProject,
  assets: Map<AssetId, PendingAsset>,
  fontSource: ExportFontSource = defaultFontSource(),
): Promise<Blob> {
  // An APA project gets its formatted citations first; a failure keeps its own sentence.
  const project = await withApaFormatting(source);
  const model = documentBlocks(project, assets);
  try {
    const { plan, faces } = await planFonts(project, model.blocks, fontSource);
    const { data, images } = typstData(project, assets, plan, { model });
    const pdf = await invoke<ArrayBuffer>("typst_pdf", {
      data: JSON.stringify(data),
      images: images.map(bytesToBase64),
      fonts: faces.map(bytesToBase64),
    });
    return new Blob([new Uint8Array(pdf)], { type: "application/pdf" });
  } catch (reason) {
    throw failure(reason);
  }
}
