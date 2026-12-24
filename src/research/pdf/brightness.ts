const KEY = "folio.pdf.brightness";
const MIN = 25;
const MAX = 100;
const STEP = 5;
const LIMIT = 200;

/** Keeps a brightness percent in 25 to 100 on the 5-step grid; non-numbers become 100. */
export function clampBrightness(n: number): number {
  if (!Number.isFinite(n)) return MAX;
  return Math.min(MAX, Math.max(MIN, Math.round(n / STEP) * STEP));
}

function parseMap(raw: string | null): Map<string, number> {
  const map = new Map<string, number>();
  if (!raw) return map;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return map;
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value) && value >= MIN && value <= MAX) {
        map.set(id, clampBrightness(value));
      }
    }
  } catch {
    // Damaged text reads as an empty map so the page stays usable.
  }
  return map;
}

/** Reads one PDF's saved brightness percent (100 when unset, damaged, foreign or blocked). */
export function readBrightness(store: Pick<Storage, "getItem">, assetId: string): number {
  try {
    return parseMap(store.getItem(KEY)).get(assetId) ?? MAX;
  } catch {
    return MAX;
  }
}

/** Saves one PDF's brightness percent under folio.pdf.brightness (removed at 100, newest 200 kept). */
export function writeBrightness(store: Pick<Storage, "setItem" | "getItem">, assetId: string, pct: number): void {
  let raw: string | null;
  try {
    raw = store.getItem(KEY);
  } catch {
    return;
  }
  const map = parseMap(raw);
  const value = clampBrightness(pct);
  map.delete(assetId);
  if (value < MAX) {
    map.set(assetId, value);
    while (map.size > LIMIT) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }
  try {
    store.setItem(KEY, JSON.stringify(Object.fromEntries(map)));
  } catch {
    // Storage may be full or blocked; dimming still works for this view.
  }
}
