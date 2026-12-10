# CB-8 -- Shortcuts status line always in the page (T600)

Worker: wk-CB-5 (haiku, low). Status: CLAIMED (in review).

## What changed
- `src/settings/ShortcutsSettings.tsx`: the `<p role="status">` is always rendered. With no message it has the existing class `visually-hidden` (empty text); with a message it keeps today's class (`shortcut-error` for an error, none otherwise). No new CSS.
- New test `tests/cb-shortcuts-status.spec.ts`: one `p[role="status"]` in the Shortcuts tab with empty text; after a refused chord (Meta+c on Focus mode) the same element holds "Focus mode: That shortcut is reserved by macOS.". Screenshots of both states at 900 and 1280, light and dark, through `testInfo.outputPath`.
- Card deviation: the card says "reset one shortcut"; I used the refused chord instead, because it is the existing message path in `tests/shortcuts.spec.ts`. Reset did not produce a message in the code I read.

## Fail-first (untouched tree)
Log: `node_modules/.cache/personal-word-beta/v6/CB-8-logs/fail-first.log`
`Error: expect(locator).toHaveCount(expected) failed`, `Expected: 1`, `Received: 0`.

## Checks
- E2E `tests/cb-shortcuts-status.spec.ts tests/shortcuts.spec.ts tests/my-keys.spec.ts`: 20 passed in the first run; the new spec failed only on a missing group-open step (my test bug, fixed). Rerun of the new spec: passed (exit 0). Logs: `CB-8-logs/after-fix.log`, `after-fix2.log`.
- Layout: `visually-hidden` is an off-flow clip, so the empty line takes no space; the screenshots were saved but not compared pixel by pixel.
- TSC, BUDGET, GUARDS: not run by me (TSC ran clean for CB-6 at 03:19; CB-8 was not re-checked). Coordinator to run `npx tsc -b`.

## Mac-only check
- Ask the owner to hear VoiceOver read the Shortcuts tab; the empty line should be silent until a message appears (owner confirms by ear, per the card default).

## Document lines
- None.
