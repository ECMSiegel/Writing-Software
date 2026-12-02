# MY29c (T443): caption room gets one point of slack

Source: Opus audit of T427, section "Opus audit, 2026-12-01" in notes/MY29b.md.

## Change
- src/export/document/images.ts: `captionRoom = 12 + bodySize * lineSpacing * 2 + 1` (was without `+ 1`). Nothing else.
- src/editor/media.test.ts: new test "a full-height image and a two-line caption stay on one page at 11 pt, 1.2 spacing and 1 inch margins", placed after the 648 pt test. Uses documentSettings fontSize 11, lineSpacing 1.2, marginInches 1, and a 14-repeat caption so it wraps to two lines at the 10 pt caption size.

## Failing first (no fix applied)
Command: `npx vitest run src/editor/media.test.ts -t "one page at 11 pt"`
Saved in node_modules/.cache/personal-word-beta/MY29c-fail-first.txt
Output: `AssertionError: expected [ { last: false, room: 468, ...(5) } ] to have a length of 2 but got 1` (only one caption line landed on the image's page).

## Passing after the fix
Command: `npx vitest run src/editor/media.test.ts src/export`
Saved in node_modules/.cache/personal-word-beta/MY29c-pass.txt
Result: Test Files 1 failed | 17 passed (18); Tests 1 failed | 253 passed (254).
The one failure is the known one, not ours: src/export/document.test.ts "places PDF endnotes after a two-section body and groups them under section titles" (T374 area).

Snapshots: `git status` shows no changed __snapshots__ or .snap files.
Types: `npx tsc -b` exits 0 with no output.

No browser run (not needed for this task).
