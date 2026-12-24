import type { PageLayout, PaperId } from "../editor/formatting";
import type { DocumentSettings } from "../research/types";

export type FourSides = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

/** Page margins in CSS px. Older projects keep their single margin on all sides. */
export function screenMargins(
  layout: Pick<PageLayout, "margin" | "margins">,
): FourSides {
  return (
    layout.margins ?? {
      top: layout.margin,
      right: layout.margin,
      bottom: layout.margin,
      left: layout.margin,
    }
  );
}

/** Export margins in inches. Older documents keep their single margin on all sides. */
export function exportMargins(
  settings: Pick<DocumentSettings, "marginInches" | "margins">,
): FourSides {
  return (
    settings.margins ?? {
      top: settings.marginInches,
      right: settings.marginInches,
      bottom: settings.marginInches,
      left: settings.marginInches,
    }
  );
}

/** Screen ruler margins in CSS px converted to matching export margins in inches. */
export function exportMarginsFromScreen(margins: FourSides): FourSides {
  return {
    top: margins.top / 96,
    right: margins.right / 96,
    bottom: margins.bottom / 96,
    left: margins.left / 96,
  };
}

export const MARGIN_MIN_INCHES = 0.5;
export const MARGIN_MAX_INCHES = 2;
export const PAGE_MARGIN_SIDES = ["top", "right", "bottom", "left"] as const;
export type PageMarginSide = (typeof PAGE_MARGIN_SIDES)[number];

function updateFourSides(
  margins: FourSides,
  side: PageMarginSide,
  value: number,
  linked: boolean,
  min: number,
  max: number,
): FourSides {
  const next = Math.min(max, Math.max(min, value));
  return linked
    ? { top: next, right: next, bottom: next, left: next }
    : { ...margins, [side]: next };
}

export const updateExportMargins = (
  margins: FourSides,
  side: PageMarginSide,
  value: number,
  linked: boolean,
) =>
  updateFourSides(
    margins,
    side,
    value,
    linked,
    MARGIN_MIN_INCHES,
    MARGIN_MAX_INCHES,
  );

export const updateScreenMargins = (
  margins: FourSides,
  side: PageMarginSide,
  value: number,
  linked: boolean,
) => updateFourSides(margins, side, value, linked, 48, 192);

export function equalMargins(margins: FourSides) {
  return PAGE_MARGIN_SIDES.every((side) => margins[side] === margins.top);
}

/** The Link margins box: linked unless the project says otherwise (older projects have no flag). */
export const marginsLinked = (layout: { marginsLinked?: boolean }) => layout.marginsLinked !== false;

/** One side changed to `value` (px or inches, the caller's unit): all four while linked, otherwise just that side. */
export function withEdge(margins: FourSides, edge: keyof FourSides, value: number, linked: boolean): FourSides {
  return linked
    ? { top: value, right: value, bottom: value, left: value }
    : { ...margins, [edge]: value };
}

/** A project's screen layout after the Export settings changed: margins are one set, so the screen follows. */
export function pageLayoutFromExport<L extends { margin: number; margins?: FourSides }>(
  layout: L | undefined,
  settings: Pick<DocumentSettings, "marginInches" | "margins">,
): L | undefined {
  if (!layout) return layout;
  const inches = exportMargins(settings);
  return {
    ...layout,
    margin: settings.marginInches * 96,
    ...(layout.margins || settings.margins
      ? { margins: { top: inches.top * 96, right: inches.right * 96, bottom: inches.bottom * 96, left: inches.left * 96 } }
      : {}),
  };
}

export type MarginUnit = "in" | "cm";

/** US paper reads in inches, the A sizes and B5 in centimetres. */
export const marginUnitOf = (paper: PaperId): MarginUnit =>
  paper === "letter" || paper === "legal" || paper === "executive" ? "in" : "cm";

const CM_PER_INCH = 2.54;

/** A screen margin as the writer reads it: "1 in", "2.54 cm". Halves round up (1.905 cm reads 1.91). */
export function formatMargin(px: number, unit: MarginUnit): string {
  const value = (px / 96) * (unit === "cm" ? CM_PER_INCH : 1);
  return `${Math.round(value * 100 + 1e-7) / 100} ${unit}`;
}

/** The px of a typed margin, kept in the 0.5 to 2 inch range. The 1e-6 px rounding only drops float noise. */
export function marginFromUnit(value: number, unit: MarginUnit): number {
  const px = (value / (unit === "cm" ? CM_PER_INCH : 1)) * 96;
  const clamped = Math.min(MARGIN_MAX_INCHES * 96, Math.max(MARGIN_MIN_INCHES * 96, px));
  return Math.round(clamped * 1e6) / 1e6;
}
