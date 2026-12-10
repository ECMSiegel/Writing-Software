// Lists as page units (cards RP-3 and RP-4). With `listSwitch.items` on, each
// list item is one unit (depth 1), so a list that reaches the bottom of a page
// breaks between two items and keeps counting. With `listSwitch.inside` on too,
// an item is no unit itself: each block of it is (a paragraph splits between
// lines under the usual two-line rule, a nested list recurses), so a long item
// continues on the next page and a break may fall between its blocks. The break
// before an item or before the first block of one is a `div.page-spacer` inside
// the `ul` / `ol`, a sibling of the `li`; a break before a later block of an item
// is a sibling of that block inside the `li`; a break inside a paragraph is the
// usual inline spacer.
import type { UnitCollector } from "./pageUnits";

/** `items`: one unit per list item. `inside`: one unit per block of an item, nested lists too (needs `items`). */
export const listSwitch = { items: true, inside: true };

export const collectList: UnitCollector = (node, offset, dom, depth, _ctx, api) => {
  if (!listSwitch.items) return false;
  // Without `inside` a list item is one unit (the walker's default); only the list itself descends.
  if (node.type.name === "listItem" && !listSwitch.inside) return false;
  api.descend(node, offset, dom, depth);
  return true;
};
