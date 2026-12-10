# W0-B notes (T572, agent-4ce7, Sonnet)

What changed: created `BASELINE.md` and this file. No code changed (`git status --short src src-tauri tests` empty before and after).

Fail-first: n/a, a measurement.

Check output (all in BASELINE.md; commands there):
- TSC exit 0. UNIT 195 files, 2710 passed, 1 skipped. CARGO 152 passed, 0 failed, 2 ignored. E2E 1309 passed, 1 failed, 200 skipped (24.8 min). LINES 3717 / 1678. BUNDLE js 5,884,444 raw / 2,985,132 gzip; css 113,428 / 20,377; largest js index-C_ibhh-f.js 4,532,972.
- The one E2E failure (my-toolbar-more.spec.ts:49, Reduce Motion on) passed alone, both variants.

Difference between card and code / things that went wrong:
1. The card's E2E command uses `--output .../v6/W0-B` while the card also puts logs under `v6/W0-B/`. Playwright empties its output folder at start, so my first full-run log, and the earlier tsc, unit and cargo logs, were deleted mid-run. I stopped that run (only my own processes), and re-ran the full suite with logs in `node_modules/.cache/personal-word-beta/v6/W0-B-logs/`. Numbers for TSC, UNIT and CARGO in BASELINE.md come from the output I read when those commands ended (not re-run). BASELINE.md warns later cards.
2. The first (lost) E2E run cost about 10 minutes of the slot.
3. Test count was 1510 against 1356 in the last baseline; skipped 200 against 197.

Mac-only check: none of this proves the Mac app; Chromium preview only.
Document lines: none.
Limitations lines: the pre-suite `git status docs/` file was also wiped by Playwright; the before count (389) was read from my terminal output, the after list was saved.
