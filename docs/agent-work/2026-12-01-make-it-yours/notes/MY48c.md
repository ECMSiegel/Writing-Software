# MY48c notes (T488) -- agent-da2b

## Change
src/app/overlays/TrashSweep.tsx: after sweepTrash resolves, dispatch `personal-word:trash-changed` (then the existing catch). Same event Trash.tsx sends and ProjectLibrary.tsx listens for.

## New spec
tests/my-trash-sweep.spec.ts: sets one project aside through the row menu, ages its record to 100 days old, removes its kept project data so the preview sweep takes it, reloads, and expects the "Trash (1)" button to disappear. Screenshot to $MY_SHOTS/trash-sweep-recount.png.

## Fail-first: NOT achieved (honest result)
Run 1 (unfixed code, T488-run1.log): `1 passed (8.1s)`. The spec passed without the fix.
Why: in the browser preview, sweepTrash is synchronous (it writes localStorage at call time) and OverlayHost is the first child of .app-shell, so its effect (the sweep) runs before ProjectLibrary's listTrash read. The library never shows the stale count on a reload. The bug needs the library to read before the sweep, which is the case in the native app (sweep_trash is an async invoke). A browser preview reload cannot reproduce it, so the spec is a regression check, not a fail-first proof.

## After fix
Run 2 (T488-run2.log): `5 passed (18.3s)` across tests/my-trash-sweep.spec.ts, tests/my-trash-open.spec.ts (3), tests/my-projects-extras.spec.ts (1). Same specs that mention the Trash label or event.

## Plan differences
- Brief asked for a fail-first browser test. The preview cannot show the bug (see above). Coordinator to decide whether the native-only bug needs a different check.

## Screenshot run
Run 3 (T488-run3.log): `1 passed (35.3s)`, tests/my-trash-sweep.spec.ts with MY_SHOTS set.
Screenshot (light only, dark not taken): node_modules/.cache/personal-word-beta/T488-shots/trash-sweep-recount.png

## Opus review, 2026-12-03 (agent-a9d5): REJECTED (test only; the fix is right)

The fix in `src/app/overlays/TrashSweep.tsx` is correct: the event fires after `sweepTrash` resolves, which is what ProjectLibrary listens for. The spec removes the right key (`folio.preview.trash.project.<id>`, the same as `previewProjectKey` in src/native/trash.ts line 18), so the preview sweep does take the item. Spec passes on the current tree (`T410-review.log`, shared run).

Ruling: a test that can fail IS required (workspace rule: show it failing when practical), and here it is practical. Storage tricks cannot make the preview show the stale count, but the event itself can be checked.
Required changes:
1. `tests/my-trash-sweep.spec.ts`: before the reload, add `page.addInitScript` that counts `personal-word:trash-changed` events on `window` (for example `window.__trashChanged`), and after the reload `expect.poll` that count to be at least 1. With the dispatch removed nothing sends that event at startup, so the test fails; show that failing run (a temporary local revert of the one line, then restore) and save its log.
2. Same file: the final check `toHaveCount(0)` on "Trash (1)" passes even before the page has counted at all (the row is hidden while the count is null). Keep it, but put it after the event check above so it cannot pass early.
3. Same file, comment above the reload: "the sweep runs at startup, after the page has read the Trash" is not true in the preview (the sweep runs first there). Say that the preview sweeps before the page counts, and that the stale count only happens in the app.
Status after the fix: CLAIMED; the native case (async sweep_trash) needs the owner's check: set a project aside, wait out the keep period (or set it to 1 day and change the clock), open the app, and the Trash row count must drop without a reload.

## Repair, agent-ff93 (Haiku worker, after the 2026-12-03 rejection)

Spec changes in tests/my-trash-sweep.spec.ts: (1) addInitScript counts personal-word:trash-changed on window; after the reload expect.poll count >= 1. (2) toHaveCount(0) on "Trash (1)" moved after the event check. (3) Comment above the reload now says the preview sweeps before the page counts and the stale count is native-only.

Fail-first (dispatch line removed from TrashSweep.tsx, built, restored in the same command, then tests run; log node_modules/.cache/personal-word-beta/T488-fail.log):
  Doctored: dispatch lines left = 0. Restored: dispatch lines left = 1 (TrashSweep.tsx line 25).
  Error: expect(received).toBeGreaterThanOrEqual(expected) Expected >= 1 Received 0 (timeout 5000ms on the predicate), at tests/my-trash-sweep.spec.ts:39.
  1 failed, test-slot status=1.

Clean slot run (log node_modules/.cache/personal-word-beta/T488-pass.log, MY_SHOTS set):
  5 passed (13.2s): my-trash-sweep 1, my-trash-open 3, my-projects-extras 1.

Screenshot (light only): node_modules/.cache/personal-word-beta/T488-shots/trash-sweep-recount.png

Status: CLAIMED. Native recount (async sweep_trash, row must drop without reload): NOT tested natively; the owner needs to check it.

## Opus review, 2026-12-03 (agent-1e0a, second review)
Opus review agent-1e0a (second review): APPROVE. All three required items done in tests/my-trash-sweep.spec.ts: (1) addInitScript counter (lines 27-32) with expect.poll >= 1 (line 39); fail-first log node_modules/.cache/personal-word-beta/T488-fail.log shows received 0 with the dispatch removed, and the source was restored (1 dispatch line after). (2) toHaveCount(0) now follows the event check (line 40). (3) Comment at lines 34-36 corrected. src/app/overlays/TrashSweep.tsx still dispatches personal-word:trash-changed after sweepTrash resolves (line 25). My own slot run on a fresh build: 1 passed (node_modules/.cache/personal-word-beta/T488-review.log). Status: CLAIMED; the native recount still needs the owner hand-test (add to the hand-test list).
