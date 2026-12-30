import { invoke } from "@tauri-apps/api/core";
import { parseCslJson, type CslImportResult } from "./cslImport";
import { isNativeApp, type SourceDraft } from "./lookup";
import { SOURCE_IMPORT_FIELDS, type ExactDuplicateRow, type SourceImportReview } from "./sourceMerge";
import type { Source } from "./types";

export type ZoteroReadRequest = {
  resource: string;
  since?: number;
  start?: number;
  limit?: number;
};

export type ZoteroReadResponse = {
  items: Record<string, unknown>[];
  version?: number;
  nextStart?: number;
  totalResults?: number;
  notModified: boolean;
};

export type ZoteroOrigin = {
  itemKey?: string;
  version?: number;
  lastImportedFields?: Record<string, unknown>;
};

export type ZoteroFieldDiffStatus =
  | "cleanRemoteUpdate"
  | "localEditPreserved"
  | "conflict"
  | "unchanged";

export type ZoteroFieldDiffDetail = {
  field: string;
  status: ZoteroFieldDiffStatus;
  base: unknown;
  local: unknown;
  remote: unknown;
};

export type ZoteroDiff3 = {
  cleanRemoteUpdates: string[];
  localEditsPreserved: string[];
  conflicts: string[];
  fields: Record<string, ZoteroFieldDiffDetail>;
};

export type ZoteroExactDuplicateRow = ExactDuplicateRow & {
  diff3?: ZoteroDiff3;
};

export type ZoteroRefreshInfo = {
  mode: "unchanged" | "incremental" | "full";
  version?: number;
  removedSourceIds: string[];
  backSourceIds: string[];
  /** A full read came back with no items at all while sources with Zotero keys exist; nothing was marked removed. */
  emptyReply?: boolean;
};

export type ZoteroImportResult = Omit<CslImportResult, "review"> & {
  format: "zotero";
  zotero?: ZoteroRefreshInfo;
  review: Omit<SourceImportReview, "exactDuplicates"> & {
    exactDuplicates: ZoteroExactDuplicateRow[];
  };
};

export const ZOTERO_MIN_POLL_INTERVAL_MS = 30_000;

export const ZOTERO_COMPARED_FIELDS: readonly string[] = [
  ...SOURCE_IMPORT_FIELDS.filter((field) => !["cslId", "cslData", "authorsAndCreators"].includes(field)),
  "authors",
  "creators",
];

function isEmptyValue(v: unknown): boolean {
  if (v === undefined || v === null || v === "") return true;
  if (Array.isArray(v) && v.length === 0) return true;
  return false;
}

export function areFieldValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (isEmptyValue(a) && isEmptyValue(b)) return true;
  if (isEmptyValue(a) || isEmptyValue(b)) return false;
  if (
    (typeof a === "string" || typeof a === "number") &&
    (typeof b === "string" || typeof b === "number")
  ) {
    return String(a).trim() === String(b).trim();
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!areFieldValuesEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (typeof a === "object" && typeof b === "object" && a !== null && b !== null) {
    const keysA = Object.keys(a as object);
    const keysB = Object.keys(b as object);
    const allKeys = new Set([...keysA, ...keysB]);
    for (const k of allKeys) {
      if (
        !areFieldValuesEqual(
          (a as Record<string, unknown>)[k],
          (b as Record<string, unknown>)[k],
        )
      ) {
        return false;
      }
    }
    return true;
  }
  return false;
}

export function snapshotSourceFields(source: Source | SourceDraft): Record<string, unknown> {
  const snapshot: Record<string, unknown> = {};
  for (const field of ZOTERO_COMPARED_FIELDS) {
    const val = (source as Record<string, unknown>)[field];
    if (val !== undefined) {
      snapshot[field] = typeof val === "object" && val !== null ? structuredClone(val) : val;
    }
  }
  return snapshot;
}

export const ZOTERO_DESKTOP_ONLY = "Zotero refresh works in the desktop app only.";

/**
 * Fetches items from the local Zotero API through the native `zotero_read`
 * command (which enforces the loopback, redirect, time and size limits).
 * The browser preview never contacts Zotero.
 */
export async function fetchZoteroItems(request: ZoteroReadRequest): Promise<ZoteroReadResponse> {
  if (!isNativeApp()) throw new Error(ZOTERO_DESKTOP_ONLY);
  try {
    return await invoke<ZoteroReadResponse>("zotero_read", { request });
  } catch (error) {
    throw new Error(String(error));
  }
}

export const ZOTERO_PAGE_SIZE = 100;
export const ZOTERO_MAX_PAGES = 50;

/**
 * Reads every page of a Zotero resource (following the next-page link) through
 * the same loopback GET path. Throws instead of returning part of a library.
 */
