# GATE-2a (T776) -- keyboard-return motion spec race

## What changed
tests/sb-motion-projects.spec.ts only: in "returning with the keyboard runs no animation", added
`await page.waitForFunction(() => document.getAnimations().length === 0);` before `toProjects(page).focus()` / `watch()` (same wait the pointer-return test uses). No sleep, no product file.

## Cause (shown, not inferred): test race
Reproduction (slot 2, `--workers 1 --repeat-each 10`, spec file + a scratch copy of the keyboard test): the original test failed 7 of 10; the scratch copy 5 of 10 (log: node_modules/.cache/personal-word-beta/v6/GATE-2a-logs/orig.log).
Controlled experiment (scratch tests/w2g-fix-scratch.spec.ts, since deleted; logs running script animations just before watch()): in all 10 runs an `editor-paper` animation was still running (currentTime about 16-33 ms of 180) before Enter was pressed. So the recorded sheet animation is the open-time entrance of "Beta notes", already running before the keyboard return; the product does not animate on Enter.

## Checks
- TSC: `npx tsc -b` exit 0.
- E2E tests/sb-motion-projects.spec.ts --workers 1 --repeat-each 10: 60 passed, 0 failed (fix.log).
- GUARDS: nativeControls, testEvidence, productName: 33 passed.
- PINNED not touched (no src change).
Mac-only check: none (Chromium preview only). Status CLAIMED.
