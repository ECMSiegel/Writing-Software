// The Typst PDF engine, as the app calls it (PLAN-TY D1, D4, D5): the shared document model becomes data
// (`typstData`), the fonts are planned (`planFonts`), and the Tauri command `typst_pdf` returns the front-page count
// (four bytes) and then the PDF bytes.
// A failure reaches the writer as one of two fixed sentences followed by the engine's reason in brackets
// ("(compile: ...)", at most 160 characters); the full text also goes to `error.cause` and the console.
import { invoke } from "@tauri-apps/api/core";
import type { AssetId, PendingAsset } from "../../assets/types";
import { withApaFormatting } from "../apaExport";
import { documentBlocks, type ExportProject } from "../document";
import { defaultFontSource, type ExportFontSource } from "../fontSource";
import { bytesToBase64 } from "./bytes";
import { typstData } from "./data";
import { planFonts } from "./fonts";

export const TYPST_FAILED =
  "The new PDF engine could not make this PDF. Choose Classic under PDF engine in Settings > Writing and export again.";
export const TYPST_NO_FONTS =
  "The new PDF engine could not find the fonts it needs on this Mac. Choose Classic under PDF engine in Settings > Writing and export again.";

const DETAIL_LIMIT = 160;

/** The engine's failure ("<code>|<detail>") as the writer's sentence plus its reason in brackets. */
function failure(reason: unknown): Error {
  const code = typeof reason === "string" ? reason.split("|", 1)[0] : "";
  console.error("Typst PDF engine failed:", reason);
  let label = code || "error";
  let detail = "";
  if (typeof reason === "string") detail = reason.includes("|") ? reason.slice(reason.indexOf("|") + 1) : "";
  else if (reason instanceof Error) {
    label = "error";
    detail = reason.message;
  }
  detail = detail.trim();
  if (detail.length > DETAIL_LIMIT) detail = `${detail.slice(0, DETAIL_LIMIT)}…`;
  const sentence = code === "fonts" ? TYPST_NO_FONTS : TYPST_FAILED;
  return new Error(detail ? `${sentence} (${label}: ${detail})` : sentence, { cause: reason });
}

export async function exportTypstPdf(
  source: ExportProject,
  assets: Map<AssetId, PendingAsset>,
  fontSource: ExportFontSource = defaultFontSource(),
  onFacts?: (facts: { frontPages: number | null }) => void,
): Promise<Blob> {
  // An APA project gets its formatted citations first; a failure keeps its own sentence.
  const project = await withApaFormatting(source);
  const model = documentBlocks(project, assets);
  try {
    const { plan, faces } = await planFonts(project, model.blocks, fontSource);
    const { data, images } = typstData(project, assets, plan, { model });
    const answer = await invoke<ArrayBuffer>("typst_pdf", {
      data: JSON.stringify(data),
      images: images.map(bytesToBase64),
      fonts: faces.map(bytesToBase64),
    });
    // Four bytes, then the PDF: the pages before the body, big-endian, or all ones when the engine cannot tell.
    // (Tauri hands over a plain list of numbers instead when its own address cannot be fetched.)
    const bytes = new Uint8Array(answer);
    const front = new DataView(bytes.buffer).getUint32(0);
    onFacts?.({ frontPages: front === 0xffffffff ? null : front });
    return new Blob([bytes.subarray(4)], { type: "application/pdf" });
  } catch (reason) {
    throw failure(reason);
  }
}
