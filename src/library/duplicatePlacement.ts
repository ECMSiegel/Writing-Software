import { containerOf, ROOT, savedItems, type ItemKey, type LibraryState } from "./folders";

/**
 * Owner decision 18: a duplicated project goes in the original's folder, directly after it in that
 * folder's saved order, with the original's column values copied, and is never pinned.
 * With no saved order for that folder nothing is saved for it (the copy shows where the sort puts
 * it), so a hand order is never disturbed and nothing else moves. Pure: returns a new library.
 */
export function placeDuplicate(state: LibraryState, originalId: string, copyId: string): LibraryState {
  const container = containerOf(state, originalId);
  const next: LibraryState = {
    ...state,
    placement: { ...state.placement },
    order: { ...state.order },
  };
  if (container !== ROOT) next.placement[copyId] = container;

  const copyKey: ItemKey = `p:${copyId}`;
  const originalKey: ItemKey = `p:${originalId}`;
  const saved = savedItems(state, container);
  if (saved?.includes(originalKey)) {
    const list = [...saved];
    list.splice(list.indexOf(originalKey) + 1, 0, copyKey);
    next.order[`items:${container}`] = list;
  }

  const mine = state.values?.[originalId];
  if (mine && Object.keys(mine).length)
    next.values = {
      ...state.values,
      [copyId]: structuredClone(mine),
    };
  return next;
}
