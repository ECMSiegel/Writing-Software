import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors, invertedName, isNamed, joinNames, naturalName } from "./names";
import { durationOf, eventDateOf, eventPlaceOf, genreOf, mediumOf } from "./fields";
import { endPeriod, formatDate, parseDate, quote, shortTitle, stopAfter, validHttpUrl, YEARS } from "./text";

const cap = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

const creditedAs = (s: Source, role: string) => (s.creators ?? []).filter((creator) => creator.role === role && isNamed(creator));

// Names of one role (director, host): "A and B" in notes, "Last, First, and B" in an entry.
const roleNames = (s: Source, role: string, bib: boolean, short: boolean) => {
  const list = creditedAs(s, role);
  if (!list.length) return "";
  const surnameOf = (c: (typeof list)[number]) => c.literal?.trim() || c.family?.trim() || c.given?.trim() || "";
  if (short) return list.length > 2 ? `${surnameOf(list[0])} et al.` : list.map(surnameOf).join(" and ");
  const names = list.map((c, i) => (bib && i === 0 ? invertedName(c) : naturalName(c)).trim()).filter(Boolean);
  return bib && names.length === 2 ? `${names[0]}, and ${names[1]}` : joinNames(names);
};

const filmCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const title = s.title.trim();
  const name = roleNames(s, "director", bib, mode === "short");
  const year = s.year?.trim() ?? "";
  if (!name || !title || !YEARS.test(year)) return null;
  if (s.url?.trim() && !validHttpUrl(s.url)) return null;
  const place = locator.trim();
  if (mode === "short") return [{ text: `${name}, ` }, { text: title, italic: true }, { text: place ? `, ${place}.` : stopAfter(title) }];
  const role = creditedAs(s, "director").length > 1 ? "dirs." : "dir.";
  const company = s.publisher?.trim() ?? "";
  const where = [s.container?.trim(), s.url?.trim()].filter(Boolean) as string[];
  if (bib)
    return [
      { text: `${name}, ${role} ` },
      { text: title, italic: true },
      { text: `${stopAfter(title)} ${[company, year].filter(Boolean).join(", ")}.${where.map((w) => ` ${endPeriod(w)}`).join("")}` },
    ];
  const tail = [place, ...where].filter(Boolean).map((part) => `, ${part}`).join("");
  return [
    { text: `${name}, ${role}, ` },
    { text: title, italic: true },
    { text: ` (${[company, year].filter(Boolean).join(", ")})${tail}.` },
  ];
};

const podcastCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const title = s.title.trim();
  const show = s.container?.trim() ?? "";
  const name = roleNames(s, "host", bib, mode === "short");
  const date = s.publishedDate?.trim() ?? "";
  if (!name || !title || !show || !parseDate(date)) return null;
  if (s.url?.trim() && !validHttpUrl(s.url)) return null;
  const place = locator.trim();
  if (mode === "short") return [{ text: `${name}, ${quote(title, place ? "," : ".")}${place ? ` ${place}.` : ""}` }];
  const series = [s.season?.trim() ? `season ${s.season.trim()}` : "", s.episode?.trim() ? `episode ${s.episode.trim()}` : ""].filter(Boolean).join(", ");
  const role = creditedAs(s, "host").length > 1 ? "hosts" : "host";
  const when = formatDate(date);
  const url = s.url?.trim() ?? "";
  if (bib)
    return [
      { text: `${name}, ${role}. ` },
      { text: show, italic: true },
      { text: `${stopAfter(show)} Podcast. ${series ? `${cap(series)}, ` : ""}${quote(title, ".")} ${when}.${url ? ` ${url}.` : ""}` },
    ];
  return [
    { text: `${name}, ${role}, ` },
    { text: show, italic: true },
    { text: `, podcast, ${series ? `${series}, ` : ""}${quote(title, ",")} ${when}${place ? `, ${place}` : ""}${url ? `, ${url}` : ""}.` },
  ];
};

// A length as Chicago prints it: the words as typed, or "37:58" and "1:02:03" put into them; null for any other text.
const lengthOf = (typed: string): string | null => {
  if (!typed || /^[1-9]\d* min\., [0-5]?\d sec\.$/.test(typed)) return typed;
  const clock = /^(?:(\d{1,2}):(?=[0-5]\d:))?(\d+):([0-5]\d)$/.exec(typed);
  if (!clock) return null;
  const minutes = Number(clock[1] ?? 0) * 60 + Number(clock[2]);
  return `${minutes ? `${minutes} min., ` : ""}${Number(clock[3])} sec.`;
};

const talkCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const title = s.title.trim();
  const name = authors(s, bib, mode === "short", "author", bib);
  const duration = lengthOf(durationOf(s));
  const eventDate = eventDateOf(s);
  const parsed = parseDate(eventDate);
  if (!name || !title || !parsed || parsed.month === undefined) return null;
  if (duration === null) return null;
  const url = s.url?.trim() ?? "";
  if (url && !validHttpUrl(url)) return null;
  if (mode === "short") {
    const short = shortTitle(s).trim() || title;
    const note = locator.trim();
    return [{ text: `${name}, ${quote(short, note ? "," : ".")}${note ? ` ${note}.` : ""}` }];
  }
  const where = [s.event?.trim() || genreOf(s), eventPlaceOf(s), formatDate(eventDate)].filter(Boolean).join(", ");
  if (bib) {
    const form = [cap(mediumOf(s)), duration].filter(Boolean).join(", ");
    return [{ text: `${endPeriod(name)} ${quote(title, ".")} ${where}.${form ? ` ${endPeriod(form)}` : ""}${url ? ` ${url}.` : ""}` }];
  }
  const tail = [duration, locator.trim(), url].filter(Boolean).map((part) => `, ${part}`).join("");
  return [{ text: `${name}, ${quote(title, ",")} ${where}${tail}.`.replace(/\.\.$/, ".") }];
};

const mediaCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const medium = mediumOf(s).toLowerCase();
  return medium === "film" ? filmCitation(s, mode, locator) : medium === "podcast" ? podcastCitation(s, mode, locator) : talkCitation(s, mode, locator);
};
export const mediaKind: KindModule = { build: mediaCitation };
