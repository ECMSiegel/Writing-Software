# Baseline -- untouched source at 90a0955 (recorded by MY01 / T347, 2026-12-01)

Node: v25.5.0 (system, `/usr/local/bin`). The pinned Node 22.23.3 no longer exists on this Mac. Nothing below looks caused by Node 25 itself: the one failure passed when re-run alone, and every other run is clean.
Status: CLAIMED (Chromium and Rust results only; nothing was run in the Mac app).
Logs: `node_modules/.cache/personal-word-beta/t347-*.log` (may be cleaned later; the totals are the record).

| Run | Command | Result |
| --- | --- | --- |
| 1 TSC | `npx tsc -b` | clean, exit 0 (also clean after MY01's new files) |
| 2 Unit | `npm test` | 100 files, 1446 tests passed. After MY01's `src/export/defaults.test.ts`: 101 files, 1448 passed |
| 3 Cargo | `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1` | 75 passed, 0 failed, 1 ignored, exit 0 |
| 4 Build | `npm run build` | built in 8.5 s, exit 0 (only the usual "chunks larger than 500 kB" notice) |
| 5 Browser suite | `PLAYWRIGHT_PREVIEW=1 PLAYWRIGHT_PORT=1420 npm run test:e2e -- --trace off --output ...` at three workers, 11.8 min | 877 tests: 792 passed, 84 skipped, 1 failed |

## Failing tests (browser suite)
1. `tests/sb-motion-projects.spec.ts:125` "returning with the keyboard runs no animation": one animation (180 ms fade and 4 px rise) was seen where none was expected. **Passes when re-run alone** (1 passed, 5.4 s). It is NOT on the known-intermittent list in the plan (`drop-target.spec.ts:123`, `comments.spec.ts:36`, `research.spec.ts:176`, `split-view.spec.ts:155`, `writing-aids.spec.ts:21`, `hover-emphasis.spec.ts:99,430`, `footnotes.spec.ts:48,134`), so add it. A cold Rust compile was running in the background during the second half of that suite run.

None of the nine listed intermittents failed this time. The 84 skipped tests are the suite's own skips (screenshot-only and native-only cases), unchanged by MY01.

## What MY01 added after the baseline
- `tests/my-defaults.spec.ts` (5 tests) passes against the untouched built app; the browser total with it would be 882 tests.
- `src/export/defaults.test.ts` (2 tests, snapshots in `src/export/__snapshots__/defaults.test.ts.snap`) passes.
- Fail-first evidence is in `notes/MY01.md`.
