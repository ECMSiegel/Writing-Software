# ED-16b -- the "not offered away from a footnote" case of the open-note spec (T754, b7-ed16b) -- CLAIMED

## Verdict: test fault, in `tests/ed-open-note.spec.ts`. No product fault; RP-16 is not involved.
The case pressed Cmd+Shift+P a few milliseconds after Cmd+Up. The browser moved the caret to the start of
the document at once, but the editor (ProseMirror) only takes that move into its own state on the next
`selectionchange` event. In the failing runs that event had not arrived when the palette opened and took
focus; once the editor is blurred, ProseMirror no longer reads the page's caret. So the editor's own caret
stayed at position 16, right after the footnote marker at 15, and `research.openNote`'s `enabled()`
(`markerNextToCaret`: `m.pos + 1 === caret`) was rightly true. A person cannot open the palette within a
few milliseconds of Cmd+Up, so nothing in the app needs changing.

- **RP-16 (`src/editor/useFootnoteNumbers.ts`) is not the cause.** `numberReferences` runs only on a
  transaction; in every failing trace no transaction at all runs between the Cmd+Up key and the palette's
  blur, so that code never runs in the window where the caret is lost. RP-19 (T715) can go ahead in the
  footnote files as far as this card is concerned.
- **Not the RP-17b mechanism** (ProseMirror's 20 ms post-focus timer undoing a key): in every trace the
  page's caret stayed at the start after the key, up to the blur; the key was not undone, it was just not
  read in time.
- **Unknown / inferred:** why the `selectionchange` arrives late in some runs and not others (inferred:
  Chromium dispatches it as a queued task, and right after a click it can trail the key by more than the
  gap to the next chord). Why ED-16 saw the case pass: its record is two runs of the spec (`ED-12-logs/pass3.log`
  "2 passed", `pass4.log` "17 passed" with the footnote specs) -- with this race that is consistent with the
  case having been flaky since it was written (inferred; not shown). The temporary 100 ms-after-the-click
  experiment passed 5 of 5, but it does not change the gap between Cmd+Up and the palette chord, so it is not
  offered as proof of anything.

## Card says / code says (Decision 9)
- Card: the case "fails 3 of 3" alone. Here (step 1, below) it failed 4 of 5 and passed 1 of 5: intermittent,
  not deterministic. Same race either way.

## What changed
- `tests/ed-open-note.spec.ts`, case "away from a footnote number the action is not offered" only: after
  `Meta+ArrowUp`, `expect.poll` waits until the editor's own caret is at the document start
  (`el.editor.state.selection.from === 1`) before the palette chord. A wait on the real condition, no sleep.
  Case 1 is unchanged. `diff` against the pre-card copy (`ED-16b-scratch/ed-open-note.spec.ts.orig`) shows only
  these 4 added lines (3 comment, 1 poll). The temporary probe and experiment tests are gone.
- No product file changed or added.

## Step 1 and fail-first (Decision 10 E2E, `--workers 1 --repeat-each 5`)
Log `node_modules/.cache/personal-word-beta/v6/ED-16b-logs/step1.log`, slot 1, 08:06 to 08:09, load 47 when
queued. The spec carried two temporary extra tests (a logging probe copy of the case, and a 100 ms experiment);
the two original cases were byte-for-byte unchanged.
```
  5 pass  0 fail  the palette's Open note at caret opens the note ... (:22)
  1 pass  4 fail  away from a footnote number the action is not offered (:36)
                  each failure: Expected: 0  Received: 1  (option "Open note at caret" offered)
  probe copy: offered 3 of 5 (runs 1, 3, 4), not offered 2 of 5 (runs 2, 5)
  experiment (100 ms after the click): 5 pass
  16 passed (1.7m), 4 failed
```
Probe traces (ms from probe start; `pm` = editor caret, `dom` = page caret; marker at 15, doc size 17):
```
run 1 (offered):   21.3 FOCUS pm=16 | 21.9 mouseup dom=P:2 | 30.6 keydown ArrowUp(meta) not prevented
                   32.3 keyup ArrowUp pm=16 dom=#text:0   <- page caret moved to the start
                   41.2 keydown p(meta) | 48.4 tr blur | 48.5 BLUR pm=16   <- no selectionchange, no transaction
                   72.0 selchange (focus now in the palette input) ... PALETTE offered=1 pm=16
run 2 (not):       49.6 keyup ArrowUp pm=16 dom=#text:0 | 63.1 selchange | 64.1 tr selSet pm=1
                   89.5 keydown p(meta) | 99.5 BLUR pm=1 ... not offered
runs 3 and 4 (offered) = run 1's pattern; run 5 (not offered) = run 2's (selchange 0.1 ms after keyup).
```

## Checks (final file)
- TSC: `npx tsc -b` exit 0 (`ED-16b-logs/tsc.log`).
- UNIT(src/actions) + GUARDS: `npm test -- src/actions src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`:
  13 files, 100 tests passed (`ED-16b-logs/unit-guards.log`).
- E2E alone, one worker, `--repeat-each 10`: `20 passed (1.0m)`, 0 failed, 0 skipped (both cases x10; `ED-16b-logs/accept-alone.log`, slot 2, 08:13 to 08:14).
- E2E in company, three workers, `tests/ed-open-note.spec.ts tests/footnotes.spec.ts tests/fp-note-peek.spec.ts --repeat-each 3`: `Running 54 tests using 3 workers` ... `54 passed (1.2m)`, 0 failed, 0 skipped (`ED-16b-logs/accept-company.log`, slot 2, 08:15 to 08:16; load 5.5 at 08:13).
- Chicago snapshot test: not run (Decision 20; this card touches no export code).

## Observation for the coordinator (no change proposed)
- Any palette action whose `enabled()` reads the editor's state can trail a native caret key by tens of
  milliseconds (until the next `selectionchange`). Only a script can open the palette that fast; a person
  cannot. Other specs that press a native caret key and then at once ask the app about the caret may carry the
  same race (not surveyed; outside this card).

## Mac-only check
- None new: this card changes a test only. ED-16's line (palette "Open note at caret" next to a number in the
  Mac app opens Research on that note) stands.

## Document lines
None.
