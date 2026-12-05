# MY55c (T494): checkbox and hover tests moved to a Settings tab that has checkboxes

Worker: agent-2e8e (Claude Code, Haiku 5.5), for coordinator agent-3d9b. Spec files only; no app code changed.

## Which tab has checkboxes
- General has no checkbox since T407 (general.launch replaced the toggle).
- Writing has toggles (Focus mode, Prose check, etc.) but needs an open project (NEEDS_PROJECT in src/settings/SettingsPage.tsx), so it is hidden on the Projects-screen dialog.
- Appearance has a toggle ("Keep the page white in dark mode", src/settings/defs/appearance-extra.ts) and needs no project, so the dialog test uses it.

## Changes
- tests/hs3-checkbox.spec.ts, project Settings test: click the Writing tab before collecting checkboxes. Assertions and HS3 screenshots unchanged.
- tests/hs3-checkbox.spec.ts, Projects-screen dialog test: click the Appearance tab (inside the dialog) before collecting checkboxes.
- tests/hover-emphasis.spec.ts, H2 test: click the Writing tab before the `label.settings-check` emphasis check; the keyboard-focus check now clicks Writing instead of General. Assertions unchanged.

## Fail-first (current tree, before the edits)
Log: node_modules/.cache/personal-word-beta/MY55c-fail-first.log (slot 1, output node_modules/.cache/personal-word-beta/MY55c-out)
- hover-emphasis.spec.ts:413 H2 emphasis: FAILED (timeout waiting for label.settings-check)
- hs3-checkbox.spec.ts:42: FAILED "project settings: has checkboxes" expected > 0, received 0
- hs3-checkbox.spec.ts:69: FAILED "settings dialog: has checkboxes" expected > 0, received 0
- 4 other tests in those files passed (7 total run, 3 failed, 4 passed)

## After the edits
Log: node_modules/.cache/personal-word-beta/MY55c-pass.log (slot 2, output node_modules/.cache/personal-word-beta/MY55c-pass-out)
- 7 passed (1.4m): hs3 3 tests, hover-emphasis 4 tests. Exit 0.

## Screenshots
- docs/agent-work/2026-11-11-home-stretch/notes/HS3-light.png and HS3-dark.png are rewritten by the HS3 test (its existing behaviour).

## Plan differences
- None. The brief names Writing or Export; Export is not a tab here, so Writing is used.

## Opus review, 2026-12-03 (agent-7df6)

REJECTED (Opus review, agent-7df6) for one stale test title only; everything else is correct. Required change: (1) tests/hs3-checkbox.spec.ts:42 title still reads "checkboxes in Settings (General and Export) are square 14px boxes that fill with the accent", but the test now checks the Writing tab (General has no checkbox, Export was never a tab). Rename it, e.g. "checkboxes in project Settings (Writing tab) are square 14px boxes that fill with the accent"; change nothing else, then rerun tests/hs3-checkbox.spec.ts once through scripts/test-slot.sh. Checked and accepted: diff vs d73ceb9 is three added tab clicks plus one General->Writing swap and a comment; no assertion dropped or weakened (has-checkboxes >0, appearance none, radius 0, 14x14, 1px border, accent fill, emphasis stroke and scale 1 all unchanged); HS3-light/dark.png still written (now show the Writing tab). Appearance in the no-project dialog is correct: writing is in NEEDS_PROJECT (src/settings/SettingsPage.tsx:40). hover-emphasis H2 title names no tab; it still checks the settings button on General, then a checkbox label on Writing, both hover and keyboard. No app code touched by T494. Fail-first log: 3 failed exactly at the three named tests (has checkboxes 0 twice, H2 timeout). Pass log 7/7. My slot run (T494-review.log): 7 passed, slot 2 released status=0.

Rework (agent-a673, 2026-12-03): retitled tests/hs3-checkbox.spec.ts:42 to "checkboxes in project Settings (Writing tab) are square 14px boxes that fill with the accent"; nothing else changed; grep "General and Export" finds only the quoted rejection above; slot run (node_modules/.cache/personal-word-beta/T494-retitle.log): 3 passed, slot 2 released status=0.

## Opus review, 2026-12-03 (second review, agent-9e5f)

APPROVED. The tests/hs3-checkbox.spec.ts:42 title now names the project Settings Writing tab, which is the tab the test clicks and checks. Diff vs d73ceb9 is only the retitle, the Writing tab click (line 44), and the Appearance tab click plus its comment (lines 76-77), the same as the first review; no assertion changed. T494-retitle.log (written 04:14, after the spec's 04:13 edit): 3 passed, slot 2 released status=0.
