# RP-17c notes (T753, b5-rp11) -- the list arrow-key spec waits for the editor's focus like RP-17b's fix
CLAIMED, not VERIFIED. Chromium only.

## Verdict
**Same test fault as RP-17b, shown in a controlled experiment; not seen failing by itself in this card's runs.** `tests/rp-lists.spec.ts` case (f) pressed Right Arrow one frame after `selectRange` focused the editor, inside ProseMirror's 20 ms post-focus window. No product file changed. The only native arrow keys in `rp-lists.spec.ts` are the two in (f); the other keys there (Backspace, Delete, Cmd+X/Z, typing) are not caret moves and RP-17b did not find them lost, so they are untouched.

## What changed
- `tests/rp-lists.spec.ts` only, case (f), +7 lines: before `selectRange`, the editor takes focus (`editor.commands.focus()`), the spec waits until `view.hasFocus()` (poll) and runs `settle` (two frames and a 300 ms timer, set after ProseMirror's 20 ms one); after `selectRange` it asserts the editor still has focus ("the editor kept focus") before pressing the key. No sleep added. `git diff --stat` for the file: 7 insertions.

## Step 1: reproduction (Decision 6) -- logs in `node_modules/.cache/personal-word-beta/v6/RP-17c-logs/`
- Run 1, untouched spec (`repro1.log`): Decision 10's E2E command with `tests/rp-lists.spec.ts tests/rp-keys.spec.ts tests/rp-quotes.spec.ts --repeat-each 5 --workers 3`, slot 1: `4 failed, 251 passed (16.4m)` of 255. Per case: rp-lists (f): 5 of 5 passed; rp-keys: every case passed; rp-quotes: every case passed. The four failures are all rp-lists (h) (keystroke budget): median 25.2, 28.1, 25.7 ms against 25 and p95 54.3 ms against 50. Not a focus matter.
- (f) did not fail by itself in run 1 (0 of 5), nor in the acceptance run below (0 of 5): so 0 of 10 natural runs here; RP-17b's one failure (1 of 95 rp-lists runs) is the only natural sighting. I did not run a third unfixed run: the experiment below answers the card's question directly.
- Controlled experiment (`exp1.log`, temporary tests in the spec, since removed; same layout as (f), 1 worker, 10 repeats each): after `selectRange` the page is kept busy for 100 ms so the Right Arrow is queued behind it and ProseMirror's 20 ms timer falls due first (the same device RP-17b used).
  ```
   0 pass  10 fail  editor focused by placing the caret (as (f) did): the caret never reaches the next item (3 s poll)
  10 pass   0 fail  editor focused long before (as the fix does)
  ```
  So the key does fail when it arrives inside the post-focus window, and the fix removes the window. The cause in a natural failure is inferred (RP-17b's trace shows the same signature for rp-keys); not traced for (f) itself.

## Step 2 and checks
- TSC: `npx tsc -b` exit 0 (`tsc.log`). GUARDS (`layoutPrimitives nativeControls testEvidence productName`): 4 files, 36 passed.
- Acceptance run, same command with the fix (`accept1.log`, slot 1, 3 workers, `--repeat-each 5`): `2 failed, 253 passed (15.7m)`. rp-keys 85 of 85 and rp-quotes 75 of 75 passed; rp-lists (f) 5 of 5 passed; the two failures are rp-lists (h): p95 51.2 ms against 50 and median 26.4 ms against 25.
- **Acceptance "0 failures in rp-lists" is not met, because of (h), not (f).** (h) is on BATCH-FACTS's busy-Mac list. It is a keystroke-budget test, not a key-focus one. Alone, one worker, `--repeat-each 5` (`h-alone.log`): `1 failed, 4 passed`; the failure is 51.4 ms against the 50 ms p95 budget, so it misses by 1 to 4 ms even on a quieter Mac (the machine was still busy: other agents were running). That looks like a budget with no margin on this Mac rather than a test fault; whether the product or the budget should move is for the coordinator. I did not change (h).

## Mac-only check
- None new: a test only.

## Document lines
None.
