import type { CSSProperties } from "react";
import { type DocumentSettings } from "../research/types";
import { contrastRatio } from "../looks/controls";
import { documentType, type HeadingStyle } from "../page/headingLook";
import type { PageLayout, paperGeometry } from "./formatting";
import "./page-text.css";

/** What the page's CSS variables are read from (all of it comes from the shell's own state). */
export type PageVarsInput = {
  layout: PageLayout;
  geometry: ReturnType<typeof paperGeometry>;
  defaultFont: string;
  defaultSize: number;
  headings: HeadingStyle;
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
  layout, geometry, defaultFont, defaultSize, headings, shownTopGap, sheets, fitScale,
  caretColourValue, selectionColourValue, documentSettings,
}: PageVarsInput): CSSProperties {
  return {
    "--paper-zoom": layout.zoom / 100,
    ...documentType(documentSettings, headings),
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
  } as CSSProperties;
}

/**
 * A string that changes whenever a setting may have moved words on the page, for what stands beside them
 * (comment cards). It is read from what the page is drawn from, so no setting has to be named twice.
 * `above` is what stands over the page (the ruler, the band Focus mode keeps for the bar); the page count
 * is typing's, not a setting.
 */
export const layoutKeyOf = (layout: PageLayout, documentSettings: Partial<DocumentSettings> | undefined, vars: CSSProperties, above: boolean[]): string =>
  JSON.stringify([layout, documentSettings, { ...vars, "--page-count": undefined }, above]);
