# RP-17b -- the RP-17 arrow-key spec passes every time (T750), worker b4-rp17b

## Verdict
**Two test faults, no product fault.** (1) The spec pressed its first Up/Down about 20 ms after the editor took focus. ProseMirror's own
focus handler (`node_modules/prosemirror-view/dist/index.js`, `handlers.focus`) sets a 20 ms timer that, if the
DOM selection differs from the one ProseMirror last read, writes the editor's selection back into the DOM. When
the key's native caret move landed before that timer ran (and before the `selectionchange` for the move was
read), the timer undid the move: the key was lost. Nothing in `src/editor/pageKeys.ts` or
`src/editor/pagination.ts` is involved (the key was not handled by the plugin, no transaction ran in between),
and the column memory is not involved, so "Stop and ask" does not apply. (2) The click case read the caret before ProseMirror had read the click (section "Second cause"). No product file was changed or added.

## What changed
- `tests/rp-keys.spec.ts` only:
  - `start()`: the editor takes focus (`editor.commands.focus()`, then waits until `view.hasFocus()`) before the
    content is set. Every later wait in `start()` and `layout()` is a timer set after ProseMirror's 20 ms one, so
    by the time a test places its caret and presses a key, the post-focus check has run. Placing the caret then
    fires no new focus event (Tiptap's `focus()` returns at once when the view already has focus).
  - `startCaret()`: asserts the editor still holds focus before the caret is placed, so if a later change ever
    makes `select` focus the editor again, the spec fails at once ("the editor kept focus") instead of flaking.
  - "a click or Left/Right forgets the column": after the click on "Sh short", `expect.poll` waits until the
    editor's caret is at the start of "Sh short" (offset 0 or 1; before the click it is at the line's end, offset 8)
    before the click's x is read and Down is pressed. Second cause, found by the first acceptance run (below).
  - No sleep was added or lengthened. The temporary probe and experiment tests used for the diagnosis are gone
    (the final file is the pre-card file plus the lines above; `diff` against the pre-card copy shows only them).

## Failures seen before this card (old logs)
| Log | Case | Line | Received |
|---|---|---|---|
| `w1-mid2-logs/e2e.log` (full suite, 3 workers) | Down keeps its column (plain) | :168 | 0 (caret did not move) |
| `w1-mid2-logs/rerun.log` (file alone, 1 worker, x3) | a selection set by the page forgets the column | :246 | still in "Nx" after ArrowUp |
| `w1-mid3-logs/e2e.log` (full suite) | Shift+Down keeps the column | :195 | 272.125 (head left on "Sh short") |
| `RP-9-logs/keys-before.log` | a click or Left/Right forgets the column | :209 | 272.125 (first Down lost) |

