# CI-3s2 -- Editor selection lag, sweep part 2 (T793, fu3-b2)

Verdict: all eight listed locations are TEST races of the CI-3b class (the test acts before the editor has read the
page's selection); `hs11-font-focus.spec.ts:103` (now :108) tolerates the race and is left unchanged. No product code
changed. CLAIMED, not VERIFIED.

Each fix uses `editorCaughtUp(editor)` from `tests/editor-sync.ts` (CI-3b, T789, approved) in its documented order:
give the editor focus -> `editorCaughtUp` -> set the selection (click or `selectWord`) -> `editorCaughtUp` -> act. Each
file gains one import line, so every test below it moved down one line (new line numbers in brackets).

## Per test (CI-3r's selection:250 sweep message in quotes)
- `tests/my-tables.spec.ts:295` [:296] "table texts changed: the paste landed at the old caret". The test clicks the
  first `th` of the second table and at once does a real paste; the paste goes where the editor's selection is, which
  is the old caret until the click's `selectionchange` is read. Fixed: `editor.focus()`, helper, click the `th`,
  helper, paste.
- `tests/w9-fonts.spec.ts:74` [:75] "Trebuchet MS option still listed after `editor.click()`". The font menu adds the
  font at the editor's selection to its list (`withCurrent(...)`, `src/toolbar/groups/font.tsx:35-40`); the reopened
  section's old caret sits in the "Trebuchet specimen" text, so until the click is read the menu still offers
  Trebuchet. Fixed at the second editor click (line ~186): focus, helper, click, helper, then the menu. The first
  editor click (~115) is followed by choosing Trebuchet and typing, which does not depend on where the caret is: left.
- `tests/my-images.spec.ts:192` [:193] "page selection '' expected '.'". After the caption box, the test clicks the
  first paragraph and presses End (a scroll on a Mac, CI-2a) and Shift+ArrowLeft. Until the click is read the editor
  still holds the picture as its selection, so Shift+ArrowLeft goes to the picture's resize key instead of
  selecting the full stop. Fixed: focus, helper, click, helper, keys.
- `tests/assets.spec.ts:161` [:162] "3 `th`, expected 0" at Toggle header row. The click into the first `td` is what
  the table commands act on; on the old caret (in the header row after the insert: inferred from the message, no trace) the toggle acts on the wrong row. Fixed: focus,
  helper, click, helper, then the Table controls.
- `tests/assets.spec.ts:219` [:225] "cell 'Alpha', expected 'Alpha Plus'". After the reload the test clicks a cell and
  types " Plus"; the typing went to the old caret. Fixed: focus, helper, click, helper, type.
- `tests/my-format.spec.ts:65` and `:95` [:66, :100], both schemes (4 tests), UNPROVEN group (failed only at
  selection:250, 0 of 4 at 15). Decided by reading the code: a MEMBER, not a focus-timer artefact. The editor already
  has focus (`editor.fill` in `start()`, then `editor.click()`), so ProseMirror's post-focus timer is not involved
  when `selectWord` sets the page selection with `addRange`; the next step clicks a toolbar button, and if the
  `selectionchange` has not been read by then the colour or highlight goes to the old caret (the sweep message:
  "span on 'quick' not found"). It fails only above 15 ms, likely (inferred, not measured) because Playwright's own click takes longer than 15 ms
  here, so a 15 ms hold is read in time; on a slower runner the margin is the runner's lag, as for
  my-toolbar:8. Fixed: helper after the click, `selectWord`, helper.
- `tests/hs11-font-focus.spec.ts:103` [:108] (Space x3, two tests): CONFIRMED tolerant, left unchanged. After the
  Shift+ArrowLeft keys the test focuses the size button (the editor blurs, so a pending `selectionchange` is dropped,
  as in CI-3b) and presses Space three times. Its assertions are: text still "Alpha Beta" (true either way), size box
  `before + 3*delta` (the box shows the size at the editor's selection; a stored mark at a stale caret steps the same),
  and focus on the button. None depends on which text got the size. It passed 5 of 5 per test under selection:250
  below. (Making it check that "Beta" itself grew would be a stronger test, not a fix: not done, not asked.)

## Fail-first
Per the batch's shared paragraph, CI-3r's doctored alone-runs on the clone of `37086b5` are the fail-first
(`notes/CI-3r.md`, "Selection sweep -- selection:250"; logs `v6/CI-3r-logs/alone-sel-selection-250.log`,
`alone-sel-selection-15.log`, `alone-sel-off.log`): failures out of runs [selection:250 / selection:15]:
my-tables:295 2/2, 2/2; w9-fonts:74 2/2, 1/2; my-images:192 1/2, 1/2; assets:161 1/2, 0/2; assets:219 0/2, 1/2;
my-format:65 and :95 4/4, 0/4; every one passed undoctored alone.

## Checks
All through `docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/run.sh` (it takes a slot; `CI=1 --retries 0 --trace
retain-on-failure`), `--workers 1`. Logs `node_modules/.cache/personal-word-beta/v6/CI-3s2-logs/`.
Locations: `tests/my-tables.spec.ts:296 tests/w9-fonts.spec.ts:75 tests/my-images.spec.ts:193 tests/assets.spec.ts:162
tests/assets.spec.ts:225 tests/my-format.spec.ts:66 tests/my-format.spec.ts:100 tests/hs11-font-focus.spec.ts:108`
(11 tests).
- Doctored, selection:250, `--repeat-each 5` (`sel250.log`; `inject.py: dist/index.html doctored with
  CI_TIMING=selection:250` in the log): **55 passed (3.1m)**.
- Undoctored (`run.sh off`), `--repeat-each 5` (`off.log`): **55 passed (2.9m)**.
- Each touched file once whole, undoctored (`whole.log`; the six files): **57 passed (2.1m)**, nothing failed, flaky or skipped.
- TSC: `npx tsc -b` exit 0 (`tests/` is outside `tsc -b`; running the files is their check).

## Mac-only check
None (tests only).

## Document lines
None.
