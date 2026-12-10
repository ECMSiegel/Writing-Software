# RP-2 notes (T621, wk-RP-1)
CLAIMED, not VERIFIED. Chromium only; not seen in the Mac app's WebKit.

## What changed
- `src/editor/pageUnits.ts` (new): `UnitContext`, `UnitCollector`, `collectors` (keys `bulletList, orderedList, listItem, blockquote, codeBlock, table`), `measureUnits(view, surface, scale, noteHeights?)` returning `{ units, doms, glyphs, natural }`. It is the old `doc.forEach` body of `measure()` moved over (plus the in-paragraph-spacer `inner` map, which the walker needs), run through a `visit` that first asks `collectors[node.type.name]`; a falsy answer (or no collector) makes the node one unit. `api.leaf(node, offset, dom, depth, extra?)` and `api.descend(node, offset, dom, depth)` as in "Provides". `offset` is the document position before the node.
- A unit's `pos` is the outermost node that starts where it starts (`outerStart`, only used below top level), `depth` is set only when > 0, `spacer` and the neighbour test read the element at `pos`, `top` and `height` the unit's own element. `lines` is built for `paragraph`, and for `codeBlock` only when `codeSwitch.split` is true (the one condition RP-7 relies on).
- Four stub files `pageUnitsList.ts`, `pageUnitsQuote.ts`, `pageUnitsCode.ts`, `pageUnitsTable.ts`: each exports its switch (all `false`: `listSwitch {items, inside}`, `quoteSwitch {split, bar}`, `codeSwitch {split}`, `tableSwitch {rows, merged, header}`) and `collectList/Quote/Code/Table` returning `false`.
- `src/editor/pagination.ts` (540 -> about 480 lines): `measure()` now computes scale, calls `measureUnits`, then `planPages` as before; the unused imports went. Nothing else in it changed. `staticPagination.ts`, `PagedSheet.tsx`, `Writer.tsx` untouched. No existing test edited.
- `src/editor/pageUnits.test.ts` (new, 8 tests, node, fake DOM).

## Fail-first
- The unit test was written after the code (my slip), so it was shown to fail by doctoring: `outerStart` replaced by the node's own offset gave `Tests 2 failed | 6 passed` (`expected [0, 7, 24, ...] to deeply equal [0, 7, 23, ...]` and `expected 9 to be 7`); restored, 8 passed.
- Card's second line (`rp-units.spec.ts` fails if a stub collector returns true and emits nothing): NOT REPRODUCED. With `collectList` returning true the spec still passed (2 passed, `v6/RP-2-logs/doctored.log`): the planner reads the gap to the next unit, so a missing unit mid-page leaves every page break where it was (the unit test "emitting no unit for a node leaves it out" covers the walker side). Instead the spec was shown to catch the new walker with +1 px on every unit height (restored right after the build): `Error: expect(string).toMatchSnapshot(expected) failed`, 1 failed, 1 passed (`doctored3.log`).

## Checks
- TSC: `npx tsc -b` no output.
- PAGEUNIT: 5 existing files, 48 tests (same as RP-1's baseline); with `pageSpacers.test.ts` (5) and `pageUnits.test.ts` (8): 11 files, 97 tests with BUDGET and GUARDS files, all passed. UNIT(pageUnits.test.ts): 8 passed.
- PAGESPEC + rp-units + performance, one run, workers=1, load average about 4: 28 passed, 0 failed (PAGESPEC 20 = baseline 20; rp-units 2; performance 6, including "page view on a 90-page section" and both 100k-word tests, which failed under load 80 in RP-1's run; so the RP-1 timing worry is settled on a quiet machine, for RP-1 + RP-2 together). Log `v6/RP-2-logs/after.log`.
- `git diff --stat` for `staticPagination.ts`, `Writer.tsx`, `PagedSheet.tsx`: empty.

## Mac-only check
Same hand-test lines as RP-1: a long document in page view keeps its page breaks; typing and arrows across a break feel the same. CLAIMED in Chromium only; not seen in the Mac app's WebKit.

## Document lines
For `docs/architecture.md` (FIN): "`pageUnits.ts` walks the document through a registry of collectors (one file per block type) and returns the units the planner places; today each collector declines, so a unit is a top-level block."

## Card vs code
No difference in the code. One difference in the card's own claim: see "Fail-first", the stub-returns-true check does not fail the spec.
