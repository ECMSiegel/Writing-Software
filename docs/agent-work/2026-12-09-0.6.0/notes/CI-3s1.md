# CI-3s1 -- Editor selection lag, sweep part 1 (T792, fu3-s1)

State: in review. Tests only; no product code changed. CLAIMED, not VERIFIED.

## The class, in one line
ProseMirror reads a selection made on the page (a click, arrow keys, `selectText`) only on the `selectionchange` that
follows, only while it has focus, and on focus it sets a 20 ms timer that puts its own (old) selection back on the
page. A test that acts (a key, the palette, a toolbar click) before that read acts on the old caret. Fix pattern
(CI-3b's `editorCaughtUp` from `tests/editor-sync.ts`, unchanged): focus the editor, `editorCaughtUp`, set the
selection, `editorCaughtUp`, assert the editor's own selection where it is cheap, act.

## Sorting (every listed test)
| test | verdict | what changed |
|---|---|---|
| `ed-doc-ends.spec.ts:60` and `:72` (now :64, :76) | FIXED (member; fails at 250 and 15 ms alone) | `openLongDocument`: `editor.focus()` + `editorCaughtUp` before the click on P30. The click used to give focus AND the caret; the 20 ms focus timer put the old caret back over it, so `caretSettledIn` (already a poll of page AND editor) timed out. The second click at old :78 happens with focus already in the editor and its `caretSettledIn` poll covers it; unchanged. |
| `ed-open-note.spec.ts:36` (now :37) | FIXED (member; 250 and 15 ms) | `editor.focus()` + `editorCaughtUp` before `editor.click()`: the focus timer put the click's caret (16) back over Meta+ArrowUp's. The existing poll `selection.from === 1` stays as the second wait. |
| `ed-redo.spec.ts:257` case (g) (now :258) | FIXED (member by message: "xOpening words." = typed at the old caret) | `editor.focus()` + `editorCaughtUp`, the click, `End` (kept: a scroll on a Mac, CI-2a; it moves to the line end elsewhere), `editorCaughtUp`, then type. |
| `command-palette.spec.ts:183` (`caretMidText`, now :174; tests :190 and :199) | FIXED (member by message: "hello worldX" = the palette took focus before the editor read the arrows) | in the shared `caretMidText`: focus + `editorCaughtUp` first, `editorCaughtUp` after the three ArrowLefts, assert the editor's caret is 9 ("hello wo|rld"), then the palette. Covers the sibling test :199 (same helper). |
| `my-keys-writer.spec.ts:4` (unproven) | MEMBER, FIXED | Same shape as the runner-proven `my-toolbar:8` (`selectText`, then a key acting on the editor's selection). Read: `selectText` on an unfocused editor gives focus and selects in one step; if the `selectionchange` is read after the focus timer, the selection is lost for good; if read after Meta+b, the key toggles a stored mark. Neither needs more lag than the runner showed (keys 3-14 ms after a click, CI-2a). Fix: focus + `editorCaughtUp`, `selectText`, `editorCaughtUp`, assert the editor's selection is not empty, keys. |
| `writing-aids.spec.ts:23` (unproven; now :24) | MEMBER, FIXED | Not a focus-timer artefact: focus came long before (fill, End, Enter, typing, a 250 ms wait), so no focus timer is pending at ArrowUp. Its poll read the PAGE selection, which moves at once; the Focus mode click then took focus before the editor read it, and the dimming was computed from the editor's stale caret (paragraph 2, the sweep's message). Needs only lag longer than the test's next steps, the runner's shape (hs11:81). Fix: the page poll replaced by `editorCaughtUp` + assert the editor's own head is in paragraph 0. |
| `my-split-merge.spec.ts:61` (unproven) | MEMBER, FIXED | `splitAtMiddle` (used by all three tests of the file): fill, four ArrowLeft, then two animation frames (`settle`) and the palette. Two frames are a fixed wait in disguise: a `selectionchange` read later than that is never read (the palette takes focus), and the split lands at the old caret (the sweep's "new section text ''"). Fix: `editorCaughtUp` after fill (the fill's focus timer passes), the arrows, `editorCaughtUp`, assert the caret is at 7 ("Alpha |beta"); `settle` removed (it had no other user). |

None was ruled "not a member"; no product fault found.

## Fail-first
The card's shared paragraph: CI-3r's doctored alone-runs on the clone of `37086b5` are the fail-first for these
tests (`notes/CI-3r.md`, "Selection sweep": ed-doc-ends:60/:72 and ed-open-note:36 failed 2/2 at 250 and 2/2 at
15 ms; my-keys-writer:4, my-split-merge:61, writing-aids:23 2/2 at 250; command-palette:183 and ed-redo:257 (g)
failed in the sweep with the lag's message). Each passed undoctored alone there (46/46).

## Checks (logs `node_modules/.cache/personal-word-beta/v6/CI-3s1-logs/`, each read in full)
All through `tools/ci-timing/run.sh` (its own slot; `CI=1 --retries 0 --trace retain-on-failure`), `--workers 1`.
The 11 tests run: ed-doc-ends :64 :76, ed-open-note :37, ed-redo :258, command-palette :190 :199, my-keys-writer :5,
writing-aids :24, my-split-merge :49 :61 :70 (all three split-merge tests use the changed `splitAtMiddle`).
- Doctored `selection:250`, `--repeat-each 5` (`doctored.log`; "inject.py: dist/index.html doctored with
  CI_TIMING=selection:250"): **55 passed (2.2m)**, exit 0.
- Undoctored as GitHub (`off`), `--repeat-each 5` (`off.log`): **55 passed (1.9m)**, exit 0.
- The seven touched files whole, once, undoctored (`whole.log`): **47 passed, 4 skipped (1.7m)**, exit 0. The 4
  skips are command-palette's opt-in screenshot tests (`test.skip(!SHOTS, ...)` at :242, unchanged), not mine.
- No temporary hooks were used (the harness injects into the built page only); `git diff tests/` adds no skip, no
  `waitForTimeout`, no raised timeout. `tests/editor-sync.ts` not edited.
- `tsc` does not cover `tests/`: running the files is the check.

## Left as it was (mention only)
- `writing-aids.spec.ts:33` keeps its older `page.waitForTimeout(250)` (ProseMirror's "selection reset to the doc
  start within 200 ms of focus" rule); it is outside this race and was not mine to change.
- `ed-open-note.spec.ts:22` (Meta+ArrowDown then the palette) has the same shape but was not in the sweep and was
  not touched.

## Mac-only check
None (tests only).

## Document lines
None.
