// Block quotes as page units (cards RP-5 and RP-6). With
// `quoteSwitch.split` on, a quote is no unit itself: each of its children is
// (a paragraph with line boxes, a list that recurses through its own collector),
// so a quote that reaches the bottom of a page breaks between two paragraphs, or
// inside a long one. The first child starts where the quote starts, so when it
// does not fit the whole quote moves to the next page, as before.
import type { UnitCollector } from "./pageUnits";

/** `split`: one unit per block of the quote. `bar`: draw the quote bar across a break. */
export const quoteSwitch = { split: true, bar: true };

/**
 * With `bar` on, every unit under the quote carries the quote's bar, measured
 * from rects (computed padding is wrong one level deeper): `left` is the quote's
 * left edge relative to the unit's own left edge (where a spacer inside the
 * unit's paragraph is drawn), `blockLeft` the same edge relative to where a
 * spacer before the unit is drawn: the content box of the parent of the element
 * that starts at the unit's position (a list's padding or a paragraph's indent
 * lies between the two). `width` is the quote's left border. Unzoomed px;
 * `buildSpacers` draws covers from it.
 */
export const collectQuote: UnitCollector = (node, offset, dom, depth, ctx, api) => {
  if (!quoteSwitch.split) return false;
  if (!quoteSwitch.bar) {
    api.descend(node, offset, dom, depth);
    return true;
  }
  const quoteLeft = dom.getBoundingClientRect().left;
  const width = parseFloat(getComputedStyle(dom).borderLeftWidth) || 0;
  api.descend(node, offset, dom, depth, (unit, starter) => {
    const left = (quoteLeft - unit.getBoundingClientRect().left) / ctx.scale;
    const parent = starter.parentElement;
    if (!parent) return { bar: [{ left, width }] };
    const box = getComputedStyle(parent);
    const inset = (parseFloat(box.borderLeftWidth) || 0) + (parseFloat(box.paddingLeft) || 0);
    const blockLeft = (quoteLeft - parent.getBoundingClientRect().left) / ctx.scale - inset;
    return { bar: [{ left, width, blockLeft }] };
  });
  return true;
};
