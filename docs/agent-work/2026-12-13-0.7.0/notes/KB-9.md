# KB-9 -- Open beside on the only open section is dimmed (worker w1-haiku-a)

## What changed
- `src/components/ProjectSidebar.tsx`: a helper `onlyOpen(id)` (true when `openIds` has exactly one entry and it is `id`). Used for the row's `button.open-beside` (`disabled`) and for the "Open beside" item of `rowItemsFor` (`disabled`). No CSS added; the shared `button:disabled` look applies.
- `tests/w9-open-beside.spec.ts` (new): (1) one open section: its button disabled, another row's enabled, its menu item disabled; (2) two panes: both enabled; (3) pictures.

## Specs found
None.

## Fail-first (untouched ProjectSidebar.tsx)
- First run: the test's own `split-pane` count assertion was wrong (a single pane also renders `.split-pane`); removed, not counted as evidence.
- Second run (log `v7/KB-9-logs/fail-first-2.log`): case (1) FAIL, "Expected: disabled, Received: enabled". Case (2) passed (expected).

## Checks
- Types: `tsc --noEmit ... tests/w9-open-beside.spec.ts` -> exit 0, no output. `npx tsc -b`: no ProjectSidebar error.
- GUARDS: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> Tests 33 passed (33).
- E2E (slot 1, log `v7/KB-9-logs/e2e.log`): `tests/w9-open-beside.spec.ts tests/split-view.spec.ts tests/sidebar-context-menu.spec.ts` -> 48 passed, 4 skipped. The 4 skips are the sidebar-context-menu screenshot cases (baseline skips). New cases: w9 (1), (2), pictures: all pass.
- Pictures: `v7/KB-9/.../kb9-{2560x1415,1240x840,862x682}-{light,dark}-open-row.png` (6 files): the open row hovered, one section open. NOT done: the "Color" palette pictures and keyboard-focus pictures; not taken.

## Mac-only check
- Open a project with two sections, click one: its Open beside button looks dimmed; right-click it: "Open beside" is greyed. Cmd-click the second section: both buttons are live again.

## Progress
- Done: code change, fail-first, types, guards, E2E, pictures (Plain, light/dark, 3 sizes).
- Next: `done` T850 and message reviewer w1-rev-c.
- Files: ProjectSidebar.tsx (edited, final), tests/w9-open-beside.spec.ts (final), this notes file.

## Progress (take-over by w1c-haiku-a, 2026-12-15)
- Found: tests/w9-open-beside.spec.ts already has the repair edits (edited 17:50 local, after the rejection at 17:46 local): pictures case loops Plain and Color, four sizes (2560x1415, 1240x840, 862x682, 850x600), light and dark, hover and keyboard focus. The repair E2E never ran (repair-e2e.log only says "waiting for a slot"); no Repair section existed.
- ProjectSidebar.tsx: no change (code stays as the rejection says).
- Done in this step: spec type check (see Repair section below, once run).
- Next: run E2E through test-slot (tests/w9-open-beside.spec.ts tests/split-view.spec.ts tests/sidebar-context-menu.spec.ts), read the log, look at the pictures, write the Repair section.
- Registered paths: ProjectSidebar.tsx clean (no edit by this take-over); tests/w9-open-beside.spec.ts edited by the earlier pass (repair edits present, to be verified by the run); this notes file edited.
- 23:36 EST: the repair E2E took slot 1 (log node_modules/.cache/personal-word-beta/v7/KB-9-logs/repair-e2e-2.log) and stopped at "transforming" with no test output: the owner stopped the command because the Mac was almost out of memory (about 1.3 GB in use by the run). Not rerun: the run is not retried while the machine is short of memory and the owner's stop stands until the coordinator says go on.
- State: ProjectSidebar.tsx unchanged by this take-over; tests/w9-open-beside.spec.ts holds the repair edits; no picture taken in this take-over; no Repair section written yet.

