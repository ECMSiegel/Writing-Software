import { normalizeDoi, isValidIsbn } from "./identifiers";
import { invoke } from "@tauri-apps/api/core";
import { fromBase64 } from "../assets/assets";
import { pageText } from "../import/htmlImport";
import { naturalName as displayName } from "./chicago/names";
import { taggedName } from "./cslImport";
import type { Source, SourceCreator } from "./types";
import { splitSuffix } from "./chicago/names";

export type SourceDraft = Omit<Source, "id">;
export type LookupResult = {
  source: SourceDraft;
  provider: string;
  html?: string;
};
export type LookupIdentifier =
  | { kind: "doi"; doi: string }
  | { kind: "isbn"; isbn: string }
  | {
      kind: "pmid";
      pmid: string;
      database?: "pubmed" | "pmc";
      fallbackUrl?: string;
    }
  | { kind: "url"; url: string };
export type FetchText = (url: string) => Promise<string>;
export type LookupOptions = { fetchText?: FetchText; today?: string };

/** The browser version may ask only the three services: web/public/_headers refuses every other address. */
const WEB = import.meta.env.VITE_FOLIO_HOME === "web";
const page = WEB ? "PubMed address" : "web address";
/** What Look up takes: in the Research panel, and in the citation card. */
export const lookupTakes = [`DOI, ISBN, or ${page}`, `DOI, ISBN or ${page}`] as const;
export const lookupPrompt = `Enter a ${lookupTakes[0]}`;
export const lookupPrivacy =
  "Look up sends only this identifier, and a DOI found with it, to Crossref, Open Library" +
  (WEB ? " or PubMed." : ", PubMed or the website.") +
  " It needs an internet connection; everything else works offline.";
const browserBlocked = WEB
  ? "In a browser, Look up finds a DOI, an ISBN or a PubMed address. For any other address, choose Enter manually."
  : "This site can't be read from the browser preview";
const crossrefDown =
  "Couldn't reach Crossref -- check the connection and try again";
const openLibraryDown =
  "Couldn't reach Open Library -- check the connection and try again";
const ncbiDown = "Couldn't reach PubMed -- check the connection and try again";
/** As the Mac app (src-tauri/src/lookup.rs): for the whole of a request, until the last byte of the answer. */
const TIMEOUT_MS = 12_000;
const accept = "text/html,application/json;q=0.9,*/*;q=0.5";

export class FetchFailure extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "FetchFailure";
    this.status = status;
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

export const localIsoDate = (date: Date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const isNativeApp = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function parseIdentifier(input: string): LookupIdentifier {
  const value = input.trim();
  if (!value) throw new Error(lookupPrompt);
  const doi = normalizeDoi(value);
  if (doi) return { kind: "doi", doi };
  const prefixedPmid = /^pmid(?::\s*|\s+)(\d{1,9})$/i.exec(value);
  if (prefixedPmid) return { kind: "pmid", pmid: prefixedPmid[1] };
  const compact = value
    .replace(/^isbn[:\s]*/i, "")
    .replace(/[\s-]/g, "")
    .toUpperCase();
  if (/^\d{9}[\dX]$/.test(compact) || /^\d{13}$/.test(compact)) {
    if (!isValidIsbn(compact))
      throw new Error("That ISBN doesn't check out -- check the digits");
    return { kind: "isbn", isbn: compact };
  }
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") {
      const pubmed =
        url.hostname.toLowerCase() === "pubmed.ncbi.nlm.nih.gov"
          ? /^\/(\d{1,9})\/?$/.exec(url.pathname)
          : null;
      if (pubmed)
        return { kind: "pmid", pmid: pubmed[1], fallbackUrl: url.href };
      const pmc =
        url.hostname.toLowerCase() === "pmc.ncbi.nlm.nih.gov"
          ? /^\/articles\/PMC(\d+)\/?$/i.exec(url.pathname)
          : null;
      if (pmc)
        return {
          kind: "pmid",
          pmid: pmc[1],
          database: "pmc",
          fallbackUrl: url.href,
        };
      return { kind: "url", url: url.href };
    }
  } catch {
    // Not a web address; fall through to the prompt error.
  }
  throw new Error(lookupPrompt);
}

