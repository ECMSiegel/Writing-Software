export type AnchorSlot = {
  id: string;
  top: number;
  bottom: number;
};

export type ScrollAnchor = {
  id: string;
  offset: number;
};

/** Picks the first slot whose bottom is below `viewTop`, recording `offset = top - viewTop`. */
export function pickAnchor(slots: AnchorSlot[], viewTop: number): ScrollAnchor | null {
  if (slots.length === 0) return null;
  const slot = slots.find((s) => s.bottom > viewTop) ?? slots[slots.length - 1];
  return { id: slot.id, offset: slot.top - viewTop };
}

/**
 * Scroll delta to restore `anchor` to its `offset` relative to `viewTop`:
 * `newTop - viewTop - anchor.offset`.
 */
export function anchorCorrection(anchor: ScrollAnchor, newTop: number, viewTop: number): number {
  return newTop - viewTop - anchor.offset;
}