## Repair (w1c-haiku-a, take-over of T850, rejection by w1-rev-d 2026-12-14 17:46 local)
Rejection items and where each stands:
1. Color palette beside Plain: done in tests/w9-open-beside.spec.ts (loop over "Plain" and "Color", Settings > Appearance > Palette, then Close; the same steps as tests/ws-active-pane.spec.ts case (h)). Pictures: 32 files = 2 palettes x 4 sizes x 2 schemes x 2 states.
2. Keyboard focus: done. Pointer moved to 75%/50% of the window, focus moved to the open row by Tab from "New section" (no click), `:focus-visible` asserted; one focus picture per size, scheme and palette. Hover pictures kept.
3. 850 x 600 added: done (four sizes: 2560x1415, 1240x840, 862x682, 850x600).
4. Pictures listed: 32 files in node_modules/.cache/personal-word-beta/v7/KB-9/w9-open-beside-pictures-th-e23c2-es-hover-and-keyboard-focus/ named kb9-<plain|color>-<W>x<H>-<light|dark>-<hover|focus>.png. Each: window size from the name; starting state = Introduction open (the only open section), Opening and Methods closed; action = pointer hovers the open row (hover files) or Tab moves keyboard focus onto it with the pointer parked away (focus files). Answer to the card question: yes, the open row's Open beside button is drawn dimmed (checked at 2560 light Plain hover, 2560 dark Color focus: the split icon right of the "..." is grey while the row is open). The other rows' button is enabled (asserted in case (1) by toBeEnabled; no picture of a second row's button with the open row, so the picture itself does not show that half).

Specs found: none.

## Repair runs
- Run 3 (log repair-e2e-3.log): tests/w9-open-beside.spec.ts (3 cases incl. pictures) passed; split-view.spec.ts passed; sidebar-context-menu.spec.ts: 47 passed, 1 failed, 4 skipped. The failure: "floating: no separators above the bottom rows; the menu still opens at the pointer" (line 525: menu top 20 px from the pointer, limit 1.5). Not a case this card changes; this file's menu code is shared with other cards in the same tree.
- Rerun of that one case alone (log rerun-menu-float.log): 1 passed. Classed as a flake under concurrent tree edits, not a regression by this card, pending run 4.
- Run 4 (log repair-e2e-4.log): the three files again for a clean count; line pasted below when it finishes.
- Type check: `npx tsc --noEmit ... tests/w9-open-beside.spec.ts` exit 0, no output.

## Run 4 (clean count, log node_modules/.cache/personal-word-beta/v7/KB-9-logs/repair-e2e-4.log)
- Command: the card's E2E line (three files, output v7/KB-9). Result line: `1 failed`, `4 skipped`, `49 passed (4.0m)`.
- w9-open-beside.spec.ts: all 3 cases passed (one open section disabled; two panes enabled; pictures).
- sidebar-context-menu.spec.ts: all passed except the 4 baseline screenshot skips (the floating menu case passed this run).
- The one failure: tests/split-view.spec.ts:55 "split view: Tab reaches both dividers before the left pane" (expected 3 `.split-pane`, got 2, in the three-pane setup). This card does not touch split-view.spec.ts or the split code. Run 1 and run 3 passed split-view.spec.ts. The tree currently holds other cards' edits (tests/split-view.spec.ts modified, src/app/workspaceFit.ts new, src/app/EditorArea.tsx modified; not registered to KB-9). Read as a concurrent-edit failure, not a regression by KB-9. Not fixed by me (not my file).
- Flake record: run 3 failed the floating menu case (line 525, 20 px off); the same case passed alone (rerun-menu-float.log) and passed in run 4.
- Baseline check: BASELINE.md skip count for these files is 4 (the four sidebar-context-menu screenshot cases); this run skipped 4.
- New cases in this card: w9-open-beside.spec.ts (3 cases, new file) -- titles: "one open section: its Open beside button and menu item are disabled; the other row's button is enabled"; "two panes open: every row's Open beside button is enabled again"; "pictures: the open row with its Open beside button dimmed, Plain and Color, light and dark, four sizes, hover and keyboard focus".

## Checks (plancheck, run from the project folder; the last lines)
- `npx tsc -b` -> exit 0, no output (log tsc.log).
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> `Test Files 3 passed (3)`, `Tests 33 passed (33)` (log guards-2.log).
- `scripts/test-slot.sh "KB-9" -- bash -c 'npx vite build ... npm run test:e2e -- tests/w9-open-beside.spec.ts tests/split-view.spec.ts tests/sidebar-context-menu.spec.ts ...'` -> `1 failed`, `4 skipped`, `49 passed (4.0m)` (log repair-e2e-4.log); the failure is explained above.
- `python3 docs/agent-work/2026-12-13-0.7.0/tools/plancheck.py --checks KB-9` -> `problems: 0`.

## Mac-only check
- Open a project with two sections and click one: its Open beside button is dimmed and the right-click item "Open beside" is greyed; Cmd-click the second section and both buttons are live. Not run (no Mac app).