export async function fetchText(url: string): Promise<string> {
  if (isNativeApp()) {
    try {
      // The page comes as it was sent; its letters are read by the rule for an imported web page.
      const { base64, contentType } = await invoke<{ base64: string; contentType: string | null }>("lookup_fetch", { url });
      const sent = /charset\s*=\s*["']?([^\s"';]+)/i.exec(contentType ?? "")?.[1];
      return pageText(fromBase64(base64), () => {}, sent);
    } catch (error) {
      const message = String(error);
      const status = /HTTP (\d{3})/.exec(message);
      throw new FetchFailure(message, status ? Number(status[1]) : undefined);
    }
  }
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: accept }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new FetchFailure(browserBlocked);
  }
  if (!response.ok)
    throw new FetchFailure(
      `The site answered with HTTP ${response.status}`,
      response.status,
    );
  return response.text();
}

const named: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
};

export function decodeEntities(value: string): string {
  return value
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
      if (body[0] === "#") {
        const code =
          body[1] === "x" || body[1] === "X"
            ? parseInt(body.slice(2), 16)
            : parseInt(body.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      return named[body.toLowerCase()] ?? match;
    })
    .trim();
}

/** An answer of Crossref, Open Library or PubMed: some write "&amp;" for "&" in it, as on a web page. */
const readAnswer = (text: string): unknown =>
  JSON.parse(text, (_key, value) => (typeof value === "string" ? decodeEntities(value) : value));

function makeDraft(
  base: Pick<SourceDraft, "kind" | "title" | "authors">,
  fields: Partial<SourceDraft>,
): SourceDraft {
  const present = Object.fromEntries(
    Object.entries(fields).filter(
      ([, value]) => typeof value === "string" && value.trim() !== "",
    ),
  );
  const creators = Array.isArray(fields.creators) && fields.creators.length ? { creators: fields.creators } : {};
  return { ...base, ...present, ...creators } as SourceDraft;
}

/**
 * The names a service gave, as lines for the Authors box. A line is read with its last word as the family name; where
 * that would be wrong ("García Márquez", an organisation, "Jr."), the parts are kept as well.
 */
function authorFields(people: SourceCreator[]): Pick<SourceDraft, "authors"> & { creators: SourceCreator[] } {
  const plain = people.every((person) => !person.suffix && !/\s/.test(person.literal ?? person.family ?? person.given ?? ""));
  return { authors: people.map(displayName), creators: plain ? [] : people };
}

type CrossrefName = { given?: string; family?: string; suffix?: string; name?: string };
const crossrefNames = (role: string, names: CrossrefName[] | undefined): SourceCreator[] =>
  (names ?? []).flatMap(({ name, ...parts }): SourceCreator[] => {
    const [given, whole, apart, literal] = [parts.given, parts.family, parts.suffix, name].map((part) => part?.trim());
    // Some publishers write the suffix into the family name: "Smith III".
    const [, family = whole, suffix = apart] = (!apart && /^(.+?),?\s+(Jr\.?|Sr\.?|II|III|IV)$/i.exec(whole ?? "")) || [];
    if (given || family) return [{ role, ...(given ? { given } : {}), ...(family ? { family } : {}), ...(suffix ? { suffix } : {}) }];
    return literal ? [{ role, literal, ...(role === "author" ? { organization: true } : {}) }] : [];
  });

type CrossrefDate = { "date-parts"?: (number | null)[][] };
type CrossrefWork = {
  type?: string;
  subtype?: string;
  title?: string[];
  "container-title"?: string[];
  editor?: CrossrefName[];
  event?: { name?: string };
  "article-number"?: string;
  "report-number"?: string;
  institution?: { name?: string }[];
  author?: CrossrefName[];
  volume?: string;
  issue?: string;
  page?: string;
  publisher?: string;
  DOI?: string;
  URL?: string;
  issued?: CrossrefDate;
  "published-print"?: CrossrefDate;
  "published-online"?: CrossrefDate;
  published?: CrossrefDate;
};

