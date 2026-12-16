# HS-4 -- Version page: identity and actions apart from the comparison; one quiet line

Task: T871 | Worker: w1d-sonnet-f | State: CLAIMED (Chromium only).

## What changed
- `src/history/VersionPages.tsx`: the `cluster gap-3` bar is now `<div className="row version-pages-bar">` with `.row-label.stack.gap-1` (h2 + date) and `.row-trail.gap-4` (Back, filled Restore this version). The "Read-only..." `.panel-help` stays (the one help line).
- `src/history/history.css`: `.version-pages-bar { --edge: 0px; border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 1; background: inherit; }` plus `.version-pages.manuscript-read { padding-top: 0; }`. DIFFERENCE FROM THE CARD: with only `top: 0` the bar stuck 55 px below the scroller's top (measured: "Received: 55"), because `.manuscript-read` has `padding: 55px ...` and sticky offsets start inside the padding; the text scrolled visibly above the bar. The zero padding-top removes that (a zero value is not counted by BUDGET; `history.css` stays at 2).
- `src/organization/RevisionComparison.tsx`: the closing `.panel-help` is deleted; "Restore this section" stays.
- `tests/revisions.spec.ts`: left-edge test's reference is now `.version-pages > .panel-help` (read with `page.locator`, since a locator nested in `.version-pages` cannot match `.version-pages` itself).
- `tests/fp-version-pages.spec.ts`: new "the bar groups name with date and Back with Restore, with one border and one help line"; "at 1440 x 900 / 850 x 600 the bar stays at the top of the page scrolled to its end" (bar top within 1 px of the scroller's top, same name and date, `elementFromPoint` hits Restore, scroll back: bar where it began, text unchanged); "shots: a long version scrolled to its end keeps its bar (light|dark)" with 20 snapshots. The long version is opened at 1440 x 900 and resized afterwards, because the tucked sidebar hides the "Snapshots & history" button below that (card did not foresee the tuck).

## Fail-first (my three source edits reverted by script, `swap.py old`, for one build; put back and compared with my saved copies: "same" x3; log `v7/HS-4-logs/ff.log`)
```
  ✘  1 ... the bar groups name with date and Back with Restore, with one border and one help line   (h2 `.row-label` not found)
  ✘  2 ... at 1440 x 900 the bar stays at the top ...   Error: Restore can be clicked, not covered by a page  Received: false
  ✘  3 ... at 850 x 600 the bar stays at the top ...    Error: Restore can be clicked, not covered by a page  Received: false
```
Earlier on this card a first real run showed the 55 px gap (above) and a locator mistake in revisions.spec.ts; both fixed, run requeued once.

## Checks
- `npx tsc -b --pretty false`: no output. Test TSC (Decision 35 command) on both specs: exit 0, no output.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Tests 3 passed (3)`. GUARDS (run together with BUDGET): `Test Files 4 passed (4)  Tests 36 passed (36)`.
- E2E (slot 2, `HS-4-logs/e2e.log`; the five files): `10 failed  6 skipped  103 passed (8.3m)`. All five new/changed cases pass, incl. revisions.spec.ts "restore-section button, its help text and the compare control share one left text edge", and the shots (light, dark). The 10 failures are all the tucked sidebar (a control in the sidebar is not reachable at the test's width), none a bar problem:
  - fp-version-pages.spec.ts:65 (footnote), :105 (900 px Back and Restore), :171 shots (light, dark): "waiting for getByRole('button', { name: 'Snapshots & history' })" (button is in the tucked sidebar). Existing tests of this card's file; the card's step 6 ("check the 900 px and 1600 px cases") cannot pass until WS-17 repairs `versionOpen`/the width.
  - fp-quiet-scroll.spec.ts:226, :251 x2; layout-invariants.spec.ts:597 x2 (MN-18); split-view.spec.ts:224: sidebar controls (WS-17 class; the brief lists these as known).
  - 6 skipped: BASELINE lists layout-invariants 6.

## Pictures (`v7/HS-4/fp-version-pages-shots-a-l-*-{dark,light}-/version-scrolled-{light,dark}-{2560x1415,900x700,850x600}.png`)
Question: which snapshot is open (name, date), and which does Restore restore, with no scrolling back? Opened 2560 dark and 850 x 600 light, both scrolled to the end of the 60-paragraph version (pages 5 and 6 showing): the bar sits at the top of the page area with "Sixty paragraphs", "Dec 15, 2026, 9:09 AM", "Back to the manuscript" and the filled "Restore this version", all visible with the last paragraphs beneath. Looks slightly cramped: the date's text touches the bar's bottom border (the row has no vertical padding; the card gave none). 900 x 700 and the other pair not opened.

## Mac-only check
In the app, open a long snapshot, scroll to the end: the name, date, Back and Restore stay at the top; Restore is clickable.

## Document lines
- "A version page has one line of help; Restoring keeps a safety snapshot first. Its name, date, Back and Restore stay at the top while the page scrolls."

## For the coordinator
- Card says `top: 0` suffices; it does not (padding of `.manuscript-read`); see above. Date nearly touching the border is a design call for the owner.
- The tuck breaks three existing cases in tests/fp-version-pages.spec.ts (:65, :105, :171): WS-17.

## Repair (w1d-opus-e, 2026-12-15, after the w1d-rev-e rejection; evidence only, product code unchanged)
The product files are the ones the rejection reviewed (`cmp` against the previous worker's saved copies `scratchpad/hs4/*.real`: identical).

### What changed in the test
`tests/fp-version-pages.spec.ts`, case "shots: a long version scrolled to its end keeps its bar (light|dark)": at 2560 x 1415 and 850 x 600, before scrolling, it sets the scroller to the top, saves `version-open-<scheme>-<w>x<h>.png`, records (annotation and log) `scrollerToBar` (scroller's top to the bar's top), `barToHelp` (bar's bottom to the help line) and `barToFirstPage` (bar's bottom to the first `.page-sheet`), and asserts `|scrollerToBar| <= 1`, `barToHelp >= 0`, `barToFirstPage > barToHelp`. The scrolled pictures are taken as before.

### Fail-first: the same case on the tree before HS-4 (`swap.py old`, one build, then put back; `v7/HS-4-logs/repair-run.log`, "=== BEFORE")
```
HS-4 at rest light 2560x1415: {"scrollerToBar":55,"barToHelp":0,"barToFirstPage":4808.375}
  ✘  1 tests/fp-version-pages.spec.ts:259:3 › shots: a long version scrolled to its end keeps its bar (light) (12.7s)
HS-4 at rest dark 2560x1415: {"scrollerToBar":55,"barToHelp":0,"barToFirstPage":4808.375}
  ✘  2 tests/fp-version-pages.spec.ts:259:3 › shots: a long version scrolled to its end keeps its bar (dark) (12.4s)
    Error: scroller's top to the bar's top at rest
    Expected: <= 1
    Received:    55
  2 failed
restored: cmp identical (3 files)
```

### Checks (pasted)
1. TSC `npx tsc -b`: `tsc exit 0` (`HS-4-logs/repair-unit.log`). Spec TSC (brief's command) on `tests/fp-version-pages.spec.ts`: exit 0, no output.
2. BUDGET: ` Test Files  1 passed (1)` / `      Tests  3 passed (3)`.
3. GUARDS: ` Test Files  3 passed (3)` / `      Tests  33 passed (33)`.
5. E2E (`repair-run.log`, "=== FULL (current)", output `v7/HS-4-r2`), the card's five specs:
```
HS-4 at rest light 2560x1415: {"scrollerToBar":0,"barToHelp":0,"barToFirstPage":4755.59375}
HS-4 at rest light 850x600: {"scrollerToBar":0,"barToHelp":0,"barToFirstPage":4755.59375}
HS-4 at rest dark 2560x1415: {"scrollerToBar":0,"barToHelp":0,"barToFirstPage":4755.59375}
HS-4 at rest dark 850x600: {"scrollerToBar":0,"barToHelp":0,"barToFirstPage":4755.59375}
  10 failed
  6 skipped
  103 passed (7.9m)
restored: cmp identical (3 files)
test-slot: 09:52:06 slot 2 released (HS-4) status=1
```
The new shots case passes (light and dark). The 6 skipped are the layout-invariants baseline. **Failures that are not this card's:** the 10 failures are the same 10 the rejection listed (fp-version-pages :65, :105, :171 x2 waiting for "Snapshots & history"; fp-quiet-scroll :226, :251 x2; layout-invariants :597 x2; split-view :224 waiting for "New section"). Every one's page snapshot (`v7/HS-4-r2/*/error-context.md`) shows "Show sidebar" (the sidebar tucked, WS-1), and all are in WS-17's list (`WS-17-logs/full.log`, notes/WS-17.md).

### What does a version page look like when it opens, compared with before (HEAD)?
- Before (`v7/HS-4-before/fp-version-pages-shots-a-l-9303c-ts-end-keeps-its-bar-light-/version-open-light-2560x1415.png`): 55 px of grey air under the top bar, then one row: "Sixty paragraphs", the date beside it, "Back to the manuscript" and "Restore this version" right after the date; the help line about 30 px below.
- After (`v7/HS-4-r2/fp-version-pages-shots-a-l-9303c-ts-end-keeps-its-bar-light-/version-open-light-2560x1415.png`, and `version-open-light-850x600.png`): the bar sits flush under the top bar (0 px). The title's top touches the top bar's edge; the date sits under the title, just above the bar's bottom rule; Back and Restore are at the right end of the content column and Restore fills the bar top to bottom; the help line starts right under the rule (0 px). Everything below (Compare section, the comparison, the pages) moves up 55 px. It reads cramped at the top: there is no air above the title or between the date and the rule. Same at 850 x 600 and in dark.
- `barToFirstPage` is about 4,756 px because this long version opens with its comparison (61 changed passages) above the pages; the first page is below the comparison in both builds.

### For the coordinator / owner (passed on from the reviewer, not ruled here)
Which is wanted: drop the 55 px of air at the top of a version page (what this card does now), or keep it at rest and stick the bar with a negative sticky offset? And the bar has no vertical padding, so the date touches the bar's bottom rule and Restore fills the bar top to bottom; fixing that needs a counted property.

### Mac-only check (repeated)
Open a long snapshot from Snapshots & history: as it opens the bar is right under the top bar with no air above; scroll to the end and the bar stays at the top with Restore whole.
