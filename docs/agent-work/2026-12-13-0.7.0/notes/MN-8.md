# MN-8 -- One name for snapshots

Task: T870 | Worker: w1d-opus-d | CLAIMED (Chromium only).

## What changed
- `src/history/HistoryPanel.tsx` (words only): title "Versions" -> "Snapshots & history" (written `Snapshots &amp; history` in the JSX); button "Create snapshot" -> "Take snapshot"; `aria-label="Close versions"` -> "Close snapshots & history"; the empty hint "Keep a version before taking a new direction." -> "Take a snapshot before taking a new direction.".
- `src/App.tsx`: the `snapshot` dialog's `title` "Keep a named snapshot" -> "Take snapshot"; `label: "Snapshot name"` kept.
- The top bar's "Snapshot" button untouched (step 4, default M1).
- `src/historyWords.test.ts` (new): reads `HistoryPanel.tsx` and the `snapshot` dialog source in `App.tsx` as text; fails on "Versions" as a title, "Create snapshot", "Close versions", "Keep a version before", "Keep a named snapshot", and checks the new words are there.
- Specs rewritten (step 5): `tests/command-palette.spec.ts` (the two `getByRole("dialog", { name: "Keep a named snapshot" })` -> "Take snapshot"); `tests/fp-version-pages.spec.ts` (the two "Close versions" -> "Close snapshots & history"). `tests/fp-quiet-scroll.spec.ts`: no comment says "Versions panel"; the words are in a test title (line 176) and two assertion messages (189, 190), which the card's "comments only" does not cover, so the file is unchanged (renaming a title would also break its BASELINE.md title match).
- `tests/mn8-snapshot-words.spec.ts` (new, registered with `files add`): the SHOTS case, and the Reach: from the sidebar's "Snapshots & history" row, the panel heading, the empty hint, "Take snapshot" opening the "Take snapshot" dialog with its "Snapshot name" field, saving a snapshot, and "Close snapshots & history" closing the panel. Two cases (light, dark) at 2560 x 1415:
  - "MN-8: the panel and the dialog say Take snapshot and Snapshots & history (light, 2560 x 1415)"
  - "MN-8: the panel and the dialog say Take snapshot and Snapshots & history (dark, 2560 x 1415)"