export async function fetchAllZoteroItems(
  request: ZoteroReadRequest,
  options?: { maxPages?: number },
): Promise<ZoteroReadResponse> {
  const maxPages = options?.maxPages ?? ZOTERO_MAX_PAGES;
  const partial = (detail: string) =>
    new Error(`${detail} Nothing was imported, because only part of your Zotero library arrived.`);
  let first: ZoteroReadResponse | undefined;
  const items: Record<string, unknown>[] = [];
  let start = request.start;
  for (let page = 0; page < maxPages; page++) {
    const response = await fetchZoteroItems({ ...request, start, limit: request.limit ?? ZOTERO_PAGE_SIZE });
    if (!first) {
      first = response;
      if (response.notModified) return response;
    }
    items.push(...response.items);
    if (response.nextStart === undefined) {
      const total = response.totalResults ?? first.totalResults;
      // A full page with no paging headers (for example hidden from a browser
      // by cross-origin rules) may not be the end of the library.
      if (total === undefined && response.items.length >= (request.limit ?? ZOTERO_PAGE_SIZE)) {
        throw partial("Zotero sent a full page but did not say whether more items follow.");
      }
      if (total !== undefined && items.length < total) {
        throw partial(`Zotero reported ${total} items but sent only ${items.length}.`);
      }
      return { ...first, items, nextStart: undefined, totalResults: total };
    }
    if (response.nextStart <= (start ?? 0)) {
      throw partial("Zotero sent a next-page link that does not move forward.");
    }
    start = response.nextStart;
  }
  throw partial(`Your Zotero library has more items than this app reads in one refresh (${maxPages} pages).`);
}

/**
 * Computes a genuine 3-way merge diff comparing:
 * - Base: existingSource.cslData.zoteroOrigin.lastImportedFields
 * - Local: existingSource
 * - Remote: candidate
 */
export function computeZotero3WayDiff(
  localSource: Source,
  candidate: SourceDraft,
): ZoteroDiff3 {
  const origin = localSource.cslData?.zoteroOrigin as ZoteroOrigin | undefined;
  const baseFields = origin?.lastImportedFields;
  const hasBase = Boolean(baseFields && typeof baseFields === "object");

  const cleanRemoteUpdates: string[] = [];
  const localEditsPreserved: string[] = [];
  const conflicts: string[] = [];
  const fields: Record<string, ZoteroFieldDiffDetail> = {};

  const allKeys = new Set<string>([
    ...ZOTERO_COMPARED_FIELDS,
    ...(hasBase ? Object.keys(baseFields!) : []),
    ...Object.keys(candidate),
    ...Object.keys(localSource),
  ]);

  const excludedKeys = new Set([
    "id",
    "cslData",
    "lookupNote",
    "manualFull",
    "manualShort",
    "manualBibliography",
  ]);

  for (const key of allKeys) {
    if (excludedKeys.has(key)) continue;

    const baseVal = hasBase ? (baseFields as Record<string, unknown>)[key] : undefined;
    const localVal = (localSource as Record<string, unknown>)[key];
    const remoteVal = (candidate as Record<string, unknown>)[key];

    let status: ZoteroFieldDiffStatus = "unchanged";

    if (hasBase) {
      const localEqualBase = areFieldValuesEqual(localVal, baseVal);
      const remoteEqualBase = areFieldValuesEqual(remoteVal, baseVal);
      const localEqualRemote = areFieldValuesEqual(localVal, remoteVal);

      if (localEqualBase && !remoteEqualBase) {
        status = "cleanRemoteUpdate";
        cleanRemoteUpdates.push(key);
      } else if (!localEqualBase && remoteEqualBase) {
        status = "localEditPreserved";
        localEditsPreserved.push(key);
      } else if (!localEqualBase && !remoteEqualBase) {
        if (!localEqualRemote) {
          status = "conflict";
          conflicts.push(key);
        } else {
          status = "unchanged";
        }
      }
    } else {
      // Fallback when no lastImportedFields snapshot is available
      const localEqualRemote = areFieldValuesEqual(localVal, remoteVal);
      if (!localEqualRemote) {
        if (isEmptyValue(localVal) && !isEmptyValue(remoteVal)) {
          status = "cleanRemoteUpdate";
          cleanRemoteUpdates.push(key);
        } else if (!isEmptyValue(localVal) && isEmptyValue(remoteVal)) {
          status = "localEditPreserved";
          localEditsPreserved.push(key);
        } else {
          status = "conflict";
          conflicts.push(key);
        }
      }
    }

    if (
      status !== "unchanged" ||
      !isEmptyValue(baseVal) ||
      !isEmptyValue(localVal) ||
      !isEmptyValue(remoteVal)
    ) {
      fields[key] = {
        field: key,
        status,
        base: baseVal,
        local: localVal,
        remote: remoteVal,
      };
    }
  }

  return {
    cleanRemoteUpdates,
    localEditsPreserved,
    conflicts,
    fields,
  };
}

