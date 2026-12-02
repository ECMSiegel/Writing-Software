// Projects-page display preferences. Stored under a historical key; keep it compatible.
export const LIBRARY_KEY = "folio.workspace.library";
export const LIBRARY_SORTS = ["name", "added", "edited", "words", "sections", "custom"] as const;
export type PropertyKey = `prop:${string}`;
export type LibrarySort = (typeof LIBRARY_SORTS)[number] | PropertyKey;
const isPropertyKey = (value: unknown): value is PropertyKey =>
  typeof value === "string" && value.startsWith("prop:") && value.length > 5;
/** The sorts Custom falls back to until the owner sets a hand-made order. */
export const LIBRARY_FALLBACK_SORTS = ["name", "added", "edited", "words", "sections"] as const;
export type LibraryFallbackSort = (typeof LIBRARY_FALLBACK_SORTS)[number];
export const LIBRARY_COLUMNS = ["edited", "words", "sections", "added"] as const;
/** A built-in column or one of the owner's properties ("prop:<id>"). */
export type LibraryColumn = (typeof LIBRARY_COLUMNS)[number] | PropertyKey;
export type LibraryPreferences = {
  sort: LibrarySort;
  fallbackSort: LibraryFallbackSort;
  reverse: boolean;
  foldersFirst: boolean;
  /** Shown columns, in display order. */
  columns: LibraryColumn[];
  columnWidths: Record<string, number>;
  dateStyle: "exact" | "relative";
  /** Column key ("words", "prop:<id>") to the text a row's value must contain. */
  filters: Record<string, string>;
};
export const defaultLibraryPreferences: LibraryPreferences = {
  sort: "edited",
  fallbackSort: "edited",
  reverse: false,
  foldersFirst: true,
  columns: [...LIBRARY_COLUMNS],
  columnWidths: {},
  dateStyle: "exact",
  filters: {},
};

const plain = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export function readLibraryPreferences(
  store: Pick<Storage, "getItem">,
): LibraryPreferences {
  try {
    const raw: unknown = JSON.parse(store.getItem(LIBRARY_KEY) ?? "{}");
    const saved = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const { sort, fallbackSort, reverse, foldersFirst, columns } = defaultLibraryPreferences;
    return {
      sort: LIBRARY_SORTS.find((s) => s === saved.sort) ?? (isPropertyKey(saved.sort) ? saved.sort : sort),
      fallbackSort:
        LIBRARY_FALLBACK_SORTS.find((s) => s === saved.fallbackSort) ??
        fallbackSort,
      reverse: typeof saved.reverse === "boolean" ? saved.reverse : reverse,
      foldersFirst: typeof saved.foldersFirst === "boolean" ? saved.foldersFirst : foldersFirst,
      columns: Array.isArray(saved.columns)
        ? [...new Set(saved.columns)].filter((c): c is LibraryColumn => isPropertyKey(c) || LIBRARY_COLUMNS.some((k) => k === c))
        : [...columns],
      columnWidths: Object.fromEntries(
        Object.entries(plain(saved.columnWidths)).filter(
          (e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1]) && e[1] > 0,
        ),
      ),
      dateStyle: saved.dateStyle === "relative" ? "relative" : "exact",
      filters: Object.fromEntries(
        Object.entries(plain(saved.filters)).filter((e): e is [string, string] => typeof e[1] === "string"),
      ),
    };
  } catch {
    return { ...defaultLibraryPreferences, columns: [...LIBRARY_COLUMNS], columnWidths: {}, filters: {} };
  }
}

export function writeLibraryPreferences(
  store: Pick<Storage, "setItem">,
  prefs: LibraryPreferences,
): void {
  try {
    // Leave out a newer field while it still equals its default, so preferences saved
    // before those fields existed re-serialise identically; reading supplies the default.
    const { columnWidths, dateStyle, filters, ...rest } = prefs;
    const out: Record<string, unknown> = { ...rest };
    if (Object.keys(columnWidths).length > 0) out.columnWidths = columnWidths;
    if (dateStyle !== defaultLibraryPreferences.dateStyle) out.dateStyle = dateStyle;
    if (Object.keys(filters).length > 0) out.filters = filters;
    store.setItem(LIBRARY_KEY, JSON.stringify(out));
  } catch {
    // Storage can be unavailable; the page still works for this session.
  }
}

/**
 * What the page draws from saved preferences: property columns, property filters and a property
 * sort whose column is not in `propertyIds` are left out (a removed column, or a library that has
 * not been read or cannot be). `propertyIds` is only trusted once `ready`; before that every
 * property column and filter is ignored. The saved preferences are never changed, so an Undo or a
 * later good read brings them back. Returns `prefs` itself when nothing is stale.
 */
export function liveView(prefs: LibraryPreferences, propertyIds: string[], ready: boolean): LibraryPreferences {
  const known = (key: string) => !key.startsWith("prop:") || (ready && propertyIds.includes(key.slice(5)));
  const columns = prefs.columns.filter(known);
  const filters = Object.fromEntries(Object.entries(prefs.filters).filter(([key]) => known(key)));
  const sort = known(prefs.sort) ? prefs.sort : prefs.fallbackSort;
  if (
    columns.length === prefs.columns.length &&
    Object.keys(filters).length === Object.keys(prefs.filters).length &&
    sort === prefs.sort
  ) return prefs;
  return { ...prefs, columns, filters, sort };
}
