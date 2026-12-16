# FX-6 -- Keep as fragment is taken back whole by Cmd+Z, one at a time
Task T827, worker w1c-opus-b (Opus 5.5, high effort). Ledger row FX-g. State: CLAIMED, not VERIFIED.

## Progress
- All steps done; every check of the card passes (below). Sent to review.
- Paths: `src/undo/stack.test.ts`, `tests/fragments-panel.spec.ts`, `src/undo/stack.ts`, `src/App.tsx`: uncommitted edits (all four are this card's).

## What changed
- `src/undo/stack.ts`: `UndoEntry` and `RestoreOptions` gain `discrete?: boolean`. `pushUndo` does not fold when `entry.discrete` or `previous.discrete`; nothing else in the fold rule changed.
- `src/App.tsx`: `mutate`'s third-argument type gains `discrete?: boolean`, passed into `pushUndo` (`discrete: undo.discrete`). `extract` (Keep as fragment) now passes `{ label: "Keep as fragment", undo: true, discrete: true }` as `mutate`'s third argument. The narrower copies of that type (`src/app/writerBridge.ts`, `src/app/Topbar.tsx`, `src/app/useGoals.ts`, `src/app/pdfUploads.ts`, `src/app/sidebarHandlers.ts`) are unchanged, as the card says. `src/App.tsx` is 2,295 lines (budget 2,394).
- `src/undo/stack.test.ts`: new block "discrete entries (FX-6)", three cases (below). The test harness's `change` takes an optional third argument `{ discrete }` (spread into the pushed entry; no existing case passes it).
- `tests/fragments-panel.spec.ts`: two new cases, (a) and (b), plus small helpers (`textAndRows`, `selectParagraph`, `twoParagraphs`); imports `editorCaughtUp` from `tests/editor-sync.ts`.

### How the steps interleave (step 6)
`extract` deletes the selection with one editor transaction (the editor's own history keeps that step) and then calls `mutate` with that transaction, which records the editor's transaction time and pushes the project entry with `at = transaction.time + 1`, so the project entry is the newer one. Cmd+Z in the editor: `handleUndoRedoKey` sees `stackCanUndo` and takes the key; `undoLast` puts back the project from before the extraction (text and fragment list together) and its listeners remount the editors, which empties the editor's history (so the delete step cannot be undone a second time). Shift+Cmd+Z: `canRedo`, `redoLast` puts back the project with the fragment, again with a remount. Seen in test (a): the text comes back once and the row goes; the redo brings both back.

### Differences from the card (Decision 9)
- Card step 1 (b): "keep 'One.' as a fragment, then within one second keep 'Two.'". Under this Mac's load (load average 600 to 750 during the runs) the first try, with a triple click for each selection and the time taken in the test runner, measured 1,322 ms and failed as "not run". The case now takes the time between the two clicks as the page sees them (a capture-phase click listener on the Keep as fragment button) and sets the second selection through the editor in one step (`setTextSelection`) instead of a triple click; the first selection is still a triple click. The extractions themselves are still the toolbar button, clicked by Playwright.
- Selecting "a paragraph": a triple click on it, then `editorCaughtUp` and a check that the editor's selection is exactly that paragraph's text.
- Test (b) was not run to a fold failure on the untouched tree: its only run there failed as "not run" (1,322 ms, above), and the card's Fail-first line names test (a) only. Why its green run still shows `discrete` is what keeps the two steps apart: (1) the two entries were continuous: undo 2 removed the "One." row, which only a project restore can do, and `undoLast` keeps the entry below only when `below.after === entry.before.revision`; (2) both have the label "Keep as fragment" and the page-timed gap was under 900 ms. So every condition of the old fold rule held, and the unit case "the same pushes without discrete still fold into one (today's rule)" shows they would have folded into one step without `discrete`. (To see it fail by hand: remove `discrete: true` from `extract`, run `-g "FX-6 (b)"` alone, and "undo 1" brings both paragraphs back; then put the line back.)
- Redo (for part SC; no code changed, the card says nothing else in the fold rule changes): `redoLast` pushes the redone entry as `{ label, before, after, at }`, without `discrete`. Keep as fragment is unaffected (every push of that label is discrete, and the new entry's own `discrete` stops the fold), but a redone discrete entry no longer stops a later non-discrete entry with the same label from folding into it.

## Fail-first
Unit, `npm test -- src/undo/stack.test.ts` on the untouched `stack.ts` (log `v7/FX-6-logs/unit-failfirst.log`):
```
     × two discrete pushes with the same label, 100 ms apart, leave two entries 47ms
     × a non-discrete push after a discrete one with the same label leaves two 2ms
      Tests  2 failed | 24 passed (26)
```
(The middle case, "the same pushes without discrete still fold into one (today's rule)", passes before and after, as it should.)

E2E, on the untouched product code (log `v7/FX-6-logs/e2e-failfirst.log`):
```
  ✘  1 tests/fragments-panel.spec.ts:238:1 › FX-6 (a): Cmd+Z takes back Keep as fragment whole, once, and Shift+Cmd+Z puts it back (18.9s)
  ✘  2 tests/fragments-panel.spec.ts:254:1 › FX-6 (b): two extractions within a second are two steps, undone and redone one at a time (7.7s)
  1) ... FX-6 (a) ...
    Error: expect(received).toEqual(expected) // deep equality
      Object {
        "paragraphs": Array [
          "Keep this line.",
          "Take this away.",
        ],
    -   "rows": Array [],
    +   "rows": Array [
    +     "Take this away.",
    +   ],
      }
  2) ... FX-6 (b) ...
    Error: not run: the two extractions were not within 900 ms
    Received:   1322
  2 failed
```
(a) fails as the card expects: the text comes back (once) through the editor's own history, and the fragment row stays.

## Specs found
None.

## Checks (Decision 18; commands printed by `plancheck.py --checks FX-6`)
1. TSC `npx tsc -b`: exit 0, no output.
2. RATCHET `npm test -- src/fileSize.test.ts`:
```
 Test Files  1 passed (1)
      Tests  2 passed (2)
```
   `src/App.tsx` 2,295 lines against 2,394; no number raised.
3. UNIT `npm test -- src/undo` (log `v7/FX-6-logs/unit.log`; base 37, plus the 3 new cases):
```
 Test Files  2 passed (2)
      Tests  40 passed (40)
```
   New case titles (run with `-t "FX-6" --reporter verbose`): "discrete entries (FX-6) > two discrete pushes with the same label, 100 ms apart, leave two entries"; "... > the same pushes without discrete still fold into one (today's rule)"; "... > a non-discrete push after a discrete one with the same label leaves two". All three passed. No existing case changed its expectation. (One earlier run of `npm test -- src/undo` timed out the existing property case at 5,356 ms with the load average at 621; it passed on the next run, with nothing changed in between but the product code it does not touch: load, not a regression.)
4. E2E (log `node_modules/.cache/personal-word-beta/v7/FX-6-logs/acceptance-e2e.log`, output folder `v7/FX-6`):
```
  ✓  21 tests/fragments-panel.spec.ts:238:1 › FX-6 (a): Cmd+Z takes back Keep as fragment whole, once, and Shift+Cmd+Z puts it back (7.4s)
  ✓  24 tests/fragments-panel.spec.ts:254:1 › FX-6 (b): two extractions within a second are two steps, undone and redone one at a time (6.1s)
  -  26..29 tests/fragments-panel.spec.ts:299:7 › FP39 screenshots › six fragments closed, one open: docked light / docked dark / floating light / floating dark
  4 skipped
  32 passed (2.0m)
```
   Per file: fragments-panel 9 passed, 4 skipped (BASELINE 7 passed, 4 skipped: plus the 2 new cases; the 4 skipped are the FP39 picture cases BASELINE lists); of2-fragment-title 1 (BASELINE 1); my-undo-steps 2 (2); sb-motion-fragment 4 (4); my-undo 16 (16). Nothing skipped beyond BASELINE.
   Tests type-check (brief) on `tests/fragments-panel.spec.ts`: exit 0, no error.

## Pictures
None: the card names no SHOTS (the change is to what Undo takes back; nothing new is drawn).

## Mac-only check
- Hand-test line (FX-g): in the built app, select a paragraph, click Keep as fragment (the scissors), click back in the text, press Cmd+Z once: the paragraph comes back once and the Fragments list loses the new row. Shift+Cmd+Z: the row is back and the paragraph gone. Then keep two paragraphs one straight after the other (under a second apart) and press Cmd+Z twice: each press brings back one paragraph, newest first, and its row goes; Shift+Cmd+Z twice puts them back one at a time. Also try Edit > Undo from the Mac menu bar after one Keep as fragment (the menu's own Undo item is not in the test browser).
- Chromium only; WebKit was not run (not one of this card's checks).

## Document lines
- docs/user-guide.md (Fragments): "Keep as fragment can be taken back with Cmd+Z: one press puts the words back where they were and removes the fragment. Each Keep as fragment is its own step, however quickly you make the next one."
