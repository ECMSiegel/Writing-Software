// WS-4: the pure parts of OverflowTip (src/components/OverflowTip.tsx), kept apart so they can be unit-tested.

/** A tip is wanted when `always` is set, or when the text is cut: its scroll width passes its box by more than 1 px. */
export function tipWanted(always: boolean, scrollWidth: number, clientWidth: number): boolean {
  return always || scrollWidth > clientWidth + 1;
}

/**
 * Where the tip goes, in window coordinates: below the anchor and start-aligned; above it when it does not fit below
 * but fits above; its left edge kept inside the window, `gap` from either side.
 */
export function placeTip(
  anchor: { left: number; top: number; bottom: number; width: number },
  tip: { width: number; height: number },
  view: { width: number; height: number },
  gap: number,
): { left: number; top: number } {
  const below = anchor.bottom + gap;
  const above = anchor.top - gap - tip.height;
  const top = below + tip.height > view.height - gap && above >= gap ? above : below;
  const left = Math.max(gap, Math.min(anchor.left, view.width - tip.width - gap));
  return { left, top };
}

/**
 * The box a tip is placed against: the child; or, with `rowFocus` (a name with its control beside or under it), the
 * child's left edge and width but the whole row's top and bottom, so the tip never lies on the control it describes.
 */
export function tipAnchor(
  child: { left: number; top: number; bottom: number; width: number },
  row: { top: number; bottom: number } | null,
): { left: number; top: number; bottom: number; width: number } {
  return row ? { ...child, top: Math.min(child.top, row.top), bottom: Math.max(child.bottom, row.bottom) } : child;
}

/**
 * The element that gets `aria-describedby`: the focused element when it is the child or inside it, or, with
 * `rowFocus`, inside the child's parent element; else null. So a checkbox inside a label gets it, never the label.
 */
export function tipOwner(focused: Element | null, child: Element, rowFocus: boolean): Element | null {
  if (!focused) return null;
  if (child.contains(focused)) return focused;
  if (rowFocus && child.parentElement?.contains(focused)) return focused;
  return null;
}

/** Where the tip is drawn: inside the nearest open dialog that holds the child (so it is never behind it), else the body. */
export function tipHost(child: Element): Element {
  return child.closest("dialog, [role='dialog'], [aria-modal='true']") ?? child.ownerDocument.body;
}

const ids = (value: string | null) => (value ?? "").split(/\s+/).filter(Boolean);

/** The ids in `existing` with `id` added at the end, once. */
export function addDescribedBy(existing: string | null, id: string): string {
  const list = ids(existing);
  return (list.includes(id) ? list : [...list, id]).join(" ");
}

/** The ids in `existing` without `id`, in their order; null when none is left. */
export function removeDescribedBy(existing: string | null, id: string): string | null {
  const list = ids(existing).filter((x) => x !== id);
  return list.length ? list.join(" ") : null;
}
