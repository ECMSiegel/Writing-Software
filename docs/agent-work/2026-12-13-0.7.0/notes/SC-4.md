# SC-4 (T1008) -- The setting and its one reader
Agent `w2-opus-b` (Opus 5.5). State: sent to review. CLAIMED, not VERIFIED: Chromium preview only; nothing a writer can see changed.

## Progress
- 2026-12-16 04:45 claimed and started. Read WORKER-BRIEF, PLAN-SC (Scope, Context, Interfaces, Defaults, SC-4/5/6), CHECKS SC-4, notes SC-21 and the T1007 review.
- Step 1: SC-21's verdict is PROPOSED with the retained Editor as the route that works; not "hold". The four open owner questions (parked-memory allowance, open time, place after a jump, sections repaired at load) touch nothing in this card: a stored value and its reader.
- Step 2: `src/app/sectionScroll.test.ts` written first; fails at import (below).
- Steps 3-4: def and reader written; unit tests pass.
- Step 5: `tests/sc-setting.spec.ts` written; passes; a doctored def (control `toggle`) makes it fail, put back by hand.
- All CHECKS run (below).

## What changed
- `src/settings/defs/scrollThroughSections.ts` (new): `scrollThroughSections`, id `writing.scrollThroughSections`, reach `project`, default `false`, `parse` true/false only, label "Scroll through sections", tab `writing`, group "Page", `order: 1` (page.layout has no order, i.e. 0; it is the only other def in "Page"), keywords as the card, `control: { kind: "custom", render: () => null }`, `project.get` = stored value `=== true`, `project.set` spreads `p.settings`.
- `src/app/sectionScroll.ts` (new): `SCROLL_SETTING_ID`, `scrollWanted(project, defs = allSettings())`. Imports `allSettings` from `../settings/registry` (not `store`) so the default list always holds every def file even if the caller never loaded the registry. No def or no project -> false; else `readSetting(def, project) === true`.
- `src/app/sectionScroll.test.ts` (new), `tests/sc-setting.spec.ts` (new).
- Nothing imports `sectionScroll.ts` yet (SC-7 does). Nothing a writer can see: no row, no search hit, no reader in the app.

## Fail-first
Unit, before the def and reader existed (`npm test -- src/app/sectionScroll.test.ts`):
```
      5| import { scrollThroughSections } from "../settings/defs/scrollThroughS…
       | ^
 Test Files  1 failed (1)
      Tests  no tests
```
Browser, doctored def (`control: { kind: "toggle" }`, put back by hand at once), log `node_modules/.cache/personal-word-beta/v7/SC-4-logs/e2e-doctored.log`:
```
  ✘  1 tests/sc-setting.spec.ts:17:1 › Settings > Writing shows no Scroll through sections row, and search does not find it (6.6s)
    Error: expect(locator).toHaveCount(expected) failed
    Expected: 0
    Received: 1
  1 failed
  1 passed (13.0s)
```
(The survival case passes on a tree without the def too: `project.settings` is additive and kept by every save today; it guards against a future change.)

## New cases
- Unit `src/app/sectionScroll.test.ts` (6): "is true only for a stored true"; "is false for absent, false, \"true\", 1 and null"; "is false for a project with no settings, and for no project"; "is false when the definition is withdrawn (no def given), even with a stored true"; "writing it keeps every other key of project.settings"; "draws no row until SC-18".
- E2E `tests/sc-setting.spec.ts` (2): "Settings > Writing shows no Scroll through sections row, and search does not find it"; "a stored true survives a reload and an edit elsewhere in the project; a second project is unaffected".

## Check output (Decision 18; `plancheck.py --checks SC-4`; logs under `node_modules/.cache/personal-word-beta/v7/SC-4-logs/`)
1. TSC `npx tsc -b`: `tsc=0`, no output (04:56, after one earlier red run, below).
2. GUARDS: `Test Files  3 passed (3)` / `Tests  33 passed (33)`.
3. RATCHET: `Test Files  1 passed (1)` / `Tests  2 passed (2)` (no number raised).
4. UNIT `src/app/sectionScroll.test.ts src/settings/store.test.ts src/settings/tabs.test.ts`: `Test Files  3 passed (3)` / `Tests  30 passed (30)`, 0 skipped (sectionScroll 6 new, store 20, tabs 4).
5. E2E (`e2e-r2.log`, after the spec repair below): `Running 47 tests using 2 workers` / `4 skipped` / `43 passed (1.2m)` / `slot 1 released (SC-4) status=0`. First run `e2e-r1.log` the same counts. sc-setting 2/2 passed (new spec); my-settings-tabs 41 passed, 4 skipped (BASELINE 36/0/4; the 4 skipped are the "MY09b shots" titles, as BASELINE lists; the Writing tab's rows unchanged).
- `rg --no-ignore --hidden -l -F writing.scrollThroughSections src -g '*.ts' -g '*.tsx' -g '!*.test.*'`: `src/settings/defs/scrollThroughSections.ts`, `src/app/sectionScroll.ts` only.
- Spec tsc (brief's command) on `tests/sc-setting.spec.ts`: exit 0, no output.

### TSC
First runs (04:50, 04:53): one error, not mine: `src/library/Outline.tsx(153,9): error TS6133: 'roving' is declared but its value is never read.` (owner: w2-sonnet-b, T1003 KB-19, in progress). Rerun at 04:56: `tsc=0`.

### Spec repair before submitting
The survival case first waited on `.save-status.saved` (could still show from before the edit) and pressed End (scrolls on a Mac). Now: `editorCaughtUp` after the click, type, poll storage until the saved project holds the typed text, then assert the key is still `true`. Added: no "Page" group heading on the Writing tab. Spec tsc rerun: exit 0.

## Mac-only check
None needed: nothing is drawn and no native code changed. (Native save keeps `project.settings`: `src-tauri/src/store.rs` test, per PLAN-SC Context.)

## Document lines
- New per-project setting "Scroll through sections" (`writing.scrollThroughSections`, kept in `project.settings`). Only the stored value `true` turns it on; anything else (absent, `false`, `"true"`, `1`, `null`) reads as off.
- It has no Settings row and is not found by "Search settings" until SC-18 adds the row and the View item together (SD15).
- Withdrawal (SC-18): guard both registrations (this def and the View action) at build time with `VITE_SC_DISABLED=1`; `scrollWanted` then finds no def and reads false, so a project storing `true` opens in the ordinary editor; the stored value stays in the project.
