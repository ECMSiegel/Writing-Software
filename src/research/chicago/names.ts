import type { Source, SourceCreator } from "../types";
export const naturalName = (creator: SourceCreator) =>
  creator.literal || [[creator.given, creator.family].filter(Boolean).join(" "), creator.suffix].filter(Boolean).join(" ");
export const invertedName = (creator: SourceCreator) =>
  creator.literal || [[creator.family, creator.given].filter(Boolean).join(", "), creator.suffix].filter(Boolean).join(", ");
/** A legacy name string written with a trailing suffix ("Mary Smith Jr.", "Mary Smith, III"): the name and the suffix apart. */
export const splitSuffix = (name: string): { base: string; suffix: string } => {
  const match = /^(.*?\S)\s*,?\s+(Jr\.?|Sr\.?|II|III|IV)$/i.exec(name.trim());
  return match && match[1].trim().split(/\s+/).length >= 2 ? { base: match[1].trim(), suffix: match[2] } : { base: name.trim(), suffix: "" };
};
const plainNatural = (name: string) => {
  const { base, suffix } = splitSuffix(name);
  return suffix ? `${base} ${suffix}` : name;
};
export const surname = (name: string) => splitSuffix(name).base.split(/\s+/).at(-1) ?? name;
export const inverted = (name: string) => {
  const { base, suffix } = splitSuffix(name);
  const parts = base.split(/\s+/);
  return parts.length < 2 ? name : `${parts.pop()}, ${parts.join(" ")}${suffix ? `, ${suffix}` : ""}`;
};
/** A creator row with a name in it: one just added and left empty is no one. */
export const isNamed = (creator: SourceCreator) => [creator.literal, creator.family, creator.given].some((part) => part?.trim());
export function authors(s: Source, bib = false, short = false, role: "author" | "editor" = "author", serial = false): string {
  const structured = s.creators?.filter((creator) => creator.role === role && isNamed(creator));
  const a = structured?.length
    ? structured.map(naturalName)
    : role === "author" ? s.authors.filter((name) => name.trim()).map(plainNatural) : [];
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
  if (bib && a.length > 6) return [firstInverted, ...a.slice(1, 3)].join(", ") + ", et al.";
  const names = bib ? [firstInverted, ...a.slice(1)] : a;
  // Joined as a list, so a comma inside a name ("Harbor Trust, Inc.") is not taken for one between names.
  return names.length > 2 ? joinNames(names) : names.join(serial ? ", and " : " and ");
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

