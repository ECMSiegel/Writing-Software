/** Add or remove one id while keeping the order of the other selected rows. */
export function toggle(selection: readonly string[], id: string): string[] {
  return selection.includes(id)
    ? selection.filter((selected) => selected !== id)
    : [...selection, id];
}

/** Select the inclusive range between two ids in the currently visible header list. */
export function range(
  selection: readonly string[],
  ids: readonly string[],
  from: string,
  to: string,
): string[] {
  const otherHeaders = selection.filter((id) => !ids.includes(id));
  const start = ids.indexOf(from);
  const end = ids.indexOf(to);
  if (start < 0 || end < 0)
    return ids.includes(to) ? [...otherHeaders, to] : otherHeaders;
  return [...otherHeaders, ...ids.slice(Math.min(start, end), Math.max(start, end) + 1)];
}

/** Move the selected block to the dragged row's destination, preserving its order. */
export function reorderSelection(
  ids: readonly string[],
  selection: readonly string[],
  visibleIds: readonly string[],
  from: number,
  to: number,
): string[] {
  if (from === to || from < 0 || to < 0 || from >= visibleIds.length || to >= visibleIds.length)
    return [...ids];
  const dragged = visibleIds[from];
  const moving = ids.filter((id) => selection.includes(id));
  if (moving.length < 2 || !moving.includes(dragged)) return [...ids];
  const target = visibleIds[to];
  if (moving.includes(target)) return [...ids];
  const remaining = ids.filter((id) => !moving.includes(id));
  const targetIndex = remaining.indexOf(target);
  if (targetIndex < 0) return [...ids];
  const insertAt = targetIndex + (to > from ? 1 : 0);
  remaining.splice(insertAt, 0, ...moving);
  return remaining;
}

/** Keep only the selected ids that are still on screen; returns the same array when nothing changes. */
export function prune(selection: readonly string[], visibleIds: readonly string[]): readonly string[] {
  const kept = selection.filter((id) => visibleIds.includes(id));
  return kept.length === selection.length ? selection : kept;
}