function crossrefDate(...dates: (CrossrefDate | undefined)[]) {
  for (const date of dates) {
    const [year, month, day] = date?.["date-parts"]?.[0] ?? [];
    if (typeof year !== "number") continue;
    if (typeof month === "number" && typeof day === "number")
      return `${year}-${pad(month)}-${pad(day)}`;
    return String(year);
  }
  return undefined;
}

export function mapCrossref(raw: unknown, doi: string): SourceDraft {
  const envelope = raw as { message?: CrossrefWork } | null;
  const work = envelope?.message ?? (envelope as CrossrefWork | null);
  if (!work || typeof work !== "object")
    throw new Error("No match found for that DOI");
  const container = work["container-title"]?.[0]?.trim() || undefined;
  const type = work.type ?? "";
  const kind: Source["kind"] =
    type === "journal-article"
      ? "journal"
      : type === "book-chapter"
        ? "chapter"
        : type === "proceedings-article"
          ? "conference"
          : type === "dissertation"
            ? "thesis"
            : type === "report"
              ? "report"
              : /^(book|monograph|edited-book|reference-book)$/.test(type)
                ? "book"
                : container
                  ? "journal"
                  : "website";
  const institution = work.institution?.[0]?.name?.trim() || undefined;
  const doctoral = /\b(doctoral|ph\.?d|dissertation)\b/i.test(
    `${work.title?.[0] ?? ""} ${work.subtype ?? ""}`,
  );
  const date = crossrefDate(
    work.issued,
    work["published-print"],
    work["published-online"],
    work.published,
  );
  const { authors, creators } = authorFields(crossrefNames("author", work.author));
  const url = work.URL && !/doi\.org/i.test(work.URL) ? work.URL : undefined;
  return makeDraft(
    { kind, title: work.title?.[0]?.trim() ?? "", authors },
    {
      year: kind === "website" ? date : date?.slice(0, 4),
      publisher: work.publisher,
      journal: kind === "journal" ? container : undefined,
      container: kind === "chapter" || kind === "conference" ? container : undefined,
      event: kind === "conference" ? work.event?.name : undefined,
      articleNumber: kind === "journal" ? work["article-number"] : undefined,
      reportNumber: kind === "report" ? work["report-number"] : undefined,
      institution: kind === "thesis" ? (institution ?? work.publisher) : undefined,
      genre: kind === "thesis" && doctoral ? "PhD diss." : undefined,
      website: kind === "website" ? work.publisher : undefined,
      volume: work.volume,
      issue: work.issue,
      pages: work.page?.replace(/\s*-+\s*/g, "–"),
      doi: work.DOI ?? doi,
      url,
      creators: [...creators, ...(kind === "chapter" ? crossrefNames("editor", work.editor) : [])],
    },
  );
}

type OpenLibraryBook = {
  title?: string;
  subtitle?: string;
  authors?: { name?: string }[];
  publishers?: { name?: string }[];
  publish_date?: string;
};

