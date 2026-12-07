import { safeFontFamily } from "../model";
import { DEFAULT_FONT } from "../fonts/registry";
// The CSS font stack for a project's document typeface setting.
// "sans" means the interface font chosen in Settings; serif and mono are fixed.
const SANS_FALLBACK = DEFAULT_FONT;

export function documentFontStack(
  font: "serif" | "sans" | "mono" | (string & {}) | undefined,
  interfaceFont: string,
  /** The on-screen font: when set it replaces `font` in the editor (the export keeps using `font`). */
  screenFont?: string,
): string {
  const custom = customTypeface(screenFont);
  if (custom) return `"${custom.replace(/["']/g, "")}", system-ui, sans-serif`;
  if (screenFont === "serif" || screenFont === "sans" || screenFont === "mono") font = screenFont;
  if (font === "serif") return "Times New Roman, serif";
  if (font === "mono") return "Courier New, monospace";
  const chosen = interfaceFont.trim();
  if (!chosen) return SANS_FALLBACK;
  if (chosen.includes(",")) return chosen;
  return `"${chosen.replace(/^["']|["']$/g, "")}", system-ui, sans-serif`;
}

/** A chosen installed or added family as the document typeface, or null for the keywords, blanks and unsafe names. */
export function customTypeface(font: string | undefined): string | null {
  if (!font || font === "serif" || font === "sans" || font === "mono") return null;
  const name = safeFontFamily(font);
  return name === null ? null : name.trim();
}

/** The face the editor shows: the on-screen font when set, else the stored (export) font. Screenplay tools follow this. */
export const onScreenFace = (s?: { font?: string; screenFont?: string }): string | undefined => s?.screenFont ?? s?.font;

/** The export typeface keywords, as the Export panel and the Page tab's "Exported document" row both list them. */
export const exportKeywordOptions = [
  { value: "serif", label: "Times New Roman" },
  { value: "sans", label: "Sans (Arial in Word, Noto Sans in PDF)" },
  { value: "mono", label: "Courier New" },
];
