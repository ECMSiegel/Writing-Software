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

/** What one page shows in its corner: header text, page number, both or nothing. */
export function pageLabel(
  s: Pick<DocumentSettings, "pageNumbers" | "pageHeaderText" | "pageFirstDifferent">,
  layout: string | undefined | LayoutTraits,
  pageIndex: number,
  numbering?: Pick<PageNumbering, "style"> & PageLayoutFacts,
): string | null {
  const traits = typeof layout === "object" ? layout : layoutTraits(layout);
  const text = (s.pageHeaderText ?? "").trim();
  if (!s.pageNumbers && !text) return null;
  if (pageIndex === 0 && (traits.titlePageUnnumbered || s.pageFirstDifferent)) return null;
  const front = numbering?.frontPages ?? 0;
  const here = numberOf(traits, pageIndex, front);
  let number = "";
  if (s.pageNumbers) {
    number = here.text;
    // "page 3 of 12" counts body pages only: Y is the number the last page shows.
    if (numbering?.style === "n-of-total" && here.body && numbering.total !== undefined)
      number = `page ${here.text} of ${numberOf(traits, numbering.total - 1, front).text}`;
  }
  return [text, number].filter(Boolean).join(" ");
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
