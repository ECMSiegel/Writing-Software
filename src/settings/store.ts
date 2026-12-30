import { useSyncExternalStore, type ReactNode } from "react";
import { postNotice } from "../components/noticeQueue";
import type { Project } from "../model";
import type { ChangeOptions } from "../undo/stack";

export type Reach = "app" | "project";
export type TabId =
  | "general" | "appearance" | "writing" | "shortcuts" | "goals" | "storage";
export type Control =
  | { kind: "toggle" }
  | { kind: "choice"; options: { value: string; label: string }[] }
  | { kind: "number"; min: number; max: number; step: number; unit?: string }
  | { kind: "range"; min: number; max: number; step: number }
  | { kind: "custom"; render: (p: { value: unknown; set: (v: unknown) => void }) => ReactNode };

export type SettingDef<T> = {
  id: string;
  reach: Reach;
  default: T;
  parse: (raw: unknown) => T | undefined;
  label: string;
  tab: TabId;
  group: string;
  order?: number;
  keywords?: string[];
  /** One or two sentences shown as a tip when the pointer rests on the row's name or its control has keyboard focus; the wording is SETTING-TIPS.md's. */
  help?: string;
  /** A row that holds only file buttons: no reach mark and no Reset. */
  buttonsOnly?: true;
  /** False where this home cannot do what the row is for: it is then in no list and no search. */
  available?: () => boolean;
  /** Only how the writing is shown, like zoom and Page view: Undo passes it over. */
  viewOnly?: true;
  control: Control;
  /** A setting that exists today keeps its own key and its exact stored text. */
  legacy?: {
    key: string;
    read: (raw: string | null) => T | undefined;
    write: (value: T, raw: string | null) => string;
  };
  project?: { get: (p: Project) => T | undefined; set: (p: Project, value: T) => Project };
};

/** Where a new app setting is kept: one JSON map under this key, by setting id. */
export const SETTINGS_MAP_KEY = "folio.workspace.settings";

// What the store would not take, by key, until the app closes: the text (null: removed) and what the store holds instead.
const unkept = new Map<string, { text: string | null; over: string | null }>();

let told = false;
// Storage is looked up on use, never at import (the unit tests run without a browser).
let injected: Storage | null = null;
/** For tests: use this storage instead of the browser's. Pass null to go back. */
export function useStorage(store: Storage | null): void {
  injected = store;
  cache.clear();
  unkept.clear();
  told = false;
}
function storage(): Storage | null {
  try {
    return injected ?? (typeof localStorage === "undefined" ? null : localStorage);
  } catch {
    return null;
  }
}
function held(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
/** The stored text of a key, or what the store would not take, as long as its own has not changed since (another window). */
export function storedText(key: string): string | null {
  const now = held(key);
  const kept = unkept.get(key);
  if (!kept) return now;
  if (now === kept.over) return kept.text;
  unkept.delete(key);
  return now;
}
/** Write, or remove for null. Storage can be blocked or full; the choice then lasts until the app closes, and this is false. */
function keep(key: string, text: string | null): boolean {
  unkept.delete(key);
  try {
    const store = storage();
    if (store) {
      if (text === null) store.removeItem(key);
      else store.setItem(key, text);
      return true;
    }
  } catch {
    // remembered below
  }
  unkept.set(key, { text, over: held(key) });
  return false;
}

/** A change the writer made. One that is not stored is said, once in a session: the writer would think it is there next time. */
export function storeChoice(key: string, text: string | null): boolean {
  const stored = keep(key, text);
  if (!stored && !told) {
    told = true;
    postNotice({ text: "Settings could not be saved. Changes to them last only until the app closes." });
  }
  return stored;
}
/** Whether the last write of this app setting was refused. */
export const isUnsaved = (def: SettingDef<any>): boolean => unkept.has(def.legacy?.key ?? SETTINGS_MAP_KEY);

/** For code that writes a settings key itself: written past this, what is waiting in memory would pass for another window's change. */
export const settingsStorage = { getItem: storedText, setItem: keep };

const registry = new Map<string, SettingDef<any>>();
const listeners = new Set<() => void>();
const cache = new Map<string, { src: unknown; value: unknown }>();
/** App's own `mutate` and snapshot, as a project setting that changes the writing needs them. */
export type ProjectMutate = (change: (p: Project) => Project, edit?: undefined, undo?: ChangeOptions) => number | null;
export type OpenProject = {
  project: Project | null;
  mutate: ProjectMutate | null;
  snapshot: ((name: string) => Promise<void>) | null;
  /** App's notice line, for a setting that has to say something (AP-24b: the snapshot before a citation switch failed). Optional. */
  notify?: ((text: string) => void) | null;
};
let binding: OpenProject = { project: null, mutate: null, snapshot: null };
/** Project settings whose write is more than `project.set` (AP-24: the citation style switch moves citations). */
const takeovers = new Map<string, (value: any, open: () => OpenProject) => void>();

export function defineSetting<T>(def: SettingDef<T>): SettingDef<T> {
  registry.set(def.id, def);
  return def;
}
/** Every write of this project setting (its row, Reset, reset-all, the setup file) goes through `write`, given the value and the open project as it is at each moment. */
export function takeOverProjectWrite<T>(def: SettingDef<T>, write: (value: T, open: () => OpenProject) => void): void {
  takeovers.set(def.id, write);
}
export function allSettings(): SettingDef<unknown>[] {
  return [...registry.values()].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  ) as SettingDef<unknown>[];
}