/**
 * Previews Zotero changes using a 3-way merge approach against lastImportedFields.
 * - Compares current local source vs incoming remote item vs lastImportedFields snapshot.
 * - Computes clean remote updates, local edits preserved, and true collisions.
 * - Remote deletion NEVER deletes local sources or unlinks footnotes/quotes.
 * - User manual citation overrides (manualFull, manualShort, manualBibliography) are preserved.
 * - Results are routed through the standard CslImportResult review structure.
 */
export function previewZoteroChanges(
  currentSources: Source[],
  receivedItems: Record<string, unknown>[],
  lastSyncVersion?: number,
): ZoteroImportResult {
  const result = parseCslJson(JSON.stringify(receivedItems), currentSources);
  Object.assign(result, { format: "zotero" });

  // Attach zoteroOrigin metadata to candidate drafts
  // Each draft keeps its own CSL item in cslData (parseCslJson skips untitled
  // items, so drafts do not line up with receivedItems by position).
  result.sources.forEach((candidate) => {
    const raw = (candidate.cslData ?? {}) as Record<string, unknown>;
    const itemKey = (raw.id as string) || (raw.key as string) || candidate.cslId || "";
    candidate.cslData = {
      ...(candidate.cslData ?? {}),
      zoteroOrigin: {
        itemKey,
        version: lastSyncVersion,
        lastImportedFields: snapshotSourceFields(candidate),
      } satisfies ZoteroOrigin,
    };
  });

  // Promote matched zoteroOrigin items into exactDuplicates if not already identified
  const exactIndices = new Set(result.review.exactDuplicates.map((row) => row.candidateIndex));
  const idsByKey = new Map<string, string[]>();
  for (const source of currentSources) {
    const origin = source.cslData?.zoteroOrigin as ZoteroOrigin | undefined;
    for (const key of new Set([origin?.itemKey, source.cslId])) {
      if (!key) continue;
      const ids = idsByKey.get(key);
      if (ids) ids.push(source.id);
      else idsByKey.set(key, [source.id]);
    }
  }
  result.sources.forEach((candidate, candidateIndex) => {
    if (exactIndices.has(candidateIndex)) return;
    const candidateKey = (candidate.cslData?.zoteroOrigin as ZoteroOrigin | undefined)?.itemKey || candidate.cslId;
    const matchedSourceIds = candidateKey ? idsByKey.get(candidateKey) : undefined;
    if (!matchedSourceIds) return;

    exactIndices.add(candidateIndex);
    result.review.exactDuplicates.push({
      candidateIndex,
      candidate,
      existingSourceIds: [...matchedSourceIds],
      matchedBy: ["external-id"],
    });
  });
  result.review.newSources = result.review.newSources.filter((row) => !exactIndices.has(row.candidateIndex));
  result.review.possibleMatches = result.review.possibleMatches.filter((row) => !exactIndices.has(row.candidateIndex));

  // Where each id stands first in the list: two sources can carry the same id.
  const places = new Map(currentSources.map((source, at) => [source.id, at] as const).reverse());
  // Finding 1 fix: Compute genuine 3-way merge diff against lastImportedFields for all exact duplicates
  for (const row of result.review.exactDuplicates as ZoteroExactDuplicateRow[]) {
    const matchedSource = currentSources[Math.min(...row.existingSourceIds.map((id) => places.get(id)!))];
    row.diff3 = computeZotero3WayDiff(matchedSource, row.candidate);
  }

  // Guarantee retention: existing sources are NEVER pruned or modified automatically.
  // Remote deletion does not delete local sources or unlink notes.
  return result as ZoteroImportResult;
}

export type PollOptions = {
  resource: string;
  /** The library version to start from, so the first request does not read the whole library. */
  since?: number;
  signal?: AbortSignal;
  onUpdate: (response: ZoteroReadResponse) => void;
};

/**
 * Managed polling helper for localhost Zotero updates with cancellation and bounded interval.
 */
