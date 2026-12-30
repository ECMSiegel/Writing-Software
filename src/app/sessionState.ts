// Things the app remembers that are not settings: the last project, open tabs, saved templates,
// split-pane layout and goal baselines. Every key and stored shape is the one used before this file existed.
import { journalKey } from "../save-queue";
import { readSplit, writeSplit, type Split } from "../split";

/** The browser's own store, for code that takes a Storage (the save queue, journals, shortcut overrides). */
export function appStorage(): Storage {
  return localStorage;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}

/** A write that a full or blocked store refuses is let go: it is only not remembered, and nothing is removed for it. */
function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // It still holds for this session.
  }
}

const LAST_PROJECT = "folio.lastProject";
export const lastProject = (): string | null => localStorage.getItem(LAST_PROJECT);
export const rememberLastProject = (id: string): void => remember(LAST_PROJECT, id);
const LAST_SEEN_VERSION = "personal-word.lastSeenVersion";
export const lastSeenVersion = (): string | null => localStorage.getItem(LAST_SEEN_VERSION);
export const rememberSeenVersion = (version: string): void => remember(LAST_SEEN_VERSION, version);
export function forgetLastProject(id: string): void {
  if (localStorage.getItem(LAST_PROJECT) === id) localStorage.removeItem(LAST_PROJECT);
}

export const readTabs = <T>(): T[] => readJson<T[]>("personal-word.tabs", []);
export const writeTabs = (tabs: unknown): void => remember("personal-word.tabs", JSON.stringify(tabs));

export const readTemplates = <T>(): T[] => readJson<T[]>("personal-word.templates", []);
export const writeTemplates = (templates: unknown): void => remember("personal-word.templates", JSON.stringify(templates));
/** Sent after the saved templates were changed outside App.tsx, which holds the list and then reads it again. */
export const TEMPLATES_CHANGED_EVENT = "personal-word:templates-changed";

export type GoalBaseline = { date: string; words: number; timeZone?: string };
export const readGoalBaseline = (key: string): GoalBaseline | null => readJson<GoalBaseline | null>(key, null);
export const writeGoalBaseline = (key: string, value: GoalBaseline): void => remember(key, JSON.stringify(value));

export const loadSplit = (projectId: string, entryIds: string[], sourceIds: string[]): Split | null =>
  readSplit(localStorage, projectId, entryIds, sourceIds);
export const saveSplit = (projectId: string, split: Split | null): void => writeSplit(localStorage, projectId, split);

/** Saved-but-unfinished writing kept by the save queue: its raw entries, and whether one exists for a project. */
export function recoveryEntries(): [key: string, raw: string][] {
  return Object.keys(localStorage)
    .filter((k) => k.startsWith(journalKey("")))
    .map((k) => [k, localStorage.getItem(k)!]);
}
export const hasJournal = (id: string): boolean => !!localStorage.getItem(journalKey(id));
