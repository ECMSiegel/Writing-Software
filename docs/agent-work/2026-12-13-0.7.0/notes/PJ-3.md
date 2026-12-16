# PJ-3 -- "Recently deleted" lines up with the list and has room above it (CLAIMED)
Worker w1-sonnet-c (Sonnet). Task T898.

## What changed
- src/components/ProjectLibrary.tsx: the "In the text" section and the `library-trash-row` div sit in one `<div className="stack gap-5">` (children's own markup unchanged).
- src/components/library.css: `.library-trash-row { --edge: 0px; }` (custom property, not counted by BUDGET).
- tests/pj-trash-row.spec.ts (new, 2 tests: 2560 and 1240 wide): (a) button left edge = `.outline` left edge within 1 px, with and without a search; (b) at least 24 px under the last "In the text" result.

## Fail-first (untouched tree, E2E)
Both tests failed at assertion (a): `Expected: <= 1  Received: 16` (card says 22; the code's offset is 16 -- the `--edge`). (b) was not reached on the failing run because (a) comes first; (b) passes after the fix.

## Card/code difference
Card says "22 px in"; measured 16 px (button box x minus `.outline` x). The cause is still `--edge`, so no stop. Also: the button has its own padding, so the text ink starts about 6 px right of the list's edge (see search-1240.png); the card's stated check (the button's left edge) holds.

## Checks (all pass)
- TSC `npx tsc -b`: no output.
- Test-file tsc (tests/pj-trash-row.spec.ts): no output.
- BUDGET: Tests 3 passed (3). GUARDS: Tests 33 passed (33).
- E2E (slot 2, log node_modules/.cache/personal-word-beta/v7/PJ-3-logs/pass.log): `27 passed (54.7s)`; no skips. New cases: "Recently deleted lines up with the list and has room above it at 2560", "... at 1240".

## Pictures
Saved by the spec through testInfo.outputPath under node_modules/.cache/personal-word-beta/v7/PJ-3/pj-trash-row-*: no-search-2560/1240.png and search-2560/1240.png (light only; dark, Plain/Color, 862x682 and 850x600 not taken). Question: "Does Recently deleted start on the list's edge and sit a step below the last result?"

## Mac-only check
Open the Mac app Projects page with one deleted project, search a word that is in a project's text: the line sits a step below the last result.

## Document lines
"Projects page: the 'Recently deleted (N)' line starts on the list's edge, one step (24 px) below the last result."

## Progress (w1c-sonnet-a, repair)
- Done: dark captures added to tests/pj-trash-row.spec.ts (no-search and search, both widths); fail-first (b) shown; wrapper restored (ProjectLibrary.tsx line 1177 is `<div className="stack gap-5">` again). Next: green re-run log pass2.log, paste counts, `done`.
- Paths: ProjectLibrary.tsx and library.css unchanged from the first submission; spec edited (dark shots only).

## Repair (w1c-sonnet-a) -- what the rejection asked
1. Dark pictures added to tests/pj-trash-row.spec.ts (`page.emulateMedia({ colorScheme: "dark" })`), saved through testInfo.outputPath under node_modules/.cache/personal-word-beta/v7/PJ-3/pj-trash-row-Recently-dele-*/ :
   - no-search-2560-dark.png, search-2560-dark.png (window 2560 x 1415), no-search-1240-dark.png, search-1240-dark.png (window 1240 x 840). Light versions were already there.
   - Starting state: project "Harbour notes" (text "The harbour at dusk.") plus one project moved to Recently deleted. Action: open Projects page; for "search" type "harbour" in the search box and wait for the "In the text" result.
   - Question: "Does Recently deleted start on the list's edge and sit a step below the last result?" Answer seen (search-1240-dark.png): yes -- the button box starts on the list's left edge and sits a clear step below "The harbour at dusk."; the text ink is about 6 px in (the shared .text-action padding, as the reviewer ruled; not changed).
   - Not taken (not asked): 862 x 682, 850 x 600.
2. Fail-first (b): temporarily changed only the wrapper to a plain `<div>` (kept `--edge: 0px`), ran tests/pj-trash-row.spec.ts once in a slot (log PJ-3-logs/failb.log): both tests failed at the (b) line `expect(rowBox.y - (last.y + last.height)).toBeGreaterThanOrEqual(24)` with `Expected: >= 24  Received: 7` (2560 and 1240); `2 failed`. Wrapper then restored by hand (ProjectLibrary.tsx `<div className="stack gap-5">` before `{needle && (`).
3. Green re-run, the card's E2E command (log PJ-3-logs/pass2.log): `27 passed (1.3m)`, slot released status=0.
Test-file tsc (tests/pj-trash-row.spec.ts): no output. ProjectLibrary.tsx and library.css are as first submitted.
