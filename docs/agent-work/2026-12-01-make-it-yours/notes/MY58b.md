# MY58b (T489): Move n to Trash on the Projects page

## What changed
- `src/App.tsx`: the single-project Trash body moved into `setAsideOne(id)` (returns whether the deletion date was saved). `trashProject` is unchanged in behaviour and calls it. New `trashProjects(ids)` sets each project aside in turn, then refreshes the library and shows ONE notice with ONE Undo that restores every project set aside. Stops at the first failure and still offers Undo for those already set aside. The selection's `onTrashMany` is wired beside `onDelete` on `ProjectLibrary`. One import line added.
- `src/actions/defs/projectSelection.ts`: labels only: `trashed(count)` ("Moved n projects to Trash") and `trashedUndated(count)`.
- `tests/my-multiselect-projects.spec.ts`: the `test.fixme` is now a real test. It checks one notice, then one Undo brings all projects back (rows, names, placement), and the Trash row count goes away. The T410 assertion "the row menu on a selection has no single-row items" now expects "Move 2 to Trash" in the menu (the new item).

## Fail-first
- Before the wiring (spec only): `T489-failfirst.log`. The test timed out waiting for the menuitem "Move 2 to Trash" (the item is missing). 1 failed.

## Checks
- Slot run, the four named specs (`T489-final.log` first run, before the T410 assertion change): 14 passed, 1 failed (T410 menu test, which expected two items; the failure is the new item, fixed in the spec). Rerun after the fix, `T489-final2.log`: 15 passed, 0 failed, 1 skipped (MY_SHOTS screenshot test, not run).
- `npx tsc -b`: exit 0 (`T489-final.log`; run after the App.tsx wiring, before the one-line spec assertion change).
- Screenshots: none (no visible change beyond the existing menu item).

## Plan differences
- The T410 spec assertion (menu lists exactly "Move to folder…" and "Deselect") now also lists "Move 2 to Trash". Intended: that item is the one this task wires.

## For the reviewer
- The multi-project notice does not give the single path's "could not be saved" text per project; it uses `trashedUndated` if any date failed.
- Not run in WebKit (Chromium preview only).

## Opus review, 2026-12-03 (agent-aeef): REJECTED

Checked: `git diff d73ceb9 -- src/App.tsx` (T489 regions: one import, `setAsideOne`, `trashProject`, `trashProjects`, `onTrashMany`); `src/actions/defs/projectSelection.ts`; the spec. `npx tsc -b` exit 0. Slot run `tests/my-multiselect-projects.spec.ts tests/my-trash-open.spec.ts`: 15 passed, 1 skipped (MY_SHOTS guard), 0 failed (`node_modules/.cache/personal-word-beta/T489-review.log`). Fail-first `T489-failfirst.log` is genuine (menuitem "Move 2 to Trash" missing, 1 failed).
1. Single Trash unchanged: `setAsideOne`'s steps are exactly T407's approved `afterSetAside` (journal, last project, `forgetResume`, pending place, tabs, current project), the notice text and Undo are as before; my-trash-open 3/3 pass. App never dispatched `personal-word:trash-changed` (not at d73ceb9 either); the Trash count refreshes because `projects` changes. Unchanged.
2. Set aside, never erased: each id goes through `trashInOrder` (flush, snapshot, set aside). On a failure the loop stops: projects already set aside get the notice and Undo, the failing one and the rest are untouched, the error shows. Probe (scratch spec, `node_modules/.cache/personal-word-beta/T489-review-probe.log`): (a) Alpha in Essays + Bravo with a custom root order: Undo gives back identical rows and an identical library.json; (b) one project failing after two were set aside: notice "Moved 2 projects to Trash", error shown, Undo restores both.
3. Saved first: per id, `saveAll()` for the open project, `queue.flush()` (flushes every pending project) otherwise, then a "Before moving to Trash" snapshot: same as the single path.

REQUIRED:
1. `src/App.tsx` `trashProjects` Undo (`for (const id of done) await restoreProject(id)`): one failed restore stops the loop, so the projects after it stay in Trash, `refreshLibrary` never runs and no error shows (Notice calls `run` without a catch). Restore each id in its own try, always `refreshLibrary()`, then `setError` naming how many could not be brought back (they stay in Trash, nothing lost). Unit or spec proof is optional; reason it in the notes.
2. `tests/my-multiselect-projects.spec.ts:209`: the folder check cannot fail (seed has `placement: {}` and sort by name). Seed one trashed project inside Essays and a custom order (for example `placement: {[A]: "f-essays"}`, sort custom, `order: {"items:root": [...]}`) and assert after Undo that `stored(page)` equals the library before and the rows sit in the same containers.

