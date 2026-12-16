# PD-2 -- The find count does not move Previous and Next

Task: T946 | Worker: w1d-sonnet-f | State: CLAIMED (Chromium only).

## What changed
- `src/research/pdf/pdf.css`: `.pdf-find-status { width: 9ch; text-align: start; }` after the shared count rule (nowrap kept, no overflow clip, no counted property).
- `tests/pd-find-count.spec.ts` (new): (a) buttons and gap identical at "1 of 12" and "10 of 12" (1440 x 900, PDF beside the text); (b) status text forced to "Reading text 100 of 300" at 2560 x 1415, buttons do not move; SHOTS test.
- `src/research/pdf/PdfFindBar.tsx`: not changed (the card listed it; nothing needed).

## Fail-first (rule removed from pdf.css for one build, `ff.sh`, log `v7/PD-2-logs/ff.log`; my copy put back, `cmp` printed "restored")
```
  ✘  1 tests/pd-find-count.spec.ts:48:1 › (a) the buttons stay put ...
    Error: Previous: 1252.15625 then 1244.046875   (Received: 8.109375)
    Error: Next: 1324.203125 then 1316.09375       (Received: 8.109375)
  ✘  2 tests/pd-find-count.spec.ts:67:1 › (b) a long status line ...
    Error: Previous: 1665.421875 then 1875.546875  (Received: 210.125)
```
(An earlier phase 1 inside the first run found "No tests found": my -g pattern was wrong; the fail-first above is the requeue.)

## Checks
- `npx tsc -b --pretty false`: no output, exit 0.
- Test TSC (Decision 35 command) on tests/pd-find-count.spec.ts: exit 0, no output.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files 1 passed (1)  Tests 3 passed (3)`.
- GUARDS: `Test Files 3 passed (3)  Tests 33 passed (33)`.
- E2E (slot 2, `PD-2-logs/e2e.log`, tests/pd-find-count.spec.ts tests/pv-find.spec.ts): `14 passed (31.7s)`, none skipped. New cases: "(a) the buttons stay put ...", "(b) a long status line ...", "SHOTS: find at 1 of 12 and 10 of 12, light and dark".

## Pictures (`node_modules/.cache/personal-word-beta/v7/PD-2/pd-find-count-SHOTS-find-a-15071-and-10-of-12-light-and-dark/find-{1,10}-of-12-{light,dark}-{2560x1415,1440x900}.png`)
Question: do Previous and Next stay put between "1 of 12" and "10 of 12"? I opened 2560 light "1 of 12" (toolbar one row with page box, zoom, wide find field, Previous, Next, "1 of 12" at the right end of the find group; actions on a second row) and 1440 dark "10 of 12" (Previous, Next and the count at the same place as the field's right end; count reads "10 of 12" with no shift). The other six were not each opened. At 1440 the sidebar is tucked (WS-1), expected.

## Mac-only check
In the built app, search a 12+ page PDF, press Next past 9: Previous and Next stay where they were; count in muted tabular figures.

## Document lines
- "PDF find: the count has a fixed width, so Previous and Next never move while stepping through hits."

## For the coordinator
- Card lists PdfFindBar.tsx; unchanged. Pictures at 1240/862/850 not taken (card names 2560 and 1440 only).

## Repair (w1d-opus-e, 2026-12-15, after the w1d-rev-e rejection)
Kept: the 9ch count box and test (a). Fixed the four listed items.

### 1. A status that is not a count gets its own line (PD-D5)
- `src/research/pdf/PdfFindBar.tsx`: the status span gets the class `is-line` when its text is not a count (`""` or `/^\d+ of \d+\+?$/`, so "500 of 500+" is a count): "Reading text N of M", "No matches", "The text of this PDF could not be read.".
- `src/research/pdf/pdf.css`: `.pdf-toolbar .pdf-find` wraps (`flex-wrap: wrap`); `.pdf-find-status.is-line { order: 1; flex: none; width: 0; min-width: 100%; white-space: normal; }` puts the line under the find box, whole, without adding to the group's own width (width 0 for the toolbar's row sizing, stretched to the group's width by `min-width` once laid out); `.pdf-toolbar .pdf-find:has(> .pdf-find-status.is-line)::after { content: ""; flex: none; width: 9ch; }` holds the empty 9ch slot where a count would be, so Previous and Next do not move. No `overflow: hidden`, no counted property (BUDGET below).
- My first try (`flex: 1 0 100%; width: 0`) moved Previous and Next by 232 px during reading (`v7/PD-2-logs/repair-run1.log`: `Error: Previous during "Reading text 0 of 300" ... Received: 232.046875`): the group grew and the input took the count's room. The slot and `min-width` fix both.
- Visible change: while the text is read the PDF toolbar is one line taller (the reading line sits under the find box); it goes back when the count shows. Same for "No matches".

### 2. Test (b) drives the real reading state
- `tests/pd-find-count.spec.ts`: (b) now runs at 2560 x 1415 and 1440 x 900 on a 300-page PDF. A MutationObserver set before the search measures every reading line the app draws, the moment it is drawn: where its text ends (`left + max(scrollWidth, width)`) against the PDF toolbar's right edge, `scrollWidth <= clientWidth`, and Previous/Next x against their place at "1 of 300". It requires a line of the form "Reading text NNN of 300" to have been seen. The textContent write is gone.
- New case titles: "(b) the reading line (Reading text N of 300) is whole, inside the PDF toolbar, and the buttons do not move, 2560 x 1415"; the same ", 1440 x 900"; "SHOTS: the reading line at 2560 x 1415 and 1440 x 900, light" (Chromium CPU throttling, 20x, keeps the line on screen long enough for the picture). The old "(b) a long status line ..." case is replaced.

### Fail-first (rejected rule put back for one build; `v7/PD-2-logs/repair-run.log`, "=== FAIL-FIRST")
```
  ✘  1 tests/pd-find-count.spec.ts:73:3 › (b) the reading line (Reading text N of 300) is whole, inside the PDF toolbar, and the buttons do not move, 2560 x 1415 (4.0s)
  ✘  2 tests/pd-find-count.spec.ts:73:3 › (b) the reading line (Reading text N of 300) is whole, inside the PDF toolbar, and the buttons do not move, 1440 x 900 (3.5s)
    Error: "Reading text 150 of 300" ends inside the PDF toolbar
    Expected: <= 2167.5
    Received:    2216.3125
    Error: "Reading text 150 of 300" is whole (not cut or spilling out of its box)
    Expected: <= 74
    Received:    147
  2 failed
  1 passed (18.6s)
