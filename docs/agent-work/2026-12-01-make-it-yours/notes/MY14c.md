# MY14c (T436): Projects columns, four defects from the Opus audit of T361

Agent: agent-694c (Claude Code, Haiku). Files: src/components/ProjectLibrary.tsx, src/library/Outline.tsx, tests/my-columns.spec.ts.

## 1. Column edits drop hidden saved columns
- Change: toggle uses `toggleColumn(prefs.columns, c)`; reorder moves `from` next to `to` inside `prefs.columns`; Add column appends to `prefs.columns`. Add column, Rename, Edit choices and Remove column are `disabled: !ready`.
- Fail first: spec "ticking a column keeps a saved property column this page cannot show" saved columns became `["edited","words","sections"]` (prop:status dropped). Spec "Add column is unavailable while the library cannot be read": `aria-disabled` was empty.
- Pass after fix.
- Note: Rename, Edit choices and Remove are only listed when properties exist, and properties are empty while the library is unread; the disabled flag is belt and braces.

## 2. Filter match only in a collapsed folder
- Change: `hasColumnFilter && projects.length > 0 ? !outline.pinned.length && !outline.rows.length && <message>`.
- Fail first: "No matching projects." count 1 (expected 0). Pass after fix.

## 3. Start-here block gone with no projects and a saved column filter
- Change: the filter branch is taken only when `projects.length > 0`; otherwise the start block shows.
- Fail first: `.library-empty` / "Start with a blank page" not found. Pass after fix.

## 4. Deep project row columns 2 px right
- Repro (fail first, "two custom columns ... at every depth" extended to three folder levels, project at depth 3): Edited right edges `536,536,536,538,536,536` at 1280.
- Cause: the name track is `minmax(6em, 1fr)`. At 1280 the name track is 142 px; the depth-3 indent (3 x --slot = 72 px) leaves 70 px, below the 72 px floor, so the grid overflows by 2 px.
- First attempt (floor = 6em + deepest indent) made it worse: every row overflowed (right edges stepped by one slot per depth). Rejected.
- Fix (src/library/Outline.tsx `tracks`): the floor drops by the deepest row's indent: `minmax(max(0px, calc(var(--col-name) - deepest * var(--slot))), 1fr)`.
- The audit suggested `min-width: 0` on the name cell (outline.css). By reasoning, not tested, that would not fix this: the 6em track floor is the cause, not the cell. No outline.css edit was made (not a registered path).
- Pass after fix: one Edited right edge at 1280 and 1440.

## Test file changes (tests/my-columns.spec.ts)
- New helper `chooseDropdown` drives the Dropdown (button, then listbox option). Replaces selectOption (Column type, Status values) and `option:checked` / toHaveValue (Status, choice-not-in-list test).
- The choice-not-in-list test now checks the button text after focus and Tab.
- "two custom columns" test now uses three folder levels (Essays > Drafts > Third level, project in Third level).
- New specs: ticking keeps hidden prop; Add column disabled when unreadable; collapsed-folder filter; no projects with a saved filter.

