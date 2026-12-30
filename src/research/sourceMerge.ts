import type { SourceDraft } from "./lookup";
import type { Source } from "./types";
import { doiKey, isbnKey } from "./identifiers";

export type ExactMatchMethod = "doi" | "external-id" | "isbn-edition-type";
export type SourceReviewRow = { candidateIndex: number; candidate: SourceDraft };
export type ExactDuplicateRow = SourceReviewRow & {
  existingSourceIds: string[];
  matchedBy: ExactMatchMethod[];
};
export type PossibleMatchRow = SourceReviewRow & {
  matches: Array<{ existingSourceId: string; reasons: string[] }>;
};
export type SourceImportReview = {
  newSources: SourceReviewRow[];
  exactDuplicates: ExactDuplicateRow[];
  possibleMatches: PossibleMatchRow[];
  warnings: string[];
};

export const SOURCE_IMPORT_FIELDS = [
  "kind", "title", "shortTitle", "cslId", "edition", "authorsAndCreators", "container",
  "institution", "event", "publishedDate", "publisher", "year", "journal", "volume",
  "issue", "pages", "url", "doi", "accessed", "website", "isbn", "cslData",
  "articleNumber", "reportNumber", "genre", "medium", "duration", "archive", "archiveLocation", "unpublished",
  "eventPlace", "eventDate", "section", "periodicalKind", "status", "originalDate", "season", "episode", "changesOverTime",
] as const;
export type SourceImportField = (typeof SOURCE_IMPORT_FIELDS)[number];

const sourceImportFieldSet = new Set<string>(SOURCE_IMPORT_FIELDS);

export function mergeSourceFields(
  existing: Source,
  candidate: SourceDraft,
  selectedFields: readonly SourceImportField[] = [],
): Source {
  for (const field of selectedFields as readonly unknown[]) {
    if (typeof field !== "string" || !sourceImportFieldSet.has(field)) {
      throw new TypeError(`Unsupported source import field: ${String(field)}`);
    }
  }

  const merged: Source = { ...existing };
  const candidateValues = candidate as unknown as Record<string, unknown>;
  const mergedValues = merged as unknown as Record<string, unknown>;

  for (const field of new Set(selectedFields)) {
    if (field === "authorsAndCreators") {
      if (!Array.isArray(candidate.authors)) {
        throw new TypeError("Imported authors must be an array");
      }
      merged.authors = structuredClone(candidate.authors);
      if (candidate.creators !== undefined) merged.creators = structuredClone(candidate.creators);
      else delete merged.creators;
      continue;
    }

    if (!Object.hasOwn(candidateValues, field) || candidateValues[field] === undefined) continue;
    mergedValues[field] = structuredClone(candidateValues[field]);
  }

  return merged;
}

export function reviewSourceImport(
  candidates: SourceDraft[],
  existing: Source[],
): SourceImportReview {
  const newSources: SourceReviewRow[] = [];
  const exactDuplicates: ExactDuplicateRow[] = [];
  const possibleMatches: PossibleMatchRow[] = [];
  const warnings: string[] = [];

  // Nothing to compare with: every record is new.
  if (!existing.length)
    return { newSources: candidates.map((candidate, candidateIndex) => ({ candidateIndex, candidate })), exactDuplicates, possibleMatches, warnings };

  // The keys of a record are worked out once, and a record is compared only with those that share one of them:
  // a pair with none in common adds no row and no warning.
  const known = existing.map(matchKeys);
  const holders = new Map<string, number[]>();
  known.forEach((keys, at) => {
    for (const key of sharedKeys(keys)) {
      const list = holders.get(key);
      if (list) list.push(at);
      else holders.set(key, [at]);
    }
  });

  candidates.forEach((candidate, candidateIndex) => {
    const exactIds = new Set<string>();
    const methods = new Set<ExactMatchMethod>();
    const suggestions: PossibleMatchRow["matches"] = [];
    const own = matchKeys(candidate);
    const near = [...new Set(sharedKeys(own).flatMap((key) => holders.get(key) ?? []))].sort((a, b) => a - b);

    for (const at of near) {
      const source = existing[at], theirs = known[at];
      const conflictingDoi = Boolean(own.doi && theirs.doi && own.doi !== theirs.doi);
      const sameDoi = Boolean(own.doi && own.doi === theirs.doi);
      const sameIsbn = Boolean(own.isbn && own.isbn === theirs.isbn);
      const sameVerifiedExternal = Boolean(own.external && own.external === theirs.external);
      const sameUnverifiedId = Boolean(own.id && own.id === theirs.id && !own.external);

      const sameTitle = Boolean(own.title && own.title === theirs.title);
      // A part of a book shares the book's ISBN with the other parts, and from a BibTeX crossref its DOI too: such a
      // number counts only with the same title and authors. One DOI on two plainly different parts is the book's as well.
      const samePart = sameTitle && normalizeText(candidate.authors.join("|")) === normalizeText(source.authors.join("|"));
      const doiNamesIt = sameDoi && (samePart || !(borrowsDoi(candidate) || borrowsDoi(source) || (!sameTitle && otherPart(candidate, source))));
      if (doiNamesIt) methods.add("doi");
      if (!conflictingDoi && sameVerifiedExternal) methods.add("external-id");
      const sameIsbnEditionType = Boolean(
        !conflictingDoi && sameIsbn && candidate.kind === source.kind && (candidate.kind === "book" || samePart) &&
        own.edition && own.edition === theirs.edition,
      );
      if (sameIsbnEditionType) methods.add("isbn-edition-type");

      const reasons: string[] = [];
      const sameCreators = Boolean(own.creators && own.creators === theirs.creators);
      const sameYear = Boolean(own.year && own.year === theirs.year);
      const sameKind = candidate.kind === source.kind;

      if (sameTitle) reasons.push("title");
      if (sameCreators) reasons.push("creators");
      if (sameYear) reasons.push("year");
      if (sameKind) reasons.push("kind");
      if (sameIsbn) reasons.push("isbn");
      if (sameDoi) reasons.push("doi");
      if (sameVerifiedExternal) reasons.push("external-id");
      if (sameUnverifiedId) reasons.push("unverified-csl-id");
      if (conflictingDoi && (sameTitle || sameIsbn || sameVerifiedExternal || sameUnverifiedId || (sameCreators && sameYear && sameKind))) {
        reasons.push("conflicting-doi");
        warnings.push(`The imported source “${candidate.title}” has a DOI that differs from “${source.title}”. Review both records before choosing.`);
      }

      const isExact = doiNamesIt || (!conflictingDoi && (sameVerifiedExternal || sameIsbnEditionType));
      if (isExact) exactIds.add(source.id);
      else if (sameTitle || (sameCreators && sameYear && sameKind) || sameIsbn || sameDoi || sameVerifiedExternal || sameUnverifiedId) {
        suggestions.push({ existingSourceId: source.id, reasons });
      }
    }

    if (exactIds.size) {
      exactDuplicates.push({
        candidateIndex,
        candidate,
        existingSourceIds: [...exactIds],
        matchedBy: (["doi", "external-id", "isbn-edition-type"] as const).filter((method) => methods.has(method)),
      });
    } else if (suggestions.length) {
      possibleMatches.push({ candidateIndex, candidate, matches: suggestions });
    } else {
      newSources.push({ candidateIndex, candidate });
    }
  });

  return { newSources, exactDuplicates, possibleMatches, warnings: [...new Set(warnings)] };
}

