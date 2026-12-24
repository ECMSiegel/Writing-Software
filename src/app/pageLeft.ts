// Where the page stands in a writing pane (CONTRACTS K10.6): one centre, kept inside the free room.
// Imports nothing: the room rule (app/workspaceFit.ts) and the floating panels' fit both use it.

export type PageRoom = {
  /** The width the page centres in with nothing beside it: the row less History, the page's scroll bar
   * and the sidebar as drawn. */
  alone: number;
  /** `alone` less the side panel and its divider. */
  pane: number;
  /** The drawn page width. */
  page: number;
  /** The page's own room on each side. */
  inset: number;
  /** What must stay free right of the page: a comment card column, or `inset`. */
  column: number;
  /** The page's left edge never goes left of this: a floating sidebar stands there. At least `inset`. */
  from?: number;
};

/** `centre` and `left` are the page's, from the pane's left edge; `start` and `end` are the room left
 * beside its two insets. */
export function pageLeft({ alone, pane, page, inset, column, from = inset }: PageRoom) {
  // Not even this page fits: no pads, and the pane scrolls sideways.
  if (from + page + inset > pane + 1e-9) {
    return { centre: inset + page / 2, left: inset, start: 0, end: 0, clipped: true };
  }
  // When the column does not fit beside the page either, the page stays at the left inset.
  const centre = Math.max(from + page / 2, Math.min(alone / 2, pane - column - page / 2));
  const left = centre - page / 2;
  return { centre, left, start: left - inset, end: pane - inset - centre - page / 2, clipped: false };
}
