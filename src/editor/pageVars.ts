import type { CSSProperties } from "react";
import { type DocumentSettings } from "../research/types";
import { contrastRatio } from "../looks/controls";
import type { PageLayout, paperGeometry } from "./formatting";

/** What the page's CSS variables are read from (all of it comes from the shell's own state). */
export type PageVarsInput = {
  layout: PageLayout;
  geometry: ReturnType<typeof paperGeometry>;
  defaultFont: string;
  defaultSize: number;
  defaultLine: number;
  editorLook: DocumentSettings;
  shownTopGap: number;
  sheets: number;
  fitScale: number;
  caretColourValue: string | null | undefined;
  selectionColourValue: string | null | undefined;
  documentSettings: Partial<DocumentSettings> | undefined;
};

/**
 * Page variables are set on the scroll area as well as the paper, so the ruler
 * (a sibling of the paper) and a header strip above the viewport (HS-10) resolve
 * --page-width, the margins and the zoom to the same box.
 */
export function pageVars({
  layout, geometry, defaultFont, defaultSize, defaultLine, editorLook, shownTopGap, sheets, fitScale,
  caretColourValue, selectionColourValue, documentSettings,
}: PageVarsInput): CSSProperties {
  return {
    "--paper-zoom": layout.zoom / 100,
    "--document-font": defaultFont,
    "--document-size": `${defaultSize}pt`,
    "--document-line": defaultLine,
    "--document-indent": editorLook.firstLineIndent ? "0.5in" : "0",
    "--page-width": `${geometry.width}px`,
    "--page-height": `${geometry.height}px`,
    "--page-margin": `${geometry.margin}px`,
    "--page-margin-top": `${geometry.margins.top}px`,
    "--page-margin-right": `${geometry.margins.right}px`,
    "--page-margin-bottom": `${geometry.margins.bottom}px`,
    "--page-margin-left": `${geometry.margins.left}px`,
    "--page-top-gap": `${shownTopGap}px`,
    "--content-width": `${geometry.contentWidth}px`,
    "--content-height": `${geometry.contentHeight}px`,
    "--page-gap": `${geometry.gap}px`,
    "--page-count": sheets,
    "--page-scale": fitScale,
    // MY56 surface settings: each is set only when it differs from today, so defaults add nothing.
    ...(caretColourValue ? { "--caret-colour": caretColourValue } : {}),
    // Selected text is black or white, whichever reads better on the chosen colour.
    ...(selectionColourValue
      ? {
          "--selection-colour": selectionColourValue,
          "--selection-text":
            contrastRatio(selectionColourValue, "#000000") >= contrastRatio(selectionColourValue, "#ffffff") ? "#000000" : "#ffffff",
        }
      : {}),
    // Continuous view: the column is this many characters of the document font; the paper and ruler follow it.
    ...(layout.lineLength && layout.lineLength >= 50 && layout.lineLength <= 110
      ? {
          "--line-paper-width": `calc(${Math.round(layout.lineLength)}ch + var(--page-margin-left) + var(--page-margin-right))`,
          "--line-font": defaultFont,
          "--line-size": `${defaultSize}pt`,
        }
      : {}),
    ...(documentSettings?.paragraphLook === "indent" ? { "--document-indent": "0.5in" } : {}),
    ...(documentSettings?.paragraphLook === "space"
      ? { "--document-indent": "0", "--paragraph-margin": "0 0 1em" }
      : {}),
  } as CSSProperties;
}
