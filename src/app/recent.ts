// The last eight projects opened, newest first. Kept in the browser's own store under a key of
// its own (never a folio.* key); clearing it never touches a project.
export type RecentProject = { id: string; title: string };

const KEY = "personal-word.recentProjects";
const LIMIT = 8;

/** Fired on the document whenever the recent list changes, so the menu bridge rebuilds File > Open Recent. */
export const RECENT_CHANGED = "personal-word:recent-changed";
export function announceRecentChanged(): void {
  try {
    if (typeof document !== "undefined") document.dispatchEvent(new Event(RECENT_CHANGED));
  } catch {
    // No listener to tell; the menu is rebuilt on its next render anyway.
  }
}

function read(storage: Storage): RecentProject[] {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((r): r is RecentProject => !!r && typeof r.id === "string" && typeof r.title === "string")
      .map((r) => ({ id: r.id, title: r.title }))
      .slice(0, LIMIT);
  } catch {
    return [];
  }
}

function write(storage: Storage, list: RecentProject[]): void {
  try {
    storage.setItem(KEY, JSON.stringify(list.slice(0, LIMIT)));
  } catch {
    // The list is a convenience; a full or blocked store only means it is not remembered.
  }
}

// A stand-in that holds nothing, for a page where the browser store cannot be reached.
const nothing = { getItem: () => null, setItem() {}, removeItem() {} } as unknown as Storage;
const defaultStorage = (): Storage => {
  try {
    return typeof localStorage?.getItem === "function" ? localStorage : nothing;
  } catch {
    return nothing;
  }
};

export const recentProjects = (storage: Storage = defaultStorage()): RecentProject[] => read(storage);

/** Puts a project first (once, with its current title). */
export function noteOpened(id: string, title: string, storage: Storage = defaultStorage()): void {
  const list = read(storage);
  if (list[0]?.id === id && list[0].title === title) return;
  write(storage, [{ id, title }, ...list.filter((r) => r.id !== id)]);
}

export function forgetRecent(id: string, storage: Storage = defaultStorage()): void {
  write(storage, read(storage).filter((r) => r.id !== id));
}

/** Drops every project that is not in the saved list any more (deleted, or set aside in the Trash). */
export function pruneRecent(existing: ReadonlySet<string>, storage: Storage = defaultStorage()): void {
  const list = read(storage);
  const kept = list.filter((r) => existing.has(r.id));
  if (kept.length !== list.length) write(storage, kept);
}

/** "Clear Menu": the list only, never a project. */
export function clearRecent(storage: Storage = defaultStorage()): void {
  try {
    storage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
