import type { Source, SourceCreator } from "../types";
export const naturalName = (creator: SourceCreator) =>
  creator.literal || [[creator.given, creator.family].filter(Boolean).join(" "), creator.suffix].filter(Boolean).join(" ");
export const invertedName = (creator: SourceCreator) =>
  creator.literal || [[creator.family, creator.given].filter(Boolean).join(", "), creator.suffix].filter(Boolean).join(", ");
export const surname = (name: string) => name.trim().split(/\s+/).at(-1) ?? name;
export const inverted = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return parts.length < 2 ? name : `${parts.pop()}, ${parts.join(" ")}`;
};
export function authors(s: Source, bib = false, short = false, role: "author" | "editor" = "author", serial = false): string {
  const structured = s.creators?.filter((creator) => creator.role === role);
  const a = structured?.length
    ? structured.map(naturalName)
    : role === "author" ? s.authors.filter(Boolean) : [];
  const shortName = (index: number) => structured?.[index]
    ? structured[index].literal || structured[index].family || structured[index].given || ""
    : surname(a[index]);
  const firstInverted = structured?.[0]
    ? invertedName(structured[0])
    : inverted(a[0] ?? "");
  if (!a.length) return "";
  if (short)
    return (
      shortName(0) +
      (a.length > 2 ? " et al." : a.length === 2 ? ` and ${shortName(1)}` : "")
    );
  if (!bib && a.length > 2) return a[0] + " et al.";
  const names = bib ? [firstInverted, ...a.slice(1, a.length > 6 ? 3 : 6)] : a;
  return (
    names
      .join(names.length === 2 ? (serial ? ", and " : " and ") : ", ")
      .replace(/, ([^,]+)$/, names.length > 2 ? ", and $1" : ", $1") +
    (bib && a.length > 6 ? ", et al." : "")
  );
}

/** The name a source leads with: its authors, or for a book with no author its editors (Chicago 18 puts the editor first). Used by the note printer and the bibliography sort, so they agree. */
export const leadingName = (s: Source, bib = false, short = false, serial = false) =>
  authors(s, bib, short, "author", serial) || (s.kind === "book" ? authors(s, bib, short, "editor", serial) : "");

export const namesForRole = (s: Source, role: string) => (s.creators ?? [])
  .filter((creator) => creator.role === role)
  .map((creator) => naturalName(creator).trim())
  .filter(Boolean);
export const joinNames = (names: string[]) => names.length < 2
  ? names[0] ?? ""
  : names.length === 2
    ? `${names[0]} and ${names[1]}`
    : `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;