## Step 6: other old strings in `src` and `tests`
`grep -rn "Keep a named snapshot\|Create snapshot\|Close versions\|\"Versions\"\|>Versions<\|Keep a version before\|Versions panel" src tests` after the change finds only:
- `src/history/HistoryPanel.tsx` doc comment `/** The Versions side panel (snapshots and recovery history). */` (a code comment, not interface text; left as it is).
- `tests/fp-quiet-scroll.spec.ts:176, 189, 190` (test title and assertion messages, see above).
- `tests/readme-gallery.spec.ts:930` comment `// 15 -- Versions panel with the history slider` (a comment in a spec outside the card's files; reads no string; not edited).
No spec outside the named ones reads one of the old strings, so the "Stop and ask if" does not apply.

## Fail-first
Unit, before step 2 (`npm test -- src/historyWords.test.ts`):
```
     × the panel is titled Snapshots & history, never Versions 29ms
     × the panel's button is Take snapshot and its close button is named Close snapshots & history 7ms
     × the snapshot dialog is titled Take snapshot and keeps its Snapshot name field 9ms
 FAIL  src/historyWords.test.ts > snapshot words > the panel is titled Snapshots & history, never Versions
AssertionError: expected 'import { History, Plus, X } from "luc…' not to match />\s*Versions\s*</
 FAIL  src/historyWords.test.ts > snapshot words > the panel's button is Take snapshot and its close button is named Close snapshots & history
AssertionError: expected 'import { History, Plus, X } from "luc…' not to contain 'Create snapshot'
 FAIL  src/historyWords.test.ts > snapshot words > the snapshot dialog is titled Take snapshot and keeps its Snapshot name field
AssertionError: expected 'import { useCallback, useEffect, useL…' not to contain 'Keep a named snapshot'
 Test Files  1 failed (1)
      Tests  3 failed (3)
```
Browser fail-first (the new spec and the rewritten command-palette case on a copy of the tree with this card's word edits put back, built from the scratchpad so the shared tree is not touched): see Progress.

## Checks
- TSC `npx tsc -b --pretty false`: no output, exit 0.
- UNIT `npm test -- src/historyWords.test.ts`: `Test Files  1 passed (1)`, `Tests  3 passed (3)`.
- GUARDS: `Test Files  3 passed (3)`, `Tests  33 passed (33)`.
- Test type check (brief rule 35) on `tests/command-palette.spec.ts tests/fp-version-pages.spec.ts tests/mn8-snapshot-words.spec.ts`: exit 0, no output.
- E2E: see "Acceptance E2E" below.

## Mac-only check
In the built app: open Snapshots & history from the sidebar; the panel's title reads "Snapshots & history", its button "Take snapshot", VoiceOver names the close button "Close snapshots & history"; the button and Option+Cmd+S both open a dialog titled "Take snapshot".

## Document lines
- User guide, snapshots: "Open **Snapshots & history** from the sidebar. **Take snapshot** keeps a named copy of the project; the dialog asks for the snapshot's name."

## Progress
- Steps 1 to 6 done; unit fail-first and pass pasted above; TSC, UNIT, GUARDS pass.
- One slot run queued (log `node_modules/.cache/personal-word-beta/v7/MN-8-logs/slot.log`, then `ff.log` and `e2e.log`): browser fail-first from a reverted copy, then `E2E(tests/mn8-snapshot-words.spec.ts tests/command-palette.spec.ts tests/fp-version-pages.spec.ts tests/fp-quiet-scroll.spec.ts tests/layout-invariants.spec.ts tests/hs9-top-level-sections.spec.ts)` on the real tree.
- Browser fail-first (slot 2 from 05:58 EST; copy of the tree in the scratchpad with this card's five word edits put back, log `MN-8-logs/ff.log`, `ff-revert.log` confirms both files were reverted in the copy):
```
  ✘  2 tests/command-palette.spec.ts:65:1 › Enter on Take snapshot opens the snapshot prompt (6.6s)
  ✘  1 tests/mn8-snapshot-words.spec.ts:7:3 › MN-8: the panel and the dialog say Take snapshot and Snapshots & history (light, 2560 x 1415) (6.6s)
  ✘  3 tests/mn8-snapshot-words.spec.ts:7:3 › MN-8: the panel and the dialog say Take snapshot and Snapshots & history (dark, 2560 x 1415) (6.3s)
  3 failed
  1) tests/command-palette.spec.ts:65:1 › Enter on Take snapshot opens the snapshot prompt
    Error: expect(locator).toBeVisible() failed  (the dialog named "Take snapshot": element(s) not found)
    > 78 |   ).toBeVisible();
  2) / 3) tests/mn8-snapshot-words.spec.ts:7:3 (light, dark)
    Error: expect(locator).toBeVisible() failed  (element(s) not found)
    > 19 |     await expect(panel.getByRole("heading", { name: "Snapshots & history", exact: true })).toBeVisible();
```

## Acceptance E2E (slot 2, 05:58 to 06:06 EST, real tree, log `MN-8-logs/e2e.log`)
Command: the card's E2E with the new spec added: `npm run test:e2e -- tests/mn8-snapshot-words.spec.ts tests/command-palette.spec.ts tests/fp-version-pages.spec.ts tests/fp-quiet-scroll.spec.ts tests/layout-invariants.spec.ts tests/hs9-top-level-sections.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/MN-8` (built first with `npx vite build --outDir "$PW_OUTDIR"`).
```
  9 failed
    (fp-quiet-scroll.spec.ts:226, :251 light, :251 dark; fp-version-pages.spec.ts:65, :105 at 900 px, :171 light, :171 dark;
     layout-invariants.spec.ts:597 MN-18 Capture quote at 862 x 682 and at 850 x 600)
  10 skipped
  80 passed (6.3m)
```
Per file (passed | failed | skipped): mn8-snapshot-words 2|0|0 (new, both cases); command-palette 10|0|4 (BASELINE 4 skips: its screenshot cases); hs9-top-level-sections 8|0|0; fp-version-pages 5|4|0; fp-quiet-scroll 10|3|0; layout-invariants 45|2|6 (BASELINE 6 skips). Skips = BASELINE.md's exactly (command-palette 4, layout-invariants 6).
- Passed and touching this card's words: `command-palette.spec.ts:65` "Enter on Take snapshot opens the snapshot prompt" and `:158` "a modal closes the palette, and the palette will not open over a modal" (both wait for the dialog named "Take snapshot"); `fp-version-pages.spec.ts:105` at 1280 px and at 1600 px (they click "Close snapshots & history"); both `mn8-snapshot-words` cases (panel heading, empty hint, Take snapshot -> dialog "Take snapshot" with "Snapshot name", save, "Close snapshots & history").
- **The 9 failures are not this card's: the sidebar is tucked.** All nine are 90 s timeouts; the page snapshot (`error-context.md`) of every one of them has no "Project sidebar" on the page at all. The four fp-version-pages ones stop at `page.getByRole("button", { name: "Snapshots & history", exact: true }).click()` (the sidebar's row, lines 74 and 90, before any word this card changed). Since WS-1 (T939, approved) the sidebar tucks in these windows; WS-17 (T940, still `available`) is the card that sorts and rewrites the specs the tuck changes, and its Acceptance list names `fp-version-pages`, `fp-quiet-scroll` and `layout-invariants` (master Decision 7: no card's E2E is judged between WS-1 and WS-17). Not edited here.

## Pictures (2560 x 1415, light and dark; `node_modules/.cache/personal-word-beta/v7/MN-8/mn8-snapshot-words-MN-8-th-*/`)
| File | Window | Start | Action | Question and answer |
|---|---|---|---|---|
| `mn8-panel-light-2560x1415.png` | 2560 x 1415 light | new project | "Snapshots & history" row in the sidebar clicked | Does the panel say snapshot and never version? Yes: title "Snapshots & history", tabs Snapshots / Recovery history, blue "Take snapshot" button, hint "Take a snapshot before taking a new direction." (looked at) |
| `mn8-panel-dark-2560x1415.png` | 2560 x 1415 dark | same | same | same (not opened one by one; the case asserts the same text) |
| `mn8-dialog-light-2560x1415.png` | 2560 x 1415 light | panel open | "Take snapshot" clicked | Is the dialog titled Take snapshot with a Snapshot name field? (asserted) |
| `mn8-dialog-dark-2560x1415.png` | 2560 x 1415 dark | same | same | Yes: "Take snapshot" heading, "Snapshot name" field, Cancel and Save (looked at) |

## Progress (end)
- All steps done; fail-first (unit and browser) and checks pasted. Sent to review.
