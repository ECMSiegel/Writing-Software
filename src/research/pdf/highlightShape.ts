import type { PdfHighlight } from "../types";

const isString = (value: unknown): value is string => typeof value === "string";
const isIndex = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** True when `value` has every field of a stored highlight with the right type. Anything else is skipped, never repaired. */
export function isPdfHighlight(value: unknown): value is PdfHighlight {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const h = value as Record<string, unknown>;
  return (
    isString(h.id) &&
    typeof h.v === "number" && Number.isFinite(h.v) &&
    isString(h.assetId) &&
    isString(h.holderId) &&
    isIndex(h.page) &&
    isIndex(h.start) &&
    isIndex(h.end) &&
    h.end >= h.start &&
    isString(h.text) &&
    isString(h.before) &&
    isString(h.after) &&
    Array.isArray(h.rects) &&
    h.rects.every((r) => Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === "number" && Number.isFinite(n))) &&
    isString(h.createdAt)
  );
}
