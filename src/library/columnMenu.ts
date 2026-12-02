import type { ContextMenuItem } from "../components/ContextMenu";
import { LIBRARY_COLUMNS, type LibraryColumn } from "../libraryPreferences";
import type { PropertyDef } from "./properties";

export const COLUMN_LABELS: Record<LibraryColumn, string> = {
  edited: "Edited",
  words: "Words",
  sections: "Sections",
  added: "Added",
};

/** One checkable row per column; a shown column is ticked. */
export function columnMenuItems(
  columns: LibraryColumn[],
  properties: PropertyDef[],
  toggle: (column: LibraryColumn) => void,
): ContextMenuItem[] {
  const all: LibraryColumn[] = [...LIBRARY_COLUMNS, ...properties.map((p) => `prop:${p.id}` as const)];
  const label = (column: LibraryColumn) =>
    column.startsWith("prop:")
      ? properties.find((p) => p.id === column.slice(5))?.name ?? "Unknown column"
      : COLUMN_LABELS[column];
  return all.map((column) => ({
    label: label(column),
    checked: columns.includes(column),
    run: () => toggle(column),
  }));
}

/** The column list after ticking or unticking one. A built-in column that comes back returns to its
 *  own place among the built-ins (LIBRARY_COLUMNS order); a property column is added at the end. */
export function toggleColumn(columns: LibraryColumn[], column: LibraryColumn): LibraryColumn[] {
  if (columns.includes(column)) return columns.filter((c) => c !== column);
  const at = LIBRARY_COLUMNS.findIndex((c) => c === column);
  if (at < 0) return [...columns, column];
  const later = columns.findIndex((c) => LIBRARY_COLUMNS.findIndex((k) => k === c) > at);
  if (later >= 0) return [...columns.slice(0, later), column, ...columns.slice(later)];
  let lastEarlier = -1;
  columns.forEach((c, i) => {
    const place = LIBRARY_COLUMNS.findIndex((k) => k === c);
    if (place >= 0 && place < at) lastEarlier = i;
  });
  return lastEarlier >= 0
    ? [...columns.slice(0, lastEarlier + 1), column, ...columns.slice(lastEarlier + 1)]
    : [...columns, column];
}
