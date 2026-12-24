import type { paperGeometry } from "./formatting";

/** The top or bottom margin of one sheet: where its header words, number and footer text stand. */
export function pageEdgeBand(
  side: "top" | "bottom",
  geometry: ReturnType<typeof paperGeometry>,
  sheetTop: number,
): { top: number; height: number; centre: number } {
  const height = geometry.margins[side];
  const top = side === "top" ? sheetTop : sheetTop + geometry.height - height;
  return { top, height, centre: top + height / 2 };
}
