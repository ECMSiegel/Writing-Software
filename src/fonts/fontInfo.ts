// Reads a font file's family, style and embedding permission.
import { styleOf, type FontStyle } from "./types";

export type Embedding = "installable" | "editable" | "preview" | "restricted";

export async function readFontInfo(
  bytes: Uint8Array,
): Promise<{ family: string; style: FontStyle; embedding: Embedding }> {
  try {
    const { default: fontkit } = await import("@pdf-lib/fontkit");
    const font = fontkit.create(bytes) as any;
    const family =
      font.name?.records?.typographicFamily?.en ??
      font.name?.records?.family?.en ??
      font.familyName;
    if (typeof family !== "string" || !family.trim()) throw new Error("invalid font metadata");
    const subfamily = String(font.subfamilyName ?? "").toLowerCase();
    const bold = Boolean(font.head?.macStyle?.bold ?? /bold|black|heavy/.test(subfamily));
    const italic = Boolean(font.head?.macStyle?.italic ?? /italic|oblique/.test(subfamily));
    const style = styleOf(bold, italic);
    // fontkit gives the licence bits by name; "no embedding" holds over the others, as in typst_export/fonts.rs.
    const licence = font["OS/2"]?.fsType;
    const embedding: Embedding = licence?.noEmbedding ? "restricted" : licence?.viewOnly ? "preview" : licence?.editable ? "editable" : "installable";
    return { family: family.trim(), style, embedding };
  } catch {
    throw new Error("That file is not a font this app can read");
  }
}
