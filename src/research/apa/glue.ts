import type { CitationPart } from "../chicago/types";

/** The four fixes the APA style file needs (Design D6). Each is a pure function. */

/** (b) Items of one cluster in the order of the reference list ("2018a" before "2018b"). Items the list does not know keep their place at the end. */
export function orderByList<T extends { id: string }>(items: T[], sortedIds: string[]): T[] {
  const place = new Map(sortedIds.map((id, index) => [id, index]));
  const at = (item: T) => place.get(item.id) ?? Number.MAX_SAFE_INTEGER;
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => at(a.item) - at(b.item) || a.index - b.index)
    .map(({ item }) => item);
}

/** (c) The style prints "Retrieved" before a web address even when no retrieval date follows; drop the word. */
export function dropRetrieved(html: string): string {
  return html.replace(/ Retrieved (?=https?:\/\/)/g, " ");
}

const DATE = String.raw`(?:\d{4}[a-z]?(?:[\/–]\d{4}[a-z]?)?|n\.d\.(?:-[a-z])?|in press|personal communication)`;
const PARENTHETICAL = new RegExp(String.raw`^(.*?)(,\u201d|,) (${DATE}(?:, .*)?)$`);

function slice(parts: CitationPart[], start: number, end: number): CitationPart[] {
  const out: CitationPart[] = [];
  let at = 0;
  for (const part of parts) {
    const from = Math.max(start, at);
    const to = Math.min(end, at + part.text.length);
    if (from < to) {
      const text = part.text.slice(from - at, to - at);
      out.push(part.italic ? { text, italic: true } : { text });
    }
    at += part.text.length;
  }
  return out;
}

/**
 * (a) "(Okafor & Lindqvist, 2020, p. 104)" becomes "Okafor and Lindqvist (2020, p. 104)". The italics and quotation marks of a
 * title that stands for the author stay: "(“Winter Feeding,” 2017)" becomes "“Winter Feeding” (2017)".
 * Returns undefined when the parenthetical does not have the shape name, date.
 */
export function narrativeParts(parenthetical: CitationPart[]): CitationPart[] | undefined {
  const flat = parenthetical.map((part) => part.text).join("");
  if (!flat.startsWith("(") || !flat.endsWith(")")) return undefined;
  const inner = slice(parenthetical, 1, flat.length - 1);
  const text = inner.map((part) => part.text).join("");
  const match = PARENTHETICAL.exec(text);
  if (!match) return undefined;
  const nameEnd = match[1].length;
  const name = match[2].length === 2 ? [...slice(inner, 0, nameEnd), ...slice(inner, nameEnd + 1, nameEnd + 2)] : slice(inner, 0, nameEnd);
  const dateStart = nameEnd + match[2].length + 1;
  const rest = slice(inner, dateStart, text.length);
  const isTitle = name.some((part) => part.italic) || name[0]?.text.startsWith("\u201c");
  const named = isTitle ? name : name.map((part) => ({ ...part, text: part.text.replace(/ & /g, " and ") }));
  return mergeRuns([...named, { text: " (" }, ...rest, { text: ")" }]);
}

function mergeRuns(parts: CitationPart[]): CitationPart[] {
  const out: CitationPart[] = [];
  for (const part of parts) {
    if (!part.text) continue;
    const last = out[out.length - 1];
    if (last && !!last.italic === !!part.italic) last.text += part.text;
    else out.push(part.italic ? { text: part.text, italic: true } : { text: part.text });
  }
  return out;
}

/** What a reference entry is sorted by: lower case, no leading punctuation. */
function plainKey(text: string): string {
  return text.replace(/^[^\p{L}\p{N}]+/u, "").toLowerCase();
}

/** What a title-led entry is sorted by: as above, with no leading "A ", "An " or "The ". */
export function titleSortKey(text: string): string {
  return plainKey(text).replace(/^(?:a|an|the)\s+/, "");
}

const collator = new Intl.Collator("en", { sensitivity: "base", ignorePunctuation: true });

/**
 * (d) The style file sorts a title-led entry with its leading "A ", "An " or "The ". Entries that start with a creator keep the order
 * the engine gave them; each title-led entry moves to where its title, without the article, belongs among them.
 */
export function sortTitleLed<T extends { text: string; titleLed: boolean }>(entries: T[]): T[] {
  const led = entries.filter((entry) => entry.titleLed);
  if (!led.length) return entries;
  const others = entries.filter((entry) => !entry.titleLed);
  const sortedLed = led
    .map((entry, index) => ({ entry, index, key: titleSortKey(entry.text) }))
    .sort((a, b) => collator.compare(a.key, b.key) || a.index - b.index);
  const out: T[] = [];
  let next = 0;
  for (const other of others) {
    const key = plainKey(other.text);
    while (next < sortedLed.length && collator.compare(sortedLed[next].key, key) <= 0) out.push(sortedLed[next++].entry);
    out.push(other);
  }
  while (next < sortedLed.length) out.push(sortedLed[next++].entry);
  return out;
}
