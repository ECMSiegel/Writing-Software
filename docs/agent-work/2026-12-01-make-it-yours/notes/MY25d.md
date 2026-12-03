# MY25d (T474): update two specs to the new toolbar fold order

Agent: agent-902e (Haiku 5.5). Source files: not touched. Only tests/my-headings.spec.ts and tests/my-format.spec.ts edited.

## Changes
1. tests/my-headings.spec.ts, test "at 1600px ...", now "at 1600px Headings and Text colour fold into More, and Alignment and Page view stay on the bar".
   - Expects folded (baseline minus now) to be exactly ["Text colour and highlight"] (Headings is not in the baseline, which hides the Headings group).
   - Expects Headings and Text colour NOT on the bar; Align left/center/right, Justify and Page view ON the bar.
   - Reachability loop now covers Headings and Text colour inside More formatting (mouse and keyboard), per the spec.
2. tests/my-format.spec.ts: viewport changed from 1600 to 1700 px for the whole file (one `test.use` line). Chosen over opening More first, because the tests click the colour control and the screenshots (MY_SHOTS) keep the bar at full width. The clip at line ~70 (x 270 to 1600) still fits in 1700. The comment at line ~38 was reworded (no longer says 1600).

## Before (node_modules/.cache/personal-word-beta/T469-pass.log)
- ✘ tests/my-headings.spec.ts:130 at 1600px only the Alignment buttons may fold into More
- ✘ tests/my-format.spec.ts:52 justify and highlight a word, reload, both persist (light) (timeout on "Text colour and highlight")
- ✘ tests/my-format.spec.ts:82 each swatch reads on the light page
- ✘ tests/my-format.spec.ts:52 ... (dark)
- ✘ tests/my-format.spec.ts:82 each swatch reads on the dark page
- ✘ tests/my-format.spec.ts:122 Clear highlight removes the highlight and keeps the text colour

## After
Run: scripts/test-slot.sh "T474 MY25d" (slot 2), log node_modules/.cache/personal-word-beta/T474-run.log:
- `Running 24 tests using 3 workers`
- `24 passed (41.3s)`
- `test-slot: 16:43:59 slot 2 released (T474 MY25d) status=0`
Includes my-toolbar-more.spec.ts (all green, including its 1600 px T469 test) and the new my-headings 1600 px test.

Screenshots: none saved (MY_SHOTS was not set in the run).

## Other specs that assume Text colour is on the bar (1456 to 1613 px)
Grep for "Text colour", "colour and highlight", "Highlight yellow", "Text color" over tests/*.spec.ts: only my-format, my-headings and my-toolbar-more use the control on the bar. my-toolbar.spec.ts:74-76 uses "Text colour" only in the Customise list (not the bar): not affected. No other spec found; none edited.

## Plan differences
- None. The brief named 1700 px; everything fits from about 1614 px, as stated.

## Opus review, 2026-12-02 (agent-2af2): APPROVED
`git diff 61b1c1f -- tests/my-headings.spec.ts tests/my-format.spec.ts`: expectations, one viewport line and comments only; no source touched. my-headings 1600 test now matches answer (26) exactly (folded == ["Text colour and highlight"] against the Headings-hidden baseline; Headings and Text colour off the bar; four Alignment buttons and Page view on it; both reachable in More by mouse and keyboard); the 1440/1280 loop is unchanged. my-format at 1700: these tests exercise alignment, highlight, swatch contrast and Clear highlight, not the fold; the fold is covered by my-headings and my-toolbar-more at 1600, and alignButton() still falls back to More, so nothing is lost. Grep of tests/ for specs touching Align/Text colour/Page view/Headings at 1456-1613 px: only my-defaults (1600, but its toolbar check runs at 2560) and ruler (1500, no bar buttons): unaffected. Slot run 56 passed (T469-T474-review.log). Fail-first: the six failures are listed above from T469-pass.log.
