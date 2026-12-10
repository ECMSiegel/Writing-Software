// Code blocks as page units (card RP-7). With `codeSwitch.split` on, a code
// block reports its lines (pageUnits.ts builds them like a paragraph's), so it
// may split between lines under the usual two-line rule; the break is an
// in-block `span.page-spacer[data-inline]` inside `pre > code`. The collector
// only makes the block one unit; the lines come from `measureUnits`.
import type { UnitCollector } from "./pageUnits";

/** `split`: a code block reports its lines, so it may split between lines. */
export const codeSwitch = { split: true };

export const collectCode: UnitCollector = (node, offset, dom, depth, _ctx, api) => {
  if (!codeSwitch.split) return false;
  api.leaf(node, offset, dom, depth);
  return true;
};
