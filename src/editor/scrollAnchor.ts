export type AnchorSlot = {
  id: string;
  top: number;
  bottom: number;
};

export type ScrollAnchor = {
  id: string;
  offset: number;
  vanished?: boolean;
};

/**
 * Picks the first slot whose bottom is below `viewTop`, recording `offset = top - viewTop`.
 * When `targetId` and `previousOrder` are given and `targetId` vanished from `slots`, falls
 * back to the next surviving slot in `previousOrder`, else the previous surviving slot,
 * else the first slot in `slots`, with `vanished: true`.
 */
export function pickAnchor(
  slots: AnchorSlot[],
  viewTop: number,
  previousOrder?: string[],
  targetId?: string,
): ScrollAnchor | null {
  if (slots.length === 0) return null;

  if (targetId !== undefined && previousOrder !== undefined) {
    const direct = slots.find((s) => s.id === targetId);
    if (direct) return { id: direct.id, offset: direct.top - viewTop, vanished: false };

    const byId = new Map(slots.map((s) => [s.id, s]));
    const oldIdx = previousOrder.indexOf(targetId);
    if (oldIdx >= 0) {
      for (let i = oldIdx + 1; i < previousOrder.length; i++) {
        const hit = byId.get(previousOrder[i]);
        if (hit) return { id: hit.id, offset: hit.top - viewTop, vanished: true };
      }
      for (let i = oldIdx - 1; i >= 0; i--) {
        const hit = byId.get(previousOrder[i]);
        if (hit) return { id: hit.id, offset: hit.top - viewTop, vanished: true };
      }
    }
    const first = slots[0];
    return { id: first.id, offset: first.top - viewTop, vanished: true };
  }

  const slot = slots.find((s) => s.bottom > viewTop) ?? slots[slots.length - 1];
  return { id: slot.id, offset: slot.top - viewTop, vanished: false };
}

/**
 * Scroll delta to restore `anchor` to its `offset` relative to `viewTop`:
 * `newTop - viewTop - anchor.offset`.
 */
export function anchorCorrection(anchor: ScrollAnchor, newTop: number, viewTop: number): number {
  return newTop - viewTop - anchor.offset;
}
