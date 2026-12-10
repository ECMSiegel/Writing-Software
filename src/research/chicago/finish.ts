import type { Source } from "../types";
import type { CitationPart } from "./types";
import { link } from "./text";
/** The tail every book, journal and website note shares: link, closing full stop, quote marks, last-part trim. */
export const closeNote = (parts: CitationPart[], s: Source, bib: boolean): CitationPart[] => {
  // A part that already ends in a full stop ("n.d.") is followed by the URL after a space, not a second full stop.
  const linkSeparator = bib ? (/[.?!]$/.test(parts[parts.length - 1].text) ? " " : ". ") : ", ";
  if (link(s)) parts.push({ text: linkSeparator + link(s) });
  // The closing full stop goes in before the quote loop, so a quoted last part can take it inside the quotes.
  parts.push({ text: "." });
  if (s.kind !== "book") {
    // Starts at the first part so a quoted title with no author still takes its punctuation inside the quote.
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].text.startsWith("“") && parts[i + 1]?.text.match(/^[.,]/)) {
        // A title ending in ? or ! keeps its own mark; Chicago drops the comma or full stop after it.
        const punctuation = /[?!]”$/.test(parts[i].text) ? "" : parts[i + 1].text[0];
        parts[i] = {
          ...parts[i],
          text: parts[i].text.replace(/”$/, punctuation + "”"),
        };
        parts[i + 1] = { ...parts[i + 1], text: parts[i + 1].text.slice(1) };
      }
    }
  } else if (/[?!]$/.test(parts.slice(0, -1).map((p) => p.text).join(""))) {
    // A book title ending in ? or ! takes no closing full stop.
    parts[parts.length - 1] = { ...parts[parts.length - 1], text: "" };
  }
  return parts.map((p, i) =>
    i === parts.length - 2 ? { ...p, text: p.text.replace(/[.]$/, "") } : p,
  );
};
