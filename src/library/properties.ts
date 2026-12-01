import type { LibraryState } from "./folders";

export type PropertyKind = "text" | "choice" | "date" | "tags";
export type PropertyDef = { id: string; name: string; kind: PropertyKind; options?: string[] };
export type PropertyValue = string | string[];
export type PropertyValues = Record<string, Record<string, PropertyValue>>;

export const PROPERTY_KINDS: readonly PropertyKind[] = ["text", "choice", "date", "tags"];

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Reads `properties` from a library file; a malformed entry or a repeated id costs only itself. */
export function parseProperties(raw: unknown): PropertyDef[] {
  if (!Array.isArray(raw)) return [];
  const out: PropertyDef[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    if (
      !record(item) ||
      typeof item.id !== "string" || !item.id || ids.has(item.id) ||
      typeof item.name !== "string" ||
      !PROPERTY_KINDS.some((kind) => kind === item.kind)
    )
      continue;
    ids.add(item.id);
    const options = Array.isArray(item.options)
      ? item.options.filter((o): o is string => typeof o === "string")
      : undefined;
    out.push({
      id: item.id,
      name: item.name,
      kind: item.kind as PropertyKind,
      ...(options ? { options } : {}),
    });
  }
  return out;
}

/** Reads `values` from a library file. Projects not in the library are kept (they may be in the
 *  Trash); a malformed value costs only itself. */
export function parseValues(raw: unknown): PropertyValues {
  const out: PropertyValues = {};
  if (!record(raw)) return out;
  for (const [projectId, byProperty] of Object.entries(raw)) {
    if (!record(byProperty)) continue;
    const kept: Record<string, PropertyValue> = {};
    for (const [propertyId, value] of Object.entries(byProperty)) {
      if (typeof value === "string") kept[propertyId] = value;
      else if (Array.isArray(value) && value.every((v) => typeof v === "string"))
        kept[propertyId] = [...(value as string[])];
    }
    if (Object.keys(kept).length) out[projectId] = kept;
  }
  return out;
}

function withProperties(state: LibraryState, properties: PropertyDef[], values: PropertyValues): LibraryState {
  const next: LibraryState = { ...state };
  if (properties.length) next.properties = properties;
  else delete next.properties;
  if (Object.keys(values).length) next.values = values;
  else delete next.values;
  return next;
}

const copyValues = (values: PropertyValues | undefined): PropertyValues =>
  Object.fromEntries(
    Object.entries(values ?? {}).map(([project, byProperty]) => [
      project,
      Object.fromEntries(
        Object.entries(byProperty).map(([id, v]) => [id, Array.isArray(v) ? [...v] : v]),
      ),
    ]),
  );

export function addProperty(state: LibraryState, def: PropertyDef): LibraryState {
  const name = def.name.trim();
  if (!def.id || !name || (state.properties ?? []).some((p) => p.id === def.id)) return state;
  const added: PropertyDef = { ...def, name, ...(def.options ? { options: [...def.options] } : {}) };
  return withProperties(state, [...(state.properties ?? []), added], copyValues(state.values));
}

export function renameProperty(state: LibraryState, id: string, name: string): LibraryState {
  const trimmed = name.trim();
  if (!trimmed || !(state.properties ?? []).some((p) => p.id === id)) return state;
  return withProperties(
    state,
    state.properties!.map((p) => (p.id === id ? { ...p, name: trimmed } : p)),
    copyValues(state.values),
  );
}

/** Removes the property and every project's value for it. */
export function removeProperty(state: LibraryState, id: string): LibraryState {
  if (!(state.properties ?? []).some((p) => p.id === id)) return state;
  const values = copyValues(state.values);
  for (const [project, byProperty] of Object.entries(values)) {
    delete byProperty[id];
    if (!Object.keys(byProperty).length) delete values[project];
  }
  return withProperties(state, state.properties!.filter((p) => p.id !== id), values);
}

/** `undefined` (or an empty string or list) clears the value. A property that does not exist
 *  takes no values. */
export function setValue(
  state: LibraryState,
  projectId: string,
  propertyId: string,
  value: PropertyValue | undefined,
): LibraryState {
  if (!(state.properties ?? []).some((p) => p.id === propertyId)) return state;
  const values = copyValues(state.values);
  const mine = { ...(values[projectId] ?? {}) };
  if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0))
    delete mine[propertyId];
  else mine[propertyId] = Array.isArray(value) ? [...value] : value;
  if (Object.keys(mine).length) values[projectId] = mine;
  else delete values[projectId];
  return withProperties(state, state.properties!.map((p) => ({ ...p })), values);
}

export function valueOf(state: LibraryState, projectId: string, propertyId: string): PropertyValue | undefined {
  return state.values?.[projectId]?.[propertyId];
}

/** The text a value is searched and shown as. */
export const valueText = (value: PropertyValue | undefined): string =>
  value === undefined ? "" : Array.isArray(value) ? value.join(", ") : value;

/** Empty last; text and choice by name, date by date, tags by first tag. Negative: `a` first. */
export function compareValues(kind: PropertyKind, a: PropertyValue | undefined, b: PropertyValue | undefined): number {
  const key = (v: PropertyValue | undefined): string | number | undefined => {
    if (v === undefined) return undefined;
    const first = Array.isArray(v) ? v[0] : v;
    if (first === undefined || first === "") return undefined;
    if (kind === "date") {
      const time = Date.parse(first);
      return Number.isNaN(time) ? first : time;
    }
    return first;
  };
  const ka = key(a);
  const kb = key(b);
  if (ka === undefined && kb === undefined) return 0;
  if (ka === undefined) return 1;
  if (kb === undefined) return -1;
  if (typeof ka === "number" && typeof kb === "number") return ka - kb;
  return String(ka).localeCompare(String(kb));
}
