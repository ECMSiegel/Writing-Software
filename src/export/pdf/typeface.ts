// Apart from fonts.ts, which holds the bundled fonts: the preview window is part of the app's start and needs only this.
import type { ResolvedFont } from "../fontSource";

export type TypefaceVerdict =
  | { ok: true; family: string }
  | { ok: false; family: string; reason: string; refused?: true };

/** Whether a chosen font can be embedded in the PDF. A failed verdict carries the reason, which the preview shows. */
export function pdfTypefaceVerdict(family: string, resolved: ResolvedFont | null): TypefaceVerdict {
  if (!resolved)
    return {
      ok: false,
      family,
      reason: `${family} is not installed as a single font file (it may be a font collection)`,
    };
  if (resolved.embedding === "restricted")
    return { ok: false, family, refused: true, reason: `${family}'s licence does not allow embedding` };
  return { ok: true, family };
}
