# MY45c (T486): layout budget also counts block-size and min-block-size

## Change
- src/layoutPrimitives.test.ts: SPACING_PROP now also matches `block-size` and `min-block-size`.
- src/components/drag-reorder.css: deleted the redundant `block-size: 100%;` in the horizontal drop-line rule
  (`[data-drag-axis="x"] [data-drag-edge]::after`). `top: 0; bottom: 0` already size the line. Budget stays 1.
- src/layoutBudget.json: "src/history/history.css" raised 0 to 2, ONCE. This is the owner's recorded
  accounting correction, owner answer 40 (team/DECISIONS.md, 2026-12-03). The History slider tick and thumb
  block sizes (lines 27 and 35). No visible change. From now on it may only go down.

## Fail-first (before any change to the budget or CSS)
Command: `npx vitest run src/layoutPrimitives.test.ts` with only the regex edited.
Output (the failing assertion):
```
 FAIL  src/layoutPrimitives.test.ts > layout primitives guard > (a) hand-written spacing per CSS file equals src/layoutBudget.json
AssertionError: expected [ …(2) ] to deeply equal []
+   "src/components/drag-reorder.css: 2 spacing declarations, budget 1 -- use the layout primitives instead",
+   "src/history/history.css: 2 spacing declarations, budget 0 -- use the layout primitives instead",
 Tests  1 failed | 2 passed (3)
```
The failing run named only the two expected files. No other file was raised.

## After
- `npx vitest run src/layoutPrimitives.test.ts`: 3 passed (3). (Run after the CSS delete and the single budget raise.)
- `npx tsc -b`: exit 0.
- Browser specs (slot run, log node_modules/.cache/personal-word-beta/T486-slot.log):
  tests/drag-reorder.spec.ts, tests/fb-tab-drag.spec.ts (horizontal project-tab drop line, the rule that changed),
  tests/my-history.spec.ts. Specs that mention `drag-edge` but only count it (ob-drag, fb-folder-order,
  my-bottom-rows) are vertical lists and were not affected by the deleted horizontal rule.

## Plan differences
- The task description gave `history.css` budget 0 as the only move; the owner answer 40 sets it to 2. Followed the owner.
- Screenshots: MY_SHOTS set to node_modules/.cache/personal-word-beta/T486-shots (no visible change expected).

## Browser run (slot 1, 01:14 release, log node_modules/.cache/personal-word-beta/T486-slot.log)
Specs: tests/drag-reorder.spec.ts, tests/fb-tab-drag.spec.ts, tests/my-history.spec.ts (18 tests).
Result: 18 of 18 failed, 0 passed. Every failure is the same 90 s timeout at the first click:
`waiting for getByRole('button', { name: 'Start new project' })`. The app never reached its start screen in the preview.
T408's concurrent run (node_modules/.cache/personal-word-beta/T408-out) fails with the same text, so this is a shared
boot problem in the current working-tree build, not something the CSS change causes. The CSS change only deletes one
redundant declaration and raises one budget number; it cannot stop the start screen from rendering unless the stylesheet
broke, and the other failures show it is not this stylesheet alone. NOT VERIFIED: the drop line and History slider
are not yet shown unchanged in a browser. Re-run the three specs once the shared build boots (same command).
Screenshots: none (the run never reached the screens).

## Opus review, 2026-12-03 (agent-1e0a)
Opus review agent-1e0a: REJECT. Visible regression. Checks 1 and 3 pass: SPACING_PROP is anchored, matches block-size and min-block-size, no hit on inline-size, min-inline-size, max-block-size, border-block-size or custom properties; fail-first reasoned and saved (old budget: drag-reorder.css 2 vs 1, history.css 2 vs 0); vitest layoutPrimitives 3/3. history.css 0 to 2 matches owner answer 40.
DEFECT: deleting `block-size: 100%` from src/components/drag-reorder.css (x-axis rule, old line 41) is NOT invisible. The base rule `[data-drag-edge]::after` (line 24) sets `height: 2px`; with top:0 + height:2px + bottom:0 the box is over-constrained and bottom is ignored, so the project-tab drop line is now a 2x2 px dot. Measured on a fresh preview build mid-drag: ::after height 2px now, 31px (full tab height) with the declaration restored. Screenshots: node_modules/.cache/personal-word-beta/T486-review/shots/tab-drag-current-zoom.png (no line) and tab-drag-restored-zoom.png (blue line before Alpha). Owner answer 40's premise ("top:0; bottom:0 already size the drop line") is wrong. The three specs pass 18/18 (log node_modules/.cache/personal-word-beta/T486-review.log) only because fb-tab-drag.spec.ts counts the edge and never measures it.
REQUIRED: (1) Restore `block-size: 100%;` in the `[data-drag-axis="x"] [data-drag-edge]::after` rule of src/components/drag-reorder.css. (2) That makes drag-reorder.css count 2 against budget 1, so layoutPrimitives.test.ts goes red: do NOT raise the number yourself. OWNER QUESTION (coordinator relays): (a) RECOMMENDED: raise drag-reorder.css 1 to 2 once, the same accounting correction as history.css (the declaration has always been there; nothing visible changes); (b) move the tab drop-line size into a primitive in src/components/layout.css (outside this task's paths; an odd home for a drop line); (c) redraw the drop line with borders instead of height (visible-risk, and tests/drag-reorder.spec.ts:65 pins height 2px). (3) Correct notes/MY45c.md: the deletion was not redundant.
FOLLOW-UP (other paths): tests/fb-tab-drag.spec.ts:35 should also assert the drop line's ::after height equals the tab height, so this cannot regress silently.

## Repair (T486 rejection, owner answer 44, agent-3b65)
- Correction: the earlier deletion of `block-size: 100%;` was NOT redundant. Without it the project-tab drop line is 2 px tall, not the tab height (base rule sets height: 2px). Restored; `git diff d73ceb9 -- src/components/drag-reorder.css` is empty.
- src/layoutBudget.json: drag-reorder.css 1 to 2, once (owner answer 44). history.css stays 2.
- tests/fb-tab-drag.spec.ts: now asserts the drop line's ::after height >= tab height - 2 mid-drag.
- Fail-first (block-size line removed, slot 1, log node_modules/.cache/personal-word-beta/T486-fail-first.log): `tests/fb-tab-drag.spec.ts:41` Expected >= 29, Received 2. Other 17 tests in the three specs passed.
- Clean run (slot 2, log node_modules/.cache/personal-word-beta/T486-clean.log): 18 passed (1.6m).
- `npx vitest run src/layoutPrimitives.test.ts`: 3 passed (3). `npx tsc -b`: exit 0.

## Opus review, 2026-12-03 (agent-2b8e, second review)
Opus second review agent-2b8e: APPROVE. (1) git diff d73ceb9 -- src/components/drag-reorder.css is empty: block-size:100% restored. (2) layoutBudget.json diff vs d73ceb9 is exactly two lines: drag-reorder.css 1->2 (owner answer 44) and history.css 0->2 (owner answer 40); no other lines changed. (3) SPACING_PROP adds only block-size and min-block-size, still anchored; npx vitest run src/layoutPrimitives.test.ts 3/3 pass. (4) fb-tab-drag.spec.ts:36-41 reads getComputedStyle(edge,"::after").height mid-drag and requires >= height of tab 0 (the edged tab, Alpha) minus 2; a missing ::after gives NaN and also fails. Fail-first log confirms it catches the regression (Expected >= 29, Received 2). My slot run of tests/fb-tab-drag.spec.ts: 3 passed (log node_modules/.cache/personal-word-beta/T486-review2.log). No required changes.
