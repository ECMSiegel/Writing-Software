import type { Source } from "../types";
import type { CitationMode, CitationPart } from "./types";
import { authors, leadingName, namesForRole } from "./names";
import { endPeriod, shortTitle } from "./text";
/** The opening every book, journal and website note shares (author, title), and the whole short note. */
export const leadParts = (s: Source, mode: CitationMode, locator: string): CitationPart[] => {
  const bib = mode === "bibliography",
    short = mode === "short";
  // Bibliography entries with two names use a comma before "and" (inverted first name); notes do not.
  let a = leadingName(s, bib, short, bib);
  // A book with an editor and no author starts with the editor (Chicago 18: "Jane Smith, ed.").
  if (a && !authors(s, bib, short) && !short) a = `${a}, ${namesForRole(s, "editor").length > 1 ? "eds." : "ed."}`;
  const parts: CitationPart[] = [];
  if (a) parts.push({ text: bib ? endPeriod(a) + " " : a + ", " });
  const title = s.title || "[Untitled source]";
  const noteTitle = short ? shortTitle(s) || title : title;
  parts.push({
    text: s.kind === "book" ? noteTitle : `“${(short ? noteTitle : title).replace(/[.]$/, "")}”`,
    italic: s.kind === "book",
  });
  if (short) {
    if (s.kind !== "book")
      parts[parts.length - 1].text = parts[parts.length - 1].text.replace(
        /”$/,
        (locator ? (/[?!]$/.test(noteTitle) ? "" : ",") : /[?!]$/.test(noteTitle) ? "" : ".") + "”",
      );
    parts.push({
      text: locator
        ? `${s.kind === "book" && !/[?!]$/.test(noteTitle) ? ", " : " "}${locator}.`
        : s.kind === "book"
          ? /[?!]$/.test(noteTitle)
            ? ""
            : "."
          : "",
    });
    return parts;
  }
  return parts;
};