export function validateSourceMergeUpdates(
  sources: Source[],
  updates: Array<{ candidateIndex: number; existingSourceId: string; fields: string[] }>,
): void {
  const replacements = new Set<string>();
  for (const update of updates) {
    const targets = sources.filter((s) => s.id === update.existingSourceId);
    if (targets.length !== 1) {
      throw new Error("This source identity is not unique. Nothing was updated.");
    }
    if (replacements.has(update.existingSourceId)) {
      throw new Error("Update an existing source from only one imported record at a time.");
    }
    if (!update.fields.length) {
      throw new Error("Choose the fields to update first.");
    }
    replacements.add(update.existingSourceId);
  }
}

const borrowsDoi = (source: SourceDraft | Source) =>
  Boolean((source.cslData?.bibtex as { fields?: { crossref?: string } } | undefined)?.fields?.crossref);

const isPart = (source: SourceDraft | Source) => source.kind === "chapter" || source.kind === "conference";
const firstPage = (source: SourceDraft | Source) => /\d+/.exec(source.pages ?? "")?.[0];

/** A book and a part of one, or two parts whose pages begin at different numbers. */
function otherPart(a: SourceDraft | Source, b: SourceDraft | Source): boolean {
  if ((a.kind === "book" && isPart(b)) || (b.kind === "book" && isPart(a))) return true;
  if (!isPart(a) || !isPart(b)) return false;
  const [one, other] = [firstPage(a), firstPage(b)];
  return Boolean(one && other && one !== other);
}

const matchKeys = (source: SourceDraft) => ({
  doi: source.doi ? doiKey(source.doi) : null,
  isbn: source.isbn ? isbnKey(source.isbn) : null,
  external: verifiedExternalId(source.cslId),
  id: normalizeText(source.cslId ?? ""),
  edition: normalizeText(source.edition ?? ""),
  title: normalizeText(source.title),
  creators: creatorKey(source),
  year: yearKey(source),
  kind: source.kind,
});

/** Two records can only match, or clash, when they have one of these in common. */
const sharedKeys = (keys: ReturnType<typeof matchKeys>): string[] => [
  ...(["doi", "isbn", "external", "id", "title"] as const).flatMap((name) => (keys[name] ? [`${name} ${keys[name]}`] : [])),
  ...(keys.creators && keys.year ? [`by ${keys.kind} ${keys.year} ${keys.creators}`] : []),
];

const normalizeText = (value: string): string => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

function verifiedExternalId(value: string | undefined): string | null {
  if (!value) return null;
  if (!/^https?:\/\/(?:www\.)?zotero\.org\/users\/\d+\/items\/[^/?#]+\/?$/i.test(value)) return null;
  try {
    const url = new URL(value);
    const match = /^\/users\/(\d+)\/items\/([^/]+)\/?$/.exec(url.pathname);
    return match ? `zotero:${match[1]}:${match[2]}` : null;
  } catch {
    return null;
  }
}

function creatorKey(source: Pick<SourceDraft, "creators" | "authors"> | Pick<Source, "creators" | "authors">): string {
  const creators = (source.creators ?? []).flatMap((creator) => {
    const fields = [creator.role, creator.given, creator.family, creator.literal].map((field) => normalizeText(field ?? ""));
    return fields.slice(1).some(Boolean) ? [fields.join("\u001f")] : [];
  });
  const values = creators.length
    ? creators
    : source.authors.map((author) => `author\u001f${normalizeText(author)}`).filter((author) => author !== "author\u001f");
  return values.join("\u001e");
}

function yearKey(source: Pick<SourceDraft, "year" | "publishedDate"> | Pick<Source, "year" | "publishedDate">): string {
  const value = source.year?.trim() || source.publishedDate?.trim() || "";
  const year = /^(\d{4})/.exec(value)?.[1] ?? "";
  return year;
}