## Results
- Fail-first run (pre-fix build), slot 2: 68 passed, 5 failed (the four new/changed items above plus two-columns). Log: node_modules/.cache/personal-word-beta/T436-fail-first.log.
- Post-fix run (final build), slot 2: 73 passed, 0 failed. Log: node_modules/.cache/personal-word-beta/T436-fixed2.log. Output folder T436-out3. Specs: my-columns, my-columns-fields, projects-screen, my-links.
- `npx tsc -b`: 0 errors (earlier in the session, other agents' files had errors; clean at the final run).
- `npx vitest run src/library src/layoutPrimitives.test.ts`: 12 files, 147 tests passed.
- Screenshots: the two-columns spec writes node_modules/.cache/personal-word-beta/t361-shots/two-columns-{1280,1440}-{light,dark}.png.
- No CSS added. src/layoutBudget.json not touched.

## Opus review, 2026-12-02 (Claude Code, Opus reviewer): REJECT

Ran: `npx tsc -b` (0 errors); `npx vitest run src/library src/layoutPrimitives.test.ts` (12 files, 147 passed); slot 1 preview run of my-columns, my-columns-fields, projects-screen, my-links, my-duplicate (77 passed, log node_modules/.cache/personal-word-beta/T436-review/slot.log); a probe spec (test-results/T436-review-probe/probe/t436-probe.spec.ts; logs T436-review/probe.log and probe2.log).

Required change:
1. `src/components/ProjectLibrary.tsx` reorderColumn (lines 541-551): moving a column to the RIGHT does nothing. After removing `from`, it inserts at `next.indexOf(to)`, which puts `from` back before `to`. Probe: Alt+Right on Edited leaves [edited, words, sections] unchanged but announces "Moved Edited to position 2 of 3"; a mouse drag to the right lands one place short. The T361 version (`splice(end, 0, from)` on the view list) handled both directions. Fix: insert at `next.indexOf(to) + (start < end ? 1 : 0)`. Add a spec: Alt+Right on Edited gives Words, Edited; and with a hidden `prop:` key between them it stays saved.

Checked and fine: toggle and Add column keep hidden keys (probe B: Alt+Left and untick keep `prop:status`; library.json byte-identical with version 99); Add column is aria-disabled while unreadable and the dialog does not open; Remove column of a neighbour and its Undo keep an unknown `prop:other` (probe C). Items 2 and 3: logic right (pinned folders without matches are already dropped in outline.ts:229).
Item 4 ruling: accept. A real improvement, not a test-width trick, but not complete: measured with six columns, aligned to depth 5 at 1000/1280/1440 and depth 4 at 850 (native minimum window); depth 6 sits 2 px right at 1000+, depth 5-6 sit 8-32 px right at 850; the deepest name shrinks to 22 px at depth 5 and 0 px at depth 6 with columns still showing. Worker's rejection of min-width: 0 is correct (the track floor is the cause). Follow-up, not blocking.
Spec: chooseDropdown keeps the same strength (toHaveValue -> button text, option:checked -> button text before and after focus/Tab).

## Repair (review rejection, agent-28bd, 2026-12-02)
- Defect: reorderColumn after removing `from` inserted at `next.indexOf(to)`, so a move to the right put the column back in front of `to`. Alt+Right on Edited did nothing, and a drag to the right landed one place short.
- Fix: pure helper `moveColumn(saved, visible, from, to)` in new src/library/columnOrder.ts (registered). It inserts at `to`'s visible index (the original rule, correct for both directions). Saved columns the page does not show keep their index in `prefs.columns`. src/components/ProjectLibrary.tsx reorderColumn now calls it; the announcement is unchanged.
- Unit test: src/library/columnOrder.test.ts (new, registered). Fail first: "Cannot find module './columnOrder'" (module not yet written). Passes after: 6/6 (right adjacent, right past several, left adjacent, to front, hidden key kept at its index, no-op cases).
- E2E, tests/my-columns.spec.ts:
  - "Alt+Arrow moves a header one place either way, and the announcement matches the order": fail first (buggy build) with the order not changing. Passes after.
  - "a header moved right past a hidden saved column keeps that column's place": fail first, the order not changing. After the fix, the saved order is ["words","prop:gone","edited"] and the spec passes (its first selector was mis-written as the Name label, corrected to skip Name).
  - The existing Alt+Left case in "a column header moves with Alt+Arrow..." still passes.
- Fail-first log: node_modules/.cache/personal-word-beta/T436-repair-fail.log (2 failed, 62 passed).
- Final log: node_modules/.cache/personal-word-beta/T436-repair-fixed2.log (64 passed, 0 failed) for tests/my-columns.spec.ts, my-columns-fields.spec.ts, projects-screen.spec.ts.
- `npx tsc -b`: 0 errors. `npx vitest run src/library`: 13 files, 156 passed.
- Follow-up 2 in the review (depth 5-6 offsets) is not in this task and was not touched.

## Opus re-review, 2026-12-02: APPROVE
moveColumn (src/library/columnOrder.ts) inserts at `to`'s visible index and keeps hidden saved keys at their index; checked by hand for left/right, adjacent/non-adjacent, far end, and one or two hidden keys between. Unit tests 6/6; `npx tsc -b` clean; vitest src/library src/organization 208 passed; slot 2 run of my-columns, my-columns-fields, projects-screen, my-duplicate, my-links, housekeeping: 84 passed (my-columns.spec.ts:304 included). Log node_modules/.cache/personal-word-beta/T436-review/rereview.log. Follow-up stands: names at depth 5+ shrink to 0 px and depth 6 sits 2 px right (Outline.tsx tracks).