/** App tells the store which project is open and how to change it (so saves, revisions and the queue stay in charge). */
export function bindProject(
  project: Project | null,
  mutate: ProjectMutate | null,
  snapshot: OpenProject["snapshot"] = null,
  say: OpenProject["notify"] = null,
): void {
  const was = binding.project;
  binding = { project, mutate, snapshot, notify: say };
  // Every key press makes a new project object: that is news here only when a setting kept in the project reads differently.
  const settings = (p: Project | null) => JSON.stringify([...registry.values()].filter((d) => d.reach === "project").map((d) => compute(d, p)));
  if (was !== project && (was?.id !== project?.id || settings(was) !== settings(project))) notify();
}

function readMap(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(storedText(SETTINGS_MAP_KEY) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function sourceOf(def: SettingDef<any>, project?: Project | null): unknown {
  if (def.reach === "project") return project ?? null;
  return storedText(def.legacy?.key ?? SETTINGS_MAP_KEY);
}

function compute<T>(def: SettingDef<T>, project?: Project | null): T {
  if (def.reach === "project") {
    const got = project && def.project ? def.project.get(project) : undefined;
    return got === undefined ? def.default : got;
  }
  if (def.legacy) {
    let got: T | undefined;
    try {
      got = def.legacy.read(storedText(def.legacy.key));
    } catch {
      got = undefined;
    }
    return got === undefined ? def.default : got;
  }
  const raw = readMap()[def.id];
  const got = raw === undefined ? undefined : def.parse(raw);
  return got === undefined ? def.default : got;
}

/** Whether the settings map holds a value for this app setting, "" included. No key means never chosen. */
export function hasStoredSetting<T>(def: SettingDef<T>): boolean {
  return readMap()[def.id] !== undefined;
}

/** The value now. Equal stored text gives the same object back, so React can compare it. */
export function readSetting<T>(def: SettingDef<T>, project?: Project | null): T {
  const p = project === undefined ? binding.project : project;
  const src = sourceOf(def, p);
  const hit = cache.get(def.id);
  if (hit && hit.src === src) return hit.value as T;
  const value = compute(def, p);
  cache.set(def.id, { src, value });
  return value;
}

function notify(): void {
  listeners.forEach((l) => l());
}
/** Run a function whenever any setting changes (for code outside React, such as applying a look). Returns the stop function. */
export function onSettingsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** False when the store would not take an app setting: it is then used only until the app closes. */
export function writeSetting<T>(def: SettingDef<T>, next: T | ((prev: T) => T)): boolean {
  const resolve = (prev: T): T => (typeof next === "function" ? (next as (p: T) => T)(prev) : next);
  if (def.reach === "project") {
    const takeover = takeovers.get(def.id);
    if (takeover) {
      // Only through its own write, never the plain one below (AP-24: no route may skip the move or the snapshot).
      if (def.project && binding.project && binding.mutate) {
        const had = def.project.get(binding.project);
        takeover(resolve(had === undefined ? def.default : had), () => binding);
      }
    } else if (def.project && binding.mutate) {
      const { get, set } = def.project;
      // Worked out inside mutate, against the project that is open at the moment of the write.
      // One step of undo, named after the row; nudges of one setting fold into it.
      binding.mutate((p) => {
        const had = get(p);
        const was = had === undefined ? def.default : had;
        const value = resolve(was);
        // A field that writes on leaving it hands back what was there: that is no change and no step.
        return JSON.stringify(value) === JSON.stringify(was) ? p : set(p, value);
      }, undefined, def.viewOnly ? { label: def.label, undo: false } : { label: def.label, undo: true, group: def.id });
    }
    return true;
  }
  const value = resolve(readSetting(def));
  const stored = def.legacy
    ? storeChoice(def.legacy.key, def.legacy.write(value, storedText(def.legacy.key)))
    : storeChoice(SETTINGS_MAP_KEY, JSON.stringify({ ...readMap(), [def.id]: value }));
  cache.delete(def.id);
  notify();
  return stored;
}

export function resetSetting<T>(def: SettingDef<T>): void {
  if (def.reach === "app" && !def.legacy) {
    const map = readMap();
    delete map[def.id];
    storeChoice(SETTINGS_MAP_KEY, JSON.stringify(map));
    cache.delete(def.id);
    notify();
    return;
  }
  if (def.reach === "app" && def.legacy && def.default === null) {
    // A default of "nothing stored" (side ruler follows the top) is the key being absent.
    storeChoice(def.legacy.key, null);
    cache.delete(def.id);
    notify();
    return;
  }
  writeSetting(def, def.default);
}

export function useSetting<T>(def: SettingDef<T>): [T, (v: T | ((prev: T) => T)) => void] {
  const value = useSyncExternalStore(
    onSettingsChange,
    () => readSetting(def),
    () => def.default,
  );
  const set = (next: T | ((prev: T) => T)) => writeSetting(def, next);
  return [value, set];
}

/** The stored shape of the two older switches that keep their own key. */
export function jsonBool(key: string): NonNullable<SettingDef<boolean>["legacy"]> {
  return {
    key,
    read: (raw) => parseBool(JSON.parse(raw ?? "null")),
    write: (value) => JSON.stringify(value),
  };
}
export const parseBool = (raw: unknown): boolean | undefined => (typeof raw === "boolean" ? raw : undefined);
