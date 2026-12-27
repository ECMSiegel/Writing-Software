import { safeFontFamily } from "../fontValues";
// The CSS font stack for a project's document typeface setting: the page shows the face that prints.
// The interface font changes only menus and panels, never the page.

export function documentFontStack(font: "serif" | "sans" | "mono" | (string & {}) | undefined): string {
  if (font === "serif") return "Times New Roman, serif";
  if (font === "mono") return "Courier New, monospace";
  const custom = customTypeface(font);
  // Between double quotes an apostrophe is part of the name.
  return custom ? `"${custom.replace(/"/g, "")}", system-ui, sans-serif` : "Arial, sans-serif";
}

/** A chosen installed or added family as the document typeface, or null for the keywords, blanks and unsafe names. */
export function customTypeface(font: string | undefined): string | null {
  if (!font || font === "serif" || font === "sans" || font === "mono") return null;
  const name = safeFontFamily(font);
  return name === null ? null : name.trim();
}

/**
 * The face the editor showed before the page took the Document typeface: the old on-screen font when set, else `font`.
 * Only the screenplay tools (Tab styles and their list) read it, so a screenplay stays one whatever typeface it prints in.
 * The page itself is `documentFontStack(font)`.
 */
export const onScreenFace = (s?: { font?: string; screenFont?: string }): string | undefined => s?.screenFont ?? s?.font;

/** The typeface keywords, as the Export panel and the Document typeface row both list them. */
export const exportKeywordOptions = [
  { value: "serif", label: "Serif (Times New Roman)" },
  { value: "sans", label: "Sans (Arial)" },
  { value: "mono", label: "Mono (Courier New)" },
];