export function mapOpenLibrary(raw: unknown, isbn: string): SourceDraft {
  const book = (raw as Record<string, OpenLibraryBook | undefined> | null)?.[
    `ISBN:${isbn}`
  ];
  if (!book) throw new Error("No match found for that ISBN");
  return makeDraft(
    {
      kind: "book",
      title: [book.title, book.subtitle].filter(Boolean).join(": "),
      authors: (book.authors ?? [])
        .map((a) => (a.name ?? "").trim())
        .filter(Boolean),
    },
    {
      publisher: book.publishers?.[0]?.name,
      year: /\b(\d{4})\b/.exec(book.publish_date ?? "")?.[1],
      isbn,
    },
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** A degree written after a name, behind a comma: "Jane Doe, PhD". Only the first line, which no one is called, is read in any case ("Md" is a given name). */
const DEGREE = [
  /^(?:Ph\.?\s?D|D\.?\s?Phil|[BM]\.?Sc|PharmD|DrPH|Esq)\.?$/i,
  /^(?:[BM]\.?[AS]|[MJ]\.?D|Ed\.?D|R\.?N|M\.?P\.?[AH]|M\.?B\.?A|C\.?P\.?A|D\.?D\.?S|D\.?V\.?M)\.?$/,
];

/** What may be a credential beside a dropped degree: capitals alone ("BSN", "M. D."), or one short word with two capitals together or one at its end ("MEd", "PsyD"). One letter is an initial. */
const CREDENTIAL = /^(?!(?:II|III|IV)$)(?:[.\s-]*\p{Lu}[.\s-]*\p{Lu}[\p{Lu}.\s-]*|[^\s-]{0,12}(?:\p{Lu}\.?\p{Lu}[^\s-]{0,12}|\p{Ll}\p{Lu}))$/u;

/**
 * A name of a page's tags: "Family, Given" as it says, several names in one tag as they stand, else the last word is the family name.
 * `oneEach`: a citation_author tag, which holds one author and no more.
 */
const pageAuthor = (tagged: string, oneEach: boolean): SourceCreator => {
  // "Smith, John; Jones, M.A.": more than one person, as the page wrote them.
  if (tagged.includes(",") && /(?<!&(?!amp;)#?\w+);\s*\S|\s(?:and|&)\s/i.test(tagged)) return { role: "author", literal: tagged.trim() };
  const all = tagged.split(",").map((part) => part.trim());
  // "de Vries, ..." starts with a small word, so it is a family name too.
  const familyFirst = oneEach || /^\p{Ll}.*\p{Lu}/u.test(all[0]);
  // Capitals alone may be initials: behind a family name ("Doe, M.D."), and further on in a list of such names.
  const initials: boolean[] = [];
  const kept = all.filter((part, i) => {
    const degree = DEGREE.some((known) => known.test(part));
    initials[i] = i > 0 && /^[\p{Lu}.\s-]+$/u.test(part) && (!degree || (i === 1 ? familyFirst || !/\s/.test(all[0]) : initials[i - 2]));
    return !i || !degree || initials[i];
  });
  const name = kept.join(", ");
  // "Martin Luther King, Jr.": the name in its own order, then its suffix.
  const suffixed = /^([^,]+),\s*((?:Jr|Sr|II|III|IV)\.?)$/i.exec(name);
  if (suffixed && /\s/.test(suffixed[1])) return { ...pageAuthor(suffixed[1], oneEach), suffix: suffixed[2] };
  // "Harbor Trust, Inc." is one organisation.
  if (/,\s*(?:Inc|LLC|LLP|Ltd)\.?$/i.test(name)) return { role: "author", literal: name };
  // A degree right behind the first part: that part is a whole name, and what follows is not its given name.
  const whole = kept[1] !== all[1];
  // "Jane Doe, MD, PhD": several credentials, or a word no one can place, stay as the page wrote them.
  if (kept.length < all.length && kept.slice(1).some((part) => CREDENTIAL.test(part) || (whole && !/\s/.test(part)))) return { role: "author", literal: tagged.trim() };
  if (name.includes(",")) {
    const parts = taggedName(name, new Set());
    // "Jane Doe, John Roe" is two people. "Le Guin, Ursula K." ends in an initial and is one.
    const two = whole || !familyFirst && /\S\s+\S/.test(parts.family ?? "") && /\S\s+[^\s.]{2,}(?:\s+(?:Jr|Sr)\.?)?$/.test(parts.given ?? "");
    return { role: "author", ...(two || parts.given?.includes(",") ? { literal: name } : parts) };
  }
  // "John Smith Jr.": a suffix is not the family name.
  const { base, suffix } = splitSuffix(name);
  const words = base.split(/\s+/);
  const family = words.pop();
  return { role: "author", ...(words.length ? { given: words.join(" ") } : {}), family, ...(suffix ? { suffix } : {}) };
};

function attributesOf(tag: string) {
  const attributes: Record<string, string> = {};
  for (const match of tag.matchAll(
    /([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g,
  )) {
    attributes[match[1].toLowerCase()] = decodeEntities(
      match[2] ?? match[3] ?? match[4] ?? "",
    );
  }
  return attributes;
}

export function parseHtmlMetadata(html: string, url: string): SourceDraft {
  const meta = new Map<string, string[]>();
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = attributesOf(match[0]);
    const key = (attributes.name ?? attributes.property ?? "")
      .trim()
      .toLowerCase();
    const content = attributes.content?.trim();
    if (key && content) meta.set(key, [...(meta.get(key) ?? []), content]);
  }
  const one = (...keys: string[]) => {
    for (const key of keys) {
      const value = meta.get(key)?.[0];
      if (value) return value;
    }
    return undefined;
  };
  const tagTitle = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const title =
    one("citation_title", "og:title", "twitter:title") ??
    (tagTitle ? decodeEntities(tagTitle) : "");
  const citationAuthors = meta.get("citation_author") ?? [];
  const plainAuthors = meta.get("author") ?? [];
  const articleAuthors = (meta.get("article:author") ?? []).filter(
    (name) => !/^https?:/i.test(name),
  );
  const { authors, creators } = authorFields(
    [
      ...new Set(
        citationAuthors.length
          ? citationAuthors
          : plainAuthors.length
            ? plainAuthors
            : articleAuthors,
      ),
    ].map((name) => pageAuthor(name, citationAuthors.length > 0)),
  );
  const container = one("citation_journal_title");
  const dateText =
    one(
      "citation_publication_date",
      "citation_date",
      "article:published_time",
      "og:published_time",
      "dc.date",
      "date",
    ) ?? "";
  const iso = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(dateText);
  const fullDate = iso
    ? `${iso[1]}-${pad(Number(iso[2]))}-${pad(Number(iso[3]))}`
    : undefined;
  const year = /\b(\d{4})\b/.exec(dateText)?.[1];
  const firstPage = one("citation_firstpage");
  const lastPage = one("citation_lastpage");
  const doi = one("citation_doi");
  const host = hostOf(url);
  if (container) {
    return makeDraft(
      { kind: "journal", title, authors },
      {
        journal: container,
        volume: one("citation_volume"),
        issue: one("citation_issue"),
        pages: firstPage && lastPage ? `${firstPage}–${lastPage}` : firstPage,
        year,
        publisher: one("citation_publisher"),
        creators,
        doi: doi ? (normalizeDoi(doi) ?? undefined) : undefined,
      },
    );
  }
  return makeDraft(
    { kind: "website", title, authors },
    {
      website: one("og:site_name", "citation_website") ?? host,
      year: fullDate ?? year,
      url,
      creators,
      doi: doi ? (normalizeDoi(doi) ?? undefined) : undefined,
    },
  );
}

function finish(draft: SourceDraft, provider: string, today: string) {
  const source: SourceDraft = {
    ...draft,
    lookupNote: `Found on ${provider}`,
  };
  if (source.kind === "website") source.accessed = today;
  return { source, provider };
}

const encodePath = (doi: string) =>
  doi.split("/").map(encodeURIComponent).join("/");

async function lookupDoi(
  doi: string,
  get: FetchText,
  today: string,
): Promise<LookupResult> {
  let text: string;
  try {
    text = await get(`https://api.crossref.org/works/${encodePath(doi)}`);
  } catch (error) {
    if (error instanceof FetchFailure && error.status === 404)
      throw new Error("No match found for that DOI");
    throw new Error(crossrefDown);
  }
  let json: unknown;
  try {
    json = readAnswer(text);
  } catch {
    throw new Error("Crossref sent a response that could not be read");
  }
  return finish(mapCrossref(json, doi), "Crossref", today);
}

async function lookupIsbn(
  isbn: string,
  get: FetchText,
  today: string,
): Promise<LookupResult> {
  let text: string;
  try {
    text = await get(
      `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`,
    );
  } catch {
    throw new Error(openLibraryDown);
  }
  let json: unknown;
  try {
    json = readAnswer(text);
  } catch {
    throw new Error("Open Library sent a response that could not be read");
  }
  return finish(mapOpenLibrary(json, isbn), "Open Library", today);
}

type NcbiSummary = {
  title?: string;
  authors?: { name?: string; authtype?: string }[];
  fulljournalname?: string;
  source?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  pubdate?: string;
  epubdate?: string;
  articleids?: { idtype?: string; value?: string }[];
};

/** PubMed writes "Family Initials" (a Russian initial can be two letters: "IuA"), then "Jr", "Sr", "2nd" or "3rd"; a group stands as it is. */
function ncbiAuthor(name: string, group: boolean): SourceCreator {
  const match = group ? null : /^(.+?) ((?:\p{Lu}\p{Ll}?){1,4})(?: (Jr|Sr|\d(?:nd|rd|th)))?$/u.exec(name);
  if (!match) return { role: "author", literal: name, ...(group ? { organization: true } : {}) };
  const [, family, initials, suffix] = match;
  return { role: "author", given: initials.match(/\p{Lu}\p{Ll}?/gu)!.map((letter) => `${letter}.`).join(" "), family, ...(suffix ? { suffix: suffix.replace(/r$/, "r.") } : {}) };
}

function mapNcbiSummary(record: NcbiSummary): SourceDraft {
  const date = record.pubdate ?? record.epubdate ?? "";
  const { authors, creators } = authorFields((record.authors ?? []).flatMap(({ name, authtype }) =>
    name?.trim() ? [ncbiAuthor(name.trim(), authtype === "CollectiveName")] : []));
  return makeDraft(
    { kind: "journal", title: record.title?.trim() ?? "", authors },
    {
      creators,
      journal: record.fulljournalname?.trim() || record.source?.trim(),
      volume: record.volume,
      issue: record.issue,
      pages: record.pages?.replace(/\s*-+\s*/g, "–"),
      year: /\b(\d{4})\b/.exec(date)?.[1],
    },
  );
}

async function lookupPmid(
  pmid: string,
  database: "pubmed" | "pmc",
  get: FetchText,
  today: string,
  fallbackUrl?: string,
): Promise<LookupResult> {
  const endpoint =
    "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi" +
    `?db=${database}&id=${encodeURIComponent(pmid)}&retmode=json`;
  let text: string;
  try {
    text = await get(endpoint);
  } catch {
    if (fallbackUrl && !WEB) return lookupPageUrl(fallbackUrl, get, today);
    throw new Error(ncbiDown);
  }
  let raw: unknown;
  try {
    raw = readAnswer(text);
  } catch {
    throw new Error("NCBI sent a response that could not be read");
  }
  const record = (raw as { result?: Record<string, NcbiSummary> } | null)
    ?.result?.[pmid];
  if (!record) throw new Error("No match found for that PMID");
  const doi = normalizeDoi(
    record.articleids?.find(
      (articleId) => articleId.idtype?.toLowerCase() === "doi",
    )?.value ?? "",
  );
  if (doi) return lookupDoi(doi, get, today);
  return finish(mapNcbiSummary(record), "PubMed", today);
}

async function lookupPageUrl(
  url: string,
  get: FetchText,
  today: string,
): Promise<LookupResult> {
  if (WEB) throw new Error(browserBlocked);
  let html: string;
  try {
    html = await get(url);
  } catch (error) {
    const readable =
      error instanceof FetchFailure &&
      (isNativeApp() || error.status !== undefined);
    throw new Error(readable ? error.message : browserBlocked);
  }
  const draft = parseHtmlMetadata(html, url);
  if (draft.doi) {
    try {
      const resolved = await lookupDoi(draft.doi, get, today);
      return {
        ...resolved,
        source: { ...resolved.source, url: draft.url },
        html,
      };
    } catch {
      // The page's own metadata is still a usable draft.
    }
  }
  return { ...finish(draft, hostOf(url), today), html };
}

/** Looks up a DOI, ISBN, or web address. Returns a draft; the caller adds the id. */
export async function lookupIdentifier(
  input: string,
  options: LookupOptions = {},
): Promise<LookupResult> {
  const get = options.fetchText ?? fetchText;
  const today = options.today ?? localIsoDate();
  const identifier = parseIdentifier(input);
  if (identifier.kind === "doi") return lookupDoi(identifier.doi, get, today);
  if (identifier.kind === "isbn")
    return lookupIsbn(identifier.isbn, get, today);
  if (identifier.kind === "pmid")
    return lookupPmid(
      identifier.pmid,
      identifier.database ?? "pubmed",
      get,
      today,
      identifier.fallbackUrl,
    );
  return lookupPageUrl(identifier.url, get, today);
}
