// Where the page stands in a writing pane: one centre, kept inside the free room.
// Imports nothing: the room rule (app/workspaceFit.ts) and the floating panels' fit both use it.

export type PageRoom = {
  /** The width the page centres in: the row less History, the page's scroll bar, the sidebar as drawn,
   * and the side panel and its divider. */
  pane: number;
  /** The drawn page width. */
  page: number;
  /** The page's own room on each side. */
  inset: number;
  /** What must stay free right of the page: a comment card column, or `inset`. */
  column: number;
  /** The page's left edge never goes left of this: a floating sidebar stands there. At least `inset`. */
  from?: number;
  /** What floats over the pane, when the sidebar and a side panel both show: the page stands midway between them,
   * as it does between docked ones. `room` is a width, `least` what the page must leave free on that side. */
  between?: { left: Side; right: Side };
};
type Side = { room: number; least: number };

/** `centre` is the page's, from the pane's left edge; `start` and `end` are the room left
 * beside its two insets. */
export function pageLeft({ pane, page, inset, column, from = inset, between }: PageRoom) {
  // Not even this page fits: no pads, and the pane scrolls sideways.
  if (from + page + inset > pane + 1e-9) {
    return { centre: inset + page / 2, start: 0, end: 0, clipped: true };
  }
  // When the column does not fit beside the page either, the page stays at the left inset.
  const plain = Math.max(from + page / 2, Math.min(pane / 2, pane - column - page / 2));
  let centre = plain;
  if (between) {
    // Moved off the plain place only as far as leaves both sides their room.
    const { left, right } = between;
    const middle = (left.room + pane - right.room) / 2;
    centre = middle > plain ? Math.max(plain, Math.min(middle, pane - right.least - page / 2))
      : Math.min(plain, Math.max(middle, from + page / 2, left.least + page / 2));
  }
  const left = centre - page / 2;
  return { centre, start: left - inset, end: pane - inset - centre - page / 2, clipped: false };
}
