import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { chapterKind } from "./chapter";
import { eventDateOf, eventPlaceOf } from "./fields";
import { endPeriod, formatDate, link, quote, shortTitle } from "./text";
const conferenceCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  // Published proceedings (F37): filed like a chapter in an edited book.
  if (s.container?.trim()) return chapterKind.build(s, mode, locator);
  const bib = mode === "bibliography";
  const title = s.title.trim();
  const event = s.event?.trim() ?? "";
  const date = eventDateOf(s) || s.year?.trim() || "";
  if (!title || !event || !date) return null;
  const name = authors(s, bib, mode === "short", "author", bib);
  if (!name) return null;
  if (mode === "short") {
    const short = shortTitle(s).trim() || title;
    return [{ text: `${name}, ${quote(short, locator ? "," : ".")}${locator ? ` ${locator}.` : ""}` }];
  }
  const place = eventPlaceOf(s);
  const meeting = /^the\s/i.test(event) ? event : `the ${event}`;
  const where = `${meeting}${place ? `, ${place}` : ""}, ${formatDate(date)}`;
  const web = link(s);
  if (bib) return [{ text: `${endPeriod(name)} ${quote(title, ".")} Paper presented at ${where}.${web ? ` ${endPeriod(web)}` : ""}` }];
  return [{ text: `${name}, ${quote(title, ",")} paper presented at ${where}${locator.trim() ? `, ${locator.trim()}` : ""}${web ? `, ${web}` : ""}.` }];
};
export const conferenceKind: KindModule = { build: conferenceCitation };
