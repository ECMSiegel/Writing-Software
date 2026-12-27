import { naturalName, splitSuffix } from "./chicago/names";
import type { Source, SourceCreator } from "./types";

const flat = (name: string) => name.trim().replace(/,/g, "").replace(/\s+/g, " ");
/** Whether the line says this author, with or without the suffix. One typed before 0.8.0 may not: it changed only the lines. */
const says = (line: string, creator: SourceCreator) =>
  [creator, { ...creator, suffix: undefined }].some((one) => flat(naturalName(one)) === flat(line));

/** A line of the Authors box as an author row: the person both styles already print it as, or as written where no split is sure. */
export function carriedAuthor(line: string): SourceCreator {
  const { base } = splitSuffix(line);
  return /\s/.test(base) && !base.includes(",") ? typedAuthor(line) : { role: "author", literal: line };
}

/** An organisation or literal row that the writer says is a person: the same role, in the person's two boxes. */
export function asPerson({ literal = "", organization: _, ...row }: SourceCreator): SourceCreator {
  // "Lee, Amy" has the family name first.
  const { base, suffix } = splitSuffix(literal.trim());
  const [family, given, more] = base.split(",").map((part) => part.trim());
  const name = given && more === undefined ? { given, family, ...(suffix ? { suffix } : {}) } : typedAuthor(literal.trim());
  return { ...row, ...name, role: row.role };
}

const named = (creators: Source["creators"], author: boolean) => (creators ?? []).filter((creator) => (creator.role === "author") === author);

/** One line as an author. `was`: the author it stood for and its line then; the half of the name that still stands keeps its place. */
function typedAuthor(line: string, was?: { creator: SourceCreator; line: string }): SourceCreator {
  const { creator, line: before = "" } = was ?? {};
  if (creator?.literal !== undefined) return { ...creator, literal: line };
  const { base, suffix } = splitSuffix(line);
  const kept = suffix || (splitSuffix(before).suffix ? "" : creator?.suffix ?? ""); // one the line never showed stays
  let [given, family] = ["", ""];
  // Typed letter by letter, "John Q" is on its way to "John Q. Public": only a family name of several words is kept as one.
  const several = !creator?.family || /\s/.test(creator.family);
  if (creator?.family && ` ${base}`.endsWith(` ${creator.family}`)) [given, family] = [base.slice(0, -creator.family.length - 1), creator.family];
  else if (several && creator?.given && `${base} `.startsWith(`${creator.given} `)) [given, family] = [creator.given, base.slice(creator.given.length + 1)];
  else {
    const words = base.split(/\s+/);
    family = words.pop()!;
    given = words.join(" ");
  }
  return { role: "author", ...(given ? { given } : {}), family, ...(kept ? { suffix: kept } : {}) };
}

/**
 * What the Authors box writes. A source whose authors are kept in parts (looked up, or imported) prints those, so the
 * box changes them with its lines: otherwise what is typed in it would change nothing. `seen` is the box's memory of the
 * name each line stood for: Undo in the box brings back the line alone, and at once; a letter typed never asks it.
 */
export function authorsTyped(source: Pick<Source, "authors" | "creators">, authors: string[], seen = new Map<string, SourceCreator>()): Pick<Source, "authors" | "creators"> {
  const people = named(source.creators, true);
  const atOnce = Math.abs(authors.join("\n").length - source.authors.join("\n").length) > 1;
  const recalled = (line: string) => (atOnce ? seen.get(line) : undefined);
  if (!people.length && !authors.some((line) => recalled(line.trim()))) return { authors };
  const lines = source.authors.map((line) => line.trim());
  const shown = lines.filter(Boolean);
  const filled = people.filter((creator) => naturalName(creator).trim()); // an empty row of the full form has no line
  const known = shown.length === filled.length ? filled.flatMap((creator, i) => (says(shown[i], creator) ? [{ creator, line: shown[i] }] : [])) : [];
  for (const { line, creator } of known) seen.set(line, creator);
  const at = (i: number) => known.find((one) => one.line === lines[i]);
  const typed = authors.flatMap((text, i) => {
    const line = text.trim();
    if (!line) return [];
    return [known.find((one) => one.line === line)?.creator ?? recalled(line) ?? typedAuthor(line, authors.length === lines.length ? at(i) : undefined)];
  });
  return { authors, creators: [...typed, ...named(source.creators, false)] };
}
