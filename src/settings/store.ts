import { useSyncExternalStore, type ReactNode } from "react";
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
  | { kind: "text" }
  | { kind: "custom"; render: (p: { value: unknown; set: (v: unknown) => void }) => ReactNode };

export type SettingDef<T> = {
  id: string;
  reach: Reach;
  default: T;
  parse: (raw: unknown) => T | undefined;
  label: string;
  tab: TabId;
  group: string;
  /** A small heading inside a group (Writing > This document). */
  subgroup?: string;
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

// Storage is looked up on use, never at import (the unit tests run without a browser).
let injected: Storage | null = null;
/** For tests: use this storage instead of the browser's. Pass null to go back. */
export function useStorage(store: Storage | null): void {
  injected = store;
  cache.clear();
}
function storage(): Storage | null {
  try {
    return injected ?? (typeof localStorage === "undefined" ? null : localStorage);
  } catch {
    return null;
  }
}
function getRaw(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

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
  const changed = binding.project !== project;
  binding = { project, mutate, snapshot, notify: say };
  if (changed) notify();
}

function readMap(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(getRaw(SETTINGS_MAP_KEY) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function sourceOf(def: SettingDef<any>, project?: Project | null): unknown {
  if (def.reach === "project") return project ?? null;
  return getRaw(def.legacy?.key ?? SETTINGS_MAP_KEY);
}

function compute<T>(def: SettingDef<T>, project?: Project | null): T {
  if (def.reach === "project") {
    const got = project && def.project ? def.project.get(project) : undefined;
    return got === undefined ? def.default : got;
  }
  if (def.legacy) {
    let got: T | undefined;
    try {
      got = def.legacy.read(getRaw(def.legacy.key));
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
  return subscribe(listener);
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function writeSetting<T>(def: SettingDef<T>, next: T | ((prev: T) => T)): void {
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
    return;
  }
  const value = resolve(readSetting(def));
  try {
    const store = storage();
    if (store) {
      if (def.legacy) {
        store.setItem(def.legacy.key, def.legacy.write(value, getRaw(def.legacy.key)));
      } else {
        store.setItem(SETTINGS_MAP_KEY, JSON.stringify({ ...readMap(), [def.id]: value }));
      }
    }
  } catch {
    // Storage can be blocked; the choice then lasts until the app closes.
  }
  cache.delete(def.id);
  notify();
}

export function resetSetting<T>(def: SettingDef<T>): void {
  if (def.reach === "app" && !def.legacy) {
    const map = readMap();
    delete map[def.id];
    try {
      storage()?.setItem(SETTINGS_MAP_KEY, JSON.stringify(map));
    } catch {
      // see writeSetting
    }
    cache.delete(def.id);
    notify();
    return;
  }
  if (def.reach === "app" && def.legacy && def.default === null) {
    // A default of "nothing stored" (side ruler follows the top) is the key being absent.
    try {
      storage()?.removeItem(def.legacy.key);
    } catch {
      // see writeSetting
    }
    cache.delete(def.id);
    notify();
    return;
  }
  writeSetting(def, def.default);
}

export function useSetting<T>(def: SettingDef<T>): [T, (v: T | ((prev: T) => T)) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => readSetting(def),
    () => def.default,
  );
  const set = (next: T | ((prev: T) => T)) => writeSetting(def, next);
  return [value, set];
}

/** The stored shape of most yes/no settings today: JSON `true` or `false` under their own key. */
export function jsonBool(key: string): NonNullable<SettingDef<boolean>["legacy"]> {
  return {
    key,
    read: (raw) => {
      try {
        const v: unknown = JSON.parse(raw ?? "null");
        return typeof v === "boolean" ? v : undefined;
      } catch {
        return undefined;
      }
    },
    write: (value) => JSON.stringify(value),
  };
}
export const parseBool = (raw: unknown): boolean | undefined => (typeof raw === "boolean" ? raw : undefined);
