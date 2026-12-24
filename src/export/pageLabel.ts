import type { DocumentSettings, PageNumberPosition } from "../research/types";
import { exportSettings } from "../research/documentSettingsDefaults";
import { layoutTraits, type LayoutTraits } from "../layoutTraits";

export const FOOTER_TEXT_MAX = 60;

export type PageNumberStyle = "n" | "n-of-total";

/** The three page-numbering settings, read from Project.documentSettings; anything unreadable is the default (today's look). */
export type PageNumbering = {
  footerText: string;
  style: PageNumberStyle;
  /** Id of the section where the body starts; pages before it use roman numerals. Empty: no front matter. */
  frontMatterEnd: string;
};

export function pageNumberingOf(project: { documentSettings?: Partial<DocumentSettings> }): PageNumbering {
  const d = exportSettings(project.documentSettings);
  const text = d.pageFooterText;
  const end = d.frontMatterEnd;
  return {
    footerText: typeof text === "string" ? text.trim().slice(0, FOOTER_TEXT_MAX) : "",
    style: d.pageNumberStyle === "n-of-total" ? "n-of-total" : "n",
    frontMatterEnd: typeof end === "string" ? end : "",
  };
}

/** Lower-case roman numeral for 1 and up (front matter never gets near the limit; larger numbers stay arabic). */
export function romanNumeral(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 3999) return String(n);
  const table: [number, string][] = [
    [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
    [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let rest = n;
  let out = "";
  for (const [value, symbol] of table)
    while (rest >= value) {
      out += symbol;
      rest -= value;
    }
  return out;
}

/** Layout facts a page label needs beyond the page's own index. */
export type PageLayoutFacts = {
  /** Pages before the body (roman numerals); 0 or unset: none. */
  frontPages?: number;
  /** Pages in the whole document; needed for "page X of Y". */
  total?: number;
};

/** The number a page shows ("7", "iii"), or null for a page with no number (Chicago title page). */
function numberOf(
  layout: string | undefined | LayoutTraits,
  pageIndex: number,
  frontPages: number,
): { text: string; body: boolean } {
  const traits = typeof layout === "object" ? layout : layoutTraits(layout);
  if (frontPages > 0 && pageIndex < frontPages) return { text: romanNumeral(pageIndex + 1), body: false };
  if (frontPages > 0) return { text: String(pageIndex - frontPages + 1), body: true };
  return { text: String(traits.titlePageUnnumbered ? pageIndex : pageIndex + 1), body: true };
}

type LabelSettings = Pick<
  DocumentSettings,
  "pageNumbers" | "pageHeaderText" | "pageFirstDifferent" | "pageNumberPosition"
>;
type LabelNumbering = Pick<PageNumbering, "style"> & PageLayoutFacts;

/** True for a first page that shows nothing: a template's title page, or "Different first page". */
function bareFirstPage(
  s: Pick<DocumentSettings, "pageFirstDifferent">,
  layout: string | undefined | LayoutTraits,
  pageIndex: number,
): boolean {
  const traits = typeof layout === "object" ? layout : layoutTraits(layout);
  return pageIndex === 0 && !!(traits.titlePageUnnumbered || s.pageFirstDifferent);
}

/** The page number alone ("7", "iii", "page 3 of 12"), or null when this page shows none. */
export function pageNumberLabel(
  s: LabelSettings,
  layout: string | undefined | LayoutTraits,
  pageIndex: number,
  numbering?: LabelNumbering,
): string | null {
  if (!s.pageNumbers || bareFirstPage(s, layout, pageIndex)) return null;
  const front = numbering?.frontPages ?? 0;
  const here = numberOf(layout, pageIndex, front);
  // "page 3 of 12" counts body pages only: Y is the number the last page shows.
  if (numbering?.style === "n-of-total" && here.body && numbering.total !== undefined)
    return `page ${here.text} of ${numberOf(layout, numbering.total - 1, front).text}`;
  return here.text;
}

/** Text then number, as one line: what the exports print, and what the page shows at a top position. */
export function pageLabel(
  s: Pick<DocumentSettings, "pageNumbers" | "pageHeaderText" | "pageFirstDifferent">,
  layout: string | undefined | LayoutTraits,
  pageIndex: number,
  numbering?: LabelNumbering,
): string | null {
  if (bareFirstPage(s, layout, pageIndex)) return null;
  const text = (s.pageHeaderText ?? "").trim();
  const number = pageNumberLabel(s, layout, pageIndex, numbering);
  return [text, number].filter(Boolean).join(" ") || null;
}

/**
 * Where the header words go. They are at the top of the page whatever the number's position: on that position's
 * side when it is a top one, else on the left. `withNumber`: the number is at the top too, so the two are one line
 * (`pageLabel`); otherwise the words stand alone and the number (`pageNumberLabel`) is at its own place.
 * `text` is the words only, "" when there are none. Null: this first page shows neither words nor number.
 */
export function pageHeaderBand(
  s: LabelSettings,
  layout: string | undefined | LayoutTraits,
  pageIndex: number,
  _numbering?: LabelNumbering,
): { text: string; side: "left" | "center" | "right"; withNumber: boolean } | null {
  if (bareFirstPage(s, layout, pageIndex)) return null;
  const [edge, side] = pageLabelPosition(s).split("-") as ["top" | "bottom", "left" | "center" | "right"];
  return {
    text: (s.pageHeaderText ?? "").trim(),
    side: edge === "top" ? side : "left",
    withNumber: edge === "top" && !!s.pageNumbers,
  };
}

/** For the preview's small pages: the number page `pageIndex` prints, without header words; null when it prints none. */
export function printedNumber(
  s: Pick<DocumentSettings, "pageNumbers" | "pageFirstDifferent">,
  layout: string | undefined | LayoutTraits,
  pageIndex: number,
  frontPages: number | null,
): string | null {
  return pageLabel({ ...s, pageHeaderText: "" }, layout, pageIndex, { style: "n", frontPages: frontPages ?? 0 });
}

/** The footer text for a page (the same first-page rule as the number), or null. */
export function pageFooter(
  s: Pick<DocumentSettings, "pageFirstDifferent">,
  layout: string | undefined | LayoutTraits,
  pageIndex: number,
  footerText: string,
): string | null {
  const traits = typeof layout === "object" ? layout : layoutTraits(layout);
  const text = footerText.trim();
  if (!text) return null;
  if (pageIndex === 0 && (traits.titlePageUnnumbered || s.pageFirstDifferent)) return null;
  return text;
}

export function pageLabelPosition(
  s: Pick<DocumentSettings, "pageNumberPosition">,
): PageNumberPosition {
  return s.pageNumberPosition ?? "bottom-right";
}