export async function pollZoteroUpdates(options: PollOptions): Promise<void> {
  let lastVersion: number | undefined = options.since;

  while (!options.signal?.aborted) {
    try {
      const response = await fetchZoteroItems({ resource: options.resource, since: lastVersion });
      // A request under way cannot be stopped: its answer is dropped if the watch was stopped meanwhile.
      if (options.signal?.aborted) break;
      if (!response.notModified && response.version !== undefined && response.version !== lastVersion) {
        lastVersion = response.version;
        options.onUpdate(response);
      }
    } catch {
      // A read that fails is simply tried again after the wait.
    }

    if (options.signal?.aborted) break;

    // Await sleep or abort
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ZOTERO_MIN_POLL_INTERVAL_MS);
      if (options.signal) {
        options.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      }
    });
  }
}

const zoteroKeyIn = (text: string): string | null => {
  const match = /zotero\.org\/(?:users|groups)\/[^/]+\/items\/([A-Za-z0-9]+)\/?$/.exec(text.trim());
  return match ? match[1] : null;
};

/**
 * The Zotero item key of a source (its zoteroOrigin.itemKey first, then a cslId of the
 * form .../zotero.org/users/<id>/items/<KEY>) or of a bare CSL id. null when there is none.
 */
export function zoteroItemKey(source: Source | SourceDraft | string): string | null {
  if (typeof source === "string") return zoteroKeyIn(source);
  const origin = source.cslData?.zoteroOrigin as ZoteroOrigin | undefined;
  const fromOrigin = typeof origin?.itemKey === "string" ? origin.itemKey.trim() : "";
  if (fromOrigin) return zoteroKeyIn(fromOrigin) ?? fromOrigin;
  return source.cslId ? zoteroKeyIn(source.cslId) : null;
}

/** True for a source whose Zotero id names a group library. A refresh reads the personal library only, so it cannot say such an item is gone. */
function fromGroupLibrary(source: Source): boolean {
  const origin = source.cslData?.zoteroOrigin as ZoteroOrigin | undefined;
  const id = [origin?.itemKey, source.cslId].find((text) => typeof text === "string" && text.includes("zotero.org/"));
  return !!id?.includes("zotero.org/groups/");
}

/**
 * Reads Zotero once. With `since` (and not `full`) only changes are read; a full read also
 * finds sources whose Zotero item is gone ("removed") or has returned ("back"). Nothing here
 * changes a source: the caller decides what to mark.
 */
export async function refreshFromZotero(
  sources: Source[],
  options: { since?: number; full?: boolean },
): Promise<{ result: ZoteroImportResult | null; zotero: ZoteroRefreshInfo }> {
  const since = options.full ? undefined : options.since;
  const response = await fetchAllZoteroItems({ resource: "users/0/items", ...(since !== undefined ? { since } : {}) });
  if (response.notModified) {
    return { result: null, zotero: { mode: "unchanged", version: response.version ?? since, removedSourceIds: [], backSourceIds: [] } };
  }
  const full = since === undefined;
  const zotero: ZoteroRefreshInfo = { mode: full ? "full" : "incremental", version: response.version, removedSourceIds: [], backSourceIds: [] };
  if (full) {
    const present = new Set(response.items.flatMap((entry) => {
      const key = typeof entry.id === "string" ? zoteroItemKey(entry.id) ?? entry.id : null;
      return key ? [key] : [];
    }));
    const keyed = sources.flatMap((source) => {
      const key = fromGroupLibrary(source) ? null : zoteroItemKey(source);
      return key ? [{ source, key }] : [];
    });
    if (response.items.length === 0 && keyed.length > 0) {
      zotero.emptyReply = true;
    } else {
      for (const { source, key } of keyed) {
        if (!present.has(key)) zotero.removedSourceIds.push(source.id);
        else if (source.notInZotero) zotero.backSourceIds.push(source.id);
      }
      // Older versions marked these too, though the reply says nothing about a group library.
      for (const source of sources) if (source.notInZotero && fromGroupLibrary(source)) zotero.backSourceIds.push(source.id);
    }
  }
  const result = previewZoteroChanges(sources, response.items, response.version);
  result.zotero = zotero;
  return { result, zotero };
}

/** One plain sentence that says what a refresh found. */
export function zoteroStatusText(outcome: ZoteroRefreshInfo): string {
  if (outcome.emptyReply) return "Zotero sent an empty library, so no source was marked as removed.";
  if (outcome.mode === "unchanged") return "Nothing has changed in Zotero since the last refresh.";
  const removed = outcome.removedSourceIds.length;
  const back = outcome.backSourceIds.length;
  if (outcome.mode === "incremental") return "Read the changes made in Zotero since the last refresh.";
  const extras = [
    removed ? `${removed} ${removed === 1 ? "source is" : "sources are"} no longer in Zotero` : "",
    back ? `${back} ${back === 1 ? "source is" : "sources are"} back in Zotero` : "",
  ].filter(Boolean);
  return `Read the whole Zotero library${extras.length ? `; ${extras.join(" and ")}` : ""}.`;
}