Every one is the same event: the first vertical key after `startCaret` (the editor's first focus in that test)
left the selection where it was. 272.125 px is the distance from column 45 of "Lg" to the end of "Sh short", so
in both 272.125 cases exactly one Down was lost.

## Step 1 and fail-first: reproduction with a logging probe
Log `node_modules/.cache/personal-word-beta/v6/RP-17b-logs/step1.log`. Decision 10's E2E command with
`tests/rp-keys.spec.ts --repeat-each 10` (config workers, 3), slot 1, 20:14 to 20:52. Load (`uptime`): 320.98 when
queued, 681 during the build, 252 to 554 during the tests (other workers on the other slot).
The spec carried a temporary probe (logging only, no waits changed: focus/blur on the editor, keydown in capture
and bubble with `defaultPrevented`, keyup, `selectionchange`, every transaction with its meta keys, the editor
and DOM selection at each, and which blocks flank each page spacer) and two temporary experiment tests.

Result: `10 failed, 180 passed (20.5m)` over 190 tests: 2 failures in the spec's own 170 cases, 8 in the
experiment (below). Per case:
```
 10 pass  0 fail  RP-13 (a) (b) (c) (d) (e) (g)            (each)
 10 pass  0 fail  RP-17: Down keeps its column (plain, quote, list), Up, Shift+Down, click or Left/Right,
                  Alt held, typed character, Enter, Backspace removing a break   (each)
  8 pass  2 fail  RP-17: a selection set by the page forgets the column   (both at :246, received "Nx alpha ...")
```
The two failures, from the probe (ms are `performance.now()`):
```
17782 FOCUS head 200 dom @0
17784 tr -   head 200 dom Nx@45                      (select: caret at Nx, 45)
17803 keydown ArrowUp head 200 dom Nx@45 active editor gaps Lg|Sh
17806 keydown-bubble ArrowUp prevented false         (no handler took the key: native move)
17807 keyup ArrowUp head 200 dom Sh@8                (the browser moved the caret to "Sh short")
17820 selectionchange head 200 dom Nx@45             (moved back, with no transaction in between)

16414 FOCUS ... 16435 keydown ArrowUp (21 ms after focus) ... 16439 keyup dom Sh@8 ... 16440 selectionchange dom Nx@45
```
Both keys arrived 21 ms after the focus event; the gap layout was the expected one (`gaps Lg|Sh`), focus was on
the editor, the key was not prevented, and the DOM caret went back with no transaction: only ProseMirror's
post-focus timer writes the selection without a transaction at that moment. The passing traces show the same
keydown followed by a transaction `sel` moving the editor's head to the new line.

Controlled experiment (temporary tests, same layout as the Down test, first Down after placing the caret, the
page kept busy for 100 ms while the key is queued so the 20 ms timer falls due first):
```
  2 pass  8 fail  editor focused by placing the caret (as the spec did)   -> Down lost 8 of 10
 10 pass  0 fail  editor focused long before (as the fix does)            -> Down lost 0 of 10
```

## Second cause: the click case read the caret before the click reached the editor (test fault)
The first acceptance run (focus fix only; `RP-17b-logs/accept1-stopped.log`, one worker, `--repeat-each 20`,
load 132 when queued, 6 to 13 while it ran) failed once in 99:
```
✘ RP-17: a click or Left/Right forgets the column (repeat 3)   :229  Expected: < 40  Received: 49.34375
98 passed (21.0m)   -- then stopped by me to apply the fix (240 did not run)
```
ProseMirror does not read a plain click's caret in the click: `LeftMouseDown.up` only marks the origin
("pointer") and the caret is read on the `selectionchange` that follows (`prosemirror-view` dist, `up(event)`).
The spec read `clickX` straight after `sh.click(...)` and pressed Down with no wait. 49.34 px is about the width of
the 8 characters of "Sh short" (inferred, not measured): consistent with one of the two reads (the `clickX` read
or the column the Down key started from) still seeing the caret at the line's end, where it sat before the click. Which of the two
was early is not established; both are the same unsettled click, and the wait on the editor's caret covers both.
RP-17's own repair run saw the same number (`RP-17-logs/repair1.log`, 49.34375) from a different, since-fixed cause.
A person cannot press a key in the few milliseconds between a mouse-up and its `selectionchange`: not a product fault.

## Checks (final file, both fixes in; logs under `node_modules/.cache/personal-word-beta/v6/RP-17b-logs/`)
- TSC: `npx tsc -b` exit 0 (`tsc2.log`, run after the last spec edit).
- E2E alone, one worker: `tests/rp-keys.spec.ts --repeat-each 20 --workers 1` (`accept1.log`, slot 2, 21:29 to 22:38):
  `340 passed (1.2h)`, 0 failed, 0 skipped. Load (`uptime`) 4.67 at the start, 2.03 at the end.
- E2E three workers: `tests/rp-keys.spec.ts tests/rp-lists.spec.ts tests/rp-quotes.spec.ts --repeat-each 5 --workers 3`
  (`accept2.log`, slot 2, 22:39 to 22:53): `1 failed, 254 passed (14.3m)`. rp-keys 85 of 85 passed, rp-quotes 75 of
  75, rp-lists 94 of 95. The one failure is not rp-keys: `rp-lists.spec.ts:223` (f) "Right Arrow crosses the
  break ... Left Arrow comes back", repeat 4, `:233 Expected: 901 Received: 897` (a case BATCH-FACTS lists as
  failing when the Mac is busy). Load 7.83 at the start, 3.87 at the end.
- UNIT(`src/editor/pageKeys.test.ts`) + GUARDS, after the last spec edit (`guards2.log`): 4 files, 51 passed.
- The two experiment tests and the probe are gone: `grep -c "PROBE\|__rp" tests/rp-keys.spec.ts` gives 0.
- Not run: the full browser suite (not on the card).

## For the coordinator: rp-lists (f) is probably the same lost first key
`rp-lists.spec.ts:223` (f) failed above with the caret 4 positions short of where Right Arrow should put it, after
a 5 s poll: the native move never reached the editor. That is the pattern of the first cause (a native arrow key
pressed soon after the editor takes focus, undone by ProseMirror's post-focus timer). Inferred, not traced: I did
not probe rp-lists, and `tests/rp-lists.spec.ts` is not mine. If it is the same, the same change there (focus the
editor before the caret is placed) would fix it.

## Mac-only check
- None new: this card changes a test only. RP-17's own Mac-only lines stand.

## Observation for the coordinator (not changed; outside this card's files)
- The same ProseMirror timer can in principle drop a real key: if the app's main thread is blocked for longer
  than the time between a click that focuses the editor and the next arrow key, the key and the overdue timer
  are handled in the order key first, timer second, and the caret move is undone. A person cannot press a key
  within 20 ms of a click, so this needs a stall of the whole page at that moment. It lives in
  `prosemirror-view`, not in `pageKeys.ts` or `pagination.ts`; no fix proposed.

## Document lines
None.
