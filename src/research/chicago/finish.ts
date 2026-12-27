import type { Source } from "../types";
import type { CitationPart } from "./types";
import { endsInSign, link, quote, titleOf } from "./text";
/** The tail every book, journal and website note shares: link, closing full stop, quote marks, last-part trim. */
export const closeNote = (parts: CitationPart[], s: Source, bib: boolean): CitationPart[] => {
  const printed = () => parts.map((p) => p.text).join("");
  // Text that already ends in a full stop ("n.d.") is followed by the URL after a space, not a second full stop.
  const linkSeparator = bib ? (endsInSign(printed()) ? " " : ". ") : ", ";
  if (link(s)) parts.push({ text: linkSeparator + link(s) });
  // No closing full stop after ? or !, nor after a title that is the last thing printed (an empty part follows it) and ends in a sign.
  const closed = (!parts[parts.length - 1].text && endsInSign(printed())) || ((s.kind === "book" || !link(s)) && /[?!]$/.test(printed()));
  parts.push({ text: closed ? "" : "." });
  if (s.kind !== "book") {
    // The quoted title takes the comma or full stop that follows it inside its quotation marks.
    const i = parts.findIndex((p, at) => p.text.startsWith("“") && /^[.,]/.test(parts[at + 1]?.text ?? ""));
    if (i >= 0) {
      parts[i] = { ...parts[i], text: quote(titleOf(s), parts[i + 1].text[0] as "," | ".") };
      parts[i + 1] = { ...parts[i + 1], text: parts[i + 1].text.slice(1) };
    }
  }
  return parts.map((p, i) =>
    i === parts.length - 2 ? { ...p, text: p.text.replace(/[.]$/, "") } : p,
  );
};
