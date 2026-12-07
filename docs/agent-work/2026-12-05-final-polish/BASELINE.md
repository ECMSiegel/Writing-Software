# Baseline (FP02, T513)

Commit: 149b2884b20d8734d400d154b0ffc7bd54caeee3 (HEAD is 149b288, with no later commits); the tree includes FP01's approved uncommitted edits (19 spec edits and src/testEvidence.test.ts) and FP02's own new files. Run 2026-12-06/07 on one Mac, preview build.

| Check | Result |
|---|---|
| TSC (`npx tsc -b`, outside a slot) | exit 0, no output |
| UNIT (`npm test`) | 184 files passed, 2631 tests passed, 0 failed |
| CARGO (`--slot1`, `--locked --offline --jobs 1 --test-threads=1`) | 152 passed, 0 failed, 2 ignored |
| E2E full browser suite (3 workers, slot, preview build) | 1356 tests: 1157 passed, 2 failed first time, 197 skipped (28.5 min) |

Failures of the full run, each re-run alone through the slot (workers=1): both PASSED alone.
- tests/performance.spec.ts:175 "page view on a 90-page section meets the synthetic input budget": median 25.9 ms against a 25 ms limit under three-worker load; passed alone (28.5 s). A timing test; it flakes under load.
- tests/sidebar-context-menu.spec.ts:275 "research rows: source, PDF, note and Bibliography items; moves are announced": seedResearch saw 5 research rows, expected 6 (line 65); passed alone (4.5 s). Flaky under load.

PARITY (tests/fp-parity.spec.ts): recorded 50 files (25 gallery states x light and dark) in node_modules/.cache/personal-word-beta/fp/parity/; two `check` runs in a row on the untouched tree each passed 50/50. No property was unstable, so none was dropped. Fail-first shown (see notes/FP02.md), then re-recorded. Repair 2 (2026-12-07): `settle()` in tests/helpers/galleryStates.ts now first waits up to 5 s until no `.save-status.pending` or `.save-status.saving` exists, because the 250 ms save debounce made the save button flicker between "pending" and "saved" in popover-table-controls. After it, record plus two `check` runs passed 50/50 each, and no record contains `save-status.pending` or `save-status.saving` (46 of 50 hold `save-status.saved`, the rest have no save button).

Gallery move: tests/layout-gallery.spec.ts before and after moving the state list: 51 passed both times, same 50 screenshot names, same test names in the same order.

docs/ check (Decision 8): `git status --short docs/` before and after the full suite is identical (392 lines both). No file under docs/ was changed by a test. (Two plan files, PLAN.md and OWNER-DECISIONS.md, changed in the same window; those are coordinator edits, not test output.)

Notes on PARITY coverage: stylesheets are listed per state with whether their rules sit in a layer; today the app sheet is "no layer" in every state. The hover and focus records cover the first visible button, sidebar row (.sidebar .entry-main), tab and menu row that each state has.
