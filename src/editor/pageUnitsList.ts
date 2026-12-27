// Lists as page units. A list item is no unit itself: each block of it is (a paragraph splits between lines under
// the usual two-line rule, a nested list recurses), so a list that reaches the bottom of a page breaks between two
// items and keeps counting, a long item continues on the next page and a break may fall between its blocks. The break
// before an item or before the first block of one is a `div.page-spacer` inside the `ul` / `ol`, a sibling of the
// `li`; a break before a later block of an item is a sibling of that block inside the `li`; a break inside a
// paragraph is the usual inline spacer.
import type { UnitCollector } from "./pageUnits";

export const collectList: UnitCollector = (node, offset, dom, depth, _ctx, api) => {
  api.descend(node, offset, dom, depth);
  return true;
};
