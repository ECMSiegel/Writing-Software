import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { periodicalKindOf, sectionOf } from "./fields";
import { endPeriod, formatDate, link, parseDate, quote, shortTitle, stopAfter } from "./text";
const newspaperCitation = (
  s: Source,
  mode: CitationMode,
  locator: string,
): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const title = s.title.trim();
  const container = s.container?.trim() ?? "";
  const when = parseDate(s.publishedDate);
  // A newspaper needs a full date; a magazine may carry just the month.
  const dated = when && when.month !== undefined && (when.day !== undefined || periodicalKindOf(s) === "magazine");
  if (!title || !container || !dated) return null;
  const name = authors(s, bib, mode === "short", "author", bib);
  const date = formatDate(s.publishedDate!.trim());
  const section = sectionOf(s);
  const where = [date, section].filter(Boolean).join(", ");
  if (mode === "short") {
    const short = shortTitle(s).trim() || title;
    const tail = locator ? ` ${locator}.` : "";
    return [{ text: `${name ? `${name}, ` : ""}${quote(short, locator ? "," : ".")}${tail}` }];
  }
  const web = link(s);
  if (bib) {
    return name
      ? [
          { text: `${endPeriod(name)} ${quote(title, ".")} ` },
          { text: container, italic: true },
          { text: `, ${where}.${web ? ` ${web}.` : ""}` },
        ]
      : [
          { text: container, italic: true },
          { text: `${stopAfter(container)} ${quote(title, ".")} ${where}.${web ? ` ${web}.` : ""}` },
        ];
  }
  return [
    { text: `${name ? `${name}, ` : ""}${quote(title, ",")} ` },
    { text: container, italic: true },
    { text: `, ${where}${locator.trim() ? `, ${locator.trim()}` : ""}${web ? `, ${web}` : ""}.` },
  ];
};
export const newspaperKind: KindModule = {
  build: newspaperCitation,
  // An unsigned article sorts under the newspaper or magazine name.
  sortKey: (s) => (authors(s, true) ? undefined : s.container?.trim() || undefined),
};