restored: cmp identical (both files)
```
(607 of each error per run, one per reading line drawn.)

### Checks after the repair (last lines pasted)
1. TSC `npx tsc -b`: no output, exit 0. Spec TSC (brief's command) on `tests/pd-find-count.spec.ts`: exit 0, no output.
2. BUDGET `npm test -- src/layoutPrimitives.test.ts` (rerun after the last CSS edit, 09:38):
```
      Tests  3 passed (3)
```
(and `v7/PD-2-logs/repair-unit.log`: ` Test Files  1 passed (1)` / `      Tests  3 passed (3)`)
3. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` (`repair-unit.log`):
```
 Test Files  3 passed (3)
      Tests  33 passed (33)
```
5. E2E (`repair-run.log`, "=== FULL (repaired)", output `v7/PD-2-r2`), `tests/pd-find-count.spec.ts tests/pv-find.spec.ts`:
```
  ✓   4 tests/pd-find-count.spec.ts:73:3 › (b) the reading line (Reading text N of 300) is whole, inside the PDF toolbar, and the buttons do not move, 2560 x 1415 (3.9s)
  ✓   7 tests/pd-find-count.spec.ts:73:3 › (b) the reading line (Reading text N of 300) is whole, inside the PDF toolbar, and the buttons do not move, 1440 x 900 (3.4s)
  ✓  10 tests/pd-find-count.spec.ts:119:1 › SHOTS: the reading line at 2560 x 1415 and 1440 x 900, light (5.4s)
  ✓  13 tests/pd-find-count.spec.ts:139:1 › SHOTS: find at 1 of 12 and 10 of 12, light and dark (5.5s)
  16 passed (31.5s)
restored: cmp identical (both files)
test-slot: 09:42:09 slot 1 released (PD-2) status=0
```
None skipped; pv-find 11 as in BASELINE, pd-find-count 5.

### Pictures: is the whole status readable inside the PDF pane?
- After (`v7/PD-2-r2/pd-find-count-SHOTS-the-re-7846c-x-1415-and-1440-x-900-light/`): `find-reading-light-1440x900.png`: yes: "Reading text 1 of 300" sits whole on its own line under the find box, inside the PDF pane; Previous and Next are where they are at a count, with the empty count slot after Next. `find-reading-light-2560x1415.png`: yes: "Reading text 0 of 300" whole under the find box, well inside the pane (the Research panel is open to the right and nothing crosses into it).
- Before (`v7/PD-2-ff/.../find-reading-light-1440x900.png`, rejected rule): no: the line reads "Reading text 2 o" and is cut at the window's right edge.

### Mac-only check (added)
- Search a long PDF (a few hundred pages): while "Reading text N of M" shows, it is whole on its own line under the find box, and Previous/Next do not move; then the count replaces it on the find row. Check in WebKit that `:has()` and the empty slot keep the buttons still (Chromium only here).
- Seen in the 1440 reading picture: while the reading line shows, the toolbar row is centred on the now two-line find group, so the page box, "of 300" and the zoom controls sit about 12 px lower than the find box (y 173 against 161) until the count returns. Previous and Next do not move. Told the reviewer.