NOTES (not blocking): `trash(1)` / `trashed(1)` read "Move 1 to Trash" / "Moved 1 projects to Trash" (a folder plus one project selected, or a failure after one); use the singular for 1. `trashedUndated` says "dates" even when one date failed; acceptable, as is "could not be saved" appearing once for the whole selection. An exception from `refreshLibrary` inside `trashProjects` is unhandled (the single path catches it); harmless (projects are in Trash) but worth one try. The probe also showed the error replaces the Projects list until Retry (existing error view, not T489).
Rulings: plan difference (T410 menu assertion now lists "Move 2 to Trash"): accepted. Editing `src/actions/defs/projectSelection.ts` (T410's path, T410 done): accepted, labels belong there. No owner questions.

## Repair after the Opus rejection (agent-c2bb, 2026-12-03)

### What changed
- `src/App.tsx` `trashProjects`: the Undo now restores each project in its own try and counts the ones that fail, always runs `refreshLibrary()` (its own try; an error there goes to `setError`), then, if any failed, `setError(projectSelectionLabels.notRestored(n))`. A project that cannot come back stays in the Trash (nothing is erased). The `refreshLibrary()` after setting aside is now in a try too (reviewer note): its error is shown like a set-aside failure.
- `src/actions/defs/projectSelection.ts`: singular for one: `trashed(1)` "Moved 1 project to Trash", `trashedUndated(1)` "... the deletion date could not be saved." New `notRestored(n)`: "Could not restore 1 project; it is still in the Trash." / "Could not restore n projects; they are still in the Trash." `trash(1)` already reads "Move 1 to Trash" (no noun), unchanged.
- `tests/my-multiselect-projects.spec.ts`: `seed()` takes an optional sort (default "name", other tests unchanged). The Trash test now seeds Alpha and Bravo inside Essays with a hand-made order (`items:root` Essays, Delta, Charlie; `items:f-essays` Bravo, Alpha: both differ from name order), checks the seed took (literal rows and stored library), and after Undo checks the stored library equals the one before (folders, placement, order keys) and the rows sit in the same containers in the same order. New test: Undo of a selection Trash when one project cannot be restored (a live copy with Alpha's id makes the preview refuse it; Alpha is first because the list is newest edit first): the error with the count shows, Bravo is back, Alpha is still in the Trash.

### Fail-first
- Failed-restore test against the old App.tsx (`node_modules/.cache/personal-word-beta/T489-c2bb-failfirst.log`): 1 failed (error text "Could not restore 1 project" not found: the old Undo stopped silently), 10 passed, 1 skipped.
- Folder/order test on a doctored copy (same slot command: `T489-doctor.sh` adds to the Undo, after each restore, a write that files the project at top level and drops it from the order; build; `T489-undoctor.sh` puts it back; then the spec ran on the doctored build). Log `node_modules/.cache/personal-word-beta/T489-c2bb-doctor-final.log`: marker count 1 before the build, 0 after the restore; test 7 failed on the stored-library assertion (`items:f-essays` emptied, `placement` `{}`), not on the row count. After the run `grep -c T489-DOCTOR src/App.tsx` = 0 and the original line `await restoreProject(id);` is at line 1433.

### Checks
- `npx tsc -b`: exit 0 (`T489-c2bb-tsc.log`).
- Slot run, the four specs (my-multiselect-projects, my-trash-open, my-trash-sweep, my-projects-extras), same log, "FINAL RUN": 16 passed, 0 failed, 1 skipped (MY_SHOTS screenshot test).
- No unit test or other spec names the changed labels (grep).

### Plan differences
- The coordinator's example doctor ("Undo skipping the placement restore") has no counterpart: trashing never touches library.json, so Undo has no placement step to skip (nothing in useLibrary/ProjectLibrary rewrites the library when the project list changes). The doctor instead makes Undo lose each restored project's folder and order, which is the regression the check exists to catch.

## Opus review (second), 2026-12-03: APPROVED

Checked: `src/App.tsx` `trashProjects` (lines ~1406-1445), `src/actions/defs/projectSelection.ts`, the spec's Trash tests (lines 208-261), `T489-c2bb-failfirst.log`, `T489-c2bb-doctor-final.log`, `T489-doctor.sh`/`T489-undoctor.sh` (`grep -c T489-DOCTOR src/App.tsx` = 0). `npx tsc -b` exit 0 (`T489-review2-tsc.log`). Slot run my-multiselect-projects + my-trash-open: 14 passed, 1 skipped (MY_SHOTS), 0 failed (`node_modules/.cache/personal-word-beta/T489-review2.log`).
1. Fix 1 accepted. Partial failure: each `restoreProject` has its own try; a refused one stays in Trash (preview and Rust `restore_at` both refuse without moving anything), the rest come back, the count shows. Nothing hidden or lost. The Undo's refresh try sends its error to `setError`, so it is not silent (when a restore also fails, the count message replaces it; the error view still shows). The refresh try after setting aside uses `failure ||=`, so a failed move keeps its own message, the notice and Undo still cover what was set aside, and `setError(failure)` still runs.
2. Fix 2 accepted. The folder test seeds Essays with Alpha and Bravo and a hand-made root and folder order (differs from name order), asserts the seed, and compares the stored library and rows per container after Undo. Doctor log shows it failing on the stored library (`items:f-essays` emptied, `placement` `{}`). The refused-restore test can catch a stop-at-first-failure Undo: `chosen` follows `projects` (newest edit first: Alpha 03-01 before Bravo 01-01), so Alpha fails first and the Bravo assertions bite; fail-first log shows the old Undo failing.
3. Labels: singular for one (`trashed`, `trashedUndated`, `notRestored`); `trash(1)` "Move 1 to Trash" has no noun. Accepted.
Ruling (plan difference): accepted. Trash never writes library.json (only `LibraryStore.update`, Duplicate placing and App line ~1810 filing write it), so there is no placement-restore step to skip; the placement-dropping doctor is the right regression to prove against.
NOTES (not blocking, follow-up for whoever owns Notice/App): `Notice` runs the action without dismissing, so a second Undo click within 10 s calls `restoreProject` again; natively `restore_at` errors on a missing `.deleted` folder, so the selection Undo would then say "Could not restore n projects; they are still in the Trash" though they are back (nothing lost). One-line fix: `setNotice("")` at the start of `run` (as App.tsx line 625 does). The single-project Undo has the same double-click path (pre-existing, unhandled rejection).
