# CB-2 (T650) -- Closing one split pane leaves the other pane's pictures showing
Worker: b7-cb2 (Sonnet). State: in review (CLAIMED, not VERIFIED).

## Result: NOT REPRODUCED, fixed by CB-1 (T649)
CB-1 deleted the per-pane Writer effect that cleared the one shared picture resolver and revoked addresses on clean-up; `src/app/useProjectAssets.ts` keeps one blob address per picture. So no pane's close touches the resolver. Per Decision 6 and coordinator ruling 41: the test was written first, it passes on today's tree, and NO product code was changed (`src/editor/media.ts`, `src/Writer.tsx`, `src/editor/media.test.ts` untouched; the card's owner-map design is not needed).

## Test written
`tests/cb-split-image.spec.ts` (new, 2 cases): picture in section One, a different picture in Two, open One beside Two (both panes painted), close the left pane / close the right pane; the remaining pane's picture must be painted (`naturalWidth > 0`, loaded, address present). Kept as a guard.
Fail-first: not seen to fail on the current tree because there is nothing left to break. The same walk failed on the untouched pre-CB-1 tree in CB-1's notes ("6. close the split pane: editor 590cc40d: stand-in, no picture", log `v6/CB-1-logs/failfirst.log`). I did not make a scratch copy of the old code; the evidence is CB-1's run. (First run of my spec failed for a spec fault: one `.split-pane` remains after a close, not zero; fixed in the spec.)

## Checks (slot 2, log `node_modules/.cache/personal-word-beta/v6/CB-2-logs/run2.log`)
- E2E(`tests/cb-split-image.spec.ts tests/cb-late-image.spec.ts tests/assets.spec.ts tests/split-view.spec.ts`): 41 passed, none skipped.
- TSC: `npx tsc -b` no output (clean).
- UNIT `src/editor/media.test.ts` and GUARDS: not run for changes; no product or unit file changed.

## Card says / code says
Card: add owner map to `setImageSourceResolver`. Code: no pane installs or clears the shared resolver any more (CB-1 option C). `Writer` still declares an unused `resolveAsset` prop; removing it needs `src/App.tsx` (not held): left, mention only.

## Mac-only check
Hand-test line: in the Mac app, put a picture in two sections, open them side by side, close either pane; the other pane's picture stays shown.
## Chicago output lines
None. ## Document lines
None.
