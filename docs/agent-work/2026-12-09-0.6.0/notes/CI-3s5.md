# CI-3s5 -- A picture's node selection lost under both doctored modes (T796, fu3-s5)

Ruling: **items 1 and 2 below are TEST races / a doctoring effect (tests fixed); item 3 is a LIKELY PRODUCT FAULT,
reproduced 8 of 8 under raf:150 but not yet shown undoctored and NOT fixed** (coordinator told, message #3486; T796
handed off at the tool-call limit). No product code changed. CLAIMED, not VERIFIED.
**Item 3 settled by fu3-s5b: not a product fault reachable here (see "Finish (fu3-s5b)").**

## Finish (fu3-s5b, 2026-12-12) -- supersedes "Item 3 found" below and the ruling line above for item 3
Ruling: **item 3 is NOT a product fault reachable here; inferred unreachable by a person.** The lost picture selection
needs a picture selected by the insert while focus was still in the alt text box, and clicked before the insert's
focus came back to the editor; only the late animation frame (raf doctoring) produces that state. No product code changed. No test added (the guard I wrote never failed in any
mode, so it was removed: a test never seen to fail proves nothing). CLAIMED, not VERIFIED.

Evidence (logs `node_modules/.cache/personal-word-beta/v6/CI-3s5-logs/`, all `CI=1 --workers 1 --retries 0 --trace
retain-on-failure` through `tools/ci-timing/run.sh`):
- The realistic route, as a test in `tests/ed-caption-keys.spec.ts` (insert, wait for the editor, click the picture,
  see `ProseMirror-selectednode` and a node selection; move focus out of the editor and check the editor is not
  focused and the picture is still selected; click the picture again; `editorCaughtUp`; the editor's selection is
  the same node selection and the class is there), three ways out of the editor: a click in the sidebar "Search
  project" box, a click in the toolbar "Font size" field, and the Find in project shortcut (Cmd+K).
  - off: `s5b-off1.log` **10 passed** (Search project, Font size x5); `s5b-off3.log` **15 passed** (all three x5).
    25 of 25 undoctored.
  - selection:250: `s5b-sel1.log` **10 passed** (Search project, Font size x5).
  - raf:150: `s5b-raf2.log` **15 passed** (all three x5). Also `s5b-raf1.log` 10 passed.
  So the route a person takes does not reach the faulty state even with the click's selection read 250 ms late.
- The 8-of-8 state, as a temporary test in the SAME raf:150 run (`s5b-raf2.log`): insert, then click the picture at
  once with no wait for the editor's focus: **2 of 5 failed**, each `{"type":"text","anchor":1,"head":1}
  focusedBefore=false` (the editor had no focus at the click, which left a caret at position 1). Fewer than the
  predecessor's 8 of 8 because this variant reads the editor's focus (one extra `evaluate`) before the click, giving
  the late frame more time; the three passes' focus state was not recorded. The ruling does not depend on the rate. The same temporary
  test undoctored (`s5b-off2.log`): **5 passed** -- Playwright's click waits for real frames, so the insert's focus
  frame runs first, as it does for a person (the frame runs before the next paint).
- Why the realistic route heals (inferred from ProseMirror 1.42.6 `prosemirror-view`, not traced): after a blur the
  editor has held focus with the node selection on the page, and on the refocusing click the browser's caret lands
  at the picture, which ProseMirror's `selectionFromDOM` maps back to the picture; in the insert-first state the
  editor never put its selection on the page, the browser puts the focusing caret at the document start, and
  ProseMirror's mouseup (`selectClickedLeaf` -> `updateSelection`) dispatches nothing because the picture is already
  selected, so the late pointer read wins.
- Not tried (untested, inferred unlikely): other ways a picture becomes selected while the editor has no focus
  (a drop from Finder, Undo from the Mac menu bar with focus elsewhere).
- Temporary tests removed by hand: `grep -c "TEMP-CI3S5"` = 0 in both spec files; `tests/ed-caption-keys.spec.ts` is
  byte-identical to the copy run in `s5b-final.log`.
- Both spec files whole, final state, off (`s5b-final.log`): **5 passed (12.1s)**.

Mac-only check: WKWebView was not run and WebKit may place the focusing caret differently. In the real app: insert a
picture, click it, click the sidebar search box (or press Cmd+K), then click the picture again (mouse click and
trackpad tap-to-click) -- it should keep its handles and caption box. And the state that failed doctored: insert a
picture and tap it at once with tap-to-click -- it should stay selected (handles and caption box shown).

Checks: card Acceptance -- item 1 fixed, item 2 fixed (doctoring effect, tests wait on the real condition), item 3
not a member (not reachable undoctored); fixed tests doctored x5 / undoctored x5 in "Checks" below; both files whole
once off (above); temporary code gone. `npx tsc -b`: exit 0.

## Item 3 found (supersedes the "inferred" text in item 3 below)
`diag-raf.log` (raf:150, a temporary test replaying the old flow up to the picture click, `--repeat-each 8`, removed
afterwards): **8 of 8 failed**. Transaction log, try 1 (ms): `141 NodeSelection(21,22)` (insert, editor without
focus) / `203 mousedown IMG` / `203 NodeSelection(21,22) meta focus` / `205 focusin DIV` / `205 mouseup IMG` /
**`216 TextSelection(1,1) meta pointer`** / `299 TextSelection(1,1)`. All 8 tries the same shape (pointer transaction
3 to 15 ms after mouseup). Mechanism: the picture is already node-selected and the editor has no focus; the
mousedown gives the editor focus and the browser puts its caret at the document start; ProseMirror's mouseup sees
the picture already selected and dispatches nothing, so nothing puts the node selection back on the page; the
`selectionchange` read just after mouseup (origin "pointer") replaces the node selection with a caret at position 1.
The doctoring's only part is leaving the editor without focus (the insert's focus frame is late). A person reaches the
same state without it: select a picture, click the sidebar search box or a toolbar input, click the picture again. A
slow human click heals (the caret is read during the press, then mouseup re-selects the picture); a click whose
mousedown and mouseup come together (Playwright; likely trackpad tap-to-click) loses it. My earlier temporary test
(15 of 15 passed) deselected the picture before blurring, so mouseup did dispatch -- it did not cover this state.

**Next steps for whoever takes T796 (none started):**
1. Fail-first, undoctored: a new test (in `tests/ed-caption-keys.spec.ts`, registered) -- insert a picture, wait for
   editor focus, click the picture, see `ProseMirror-selectednode`, click `getByRole("textbox", { name: "Search
   project" })`, `expect(editor).not.toBeFocused()`, click the picture, expect `ProseMirror-selectednode` and the
   editor's own selection a NodeSelection. Run it `off` (as GitHub) and see it fail; if it passes undoctored, the fault
   needs the late frame and the ruling becomes "test race" (say so).
2. If it fails: product paths via `files add` (likely `src/editor/media.ts`, the picture node view, e.g. a mousedown
   on the picture while the editor has no focus that focuses the view and re-dispatches the node selection, or
   re-putting the selection on the page after the focusing click), fix, show the new test passing off and raf:150 x5,
   run `npm test` for `src/editor/media.test.ts`, and tell agent-02f4 (the built app is then out of date).
3. Re-run both files whole once off.

State of registered paths: `tests/ed-caption-keys.spec.ts` and `tests/my-read-contents.spec.ts` hold the finished
test fixes below (`grep -c TEMP-CI3S5` = 0 in both); this notes file. Scratch: `v6/CI-3s5-scratch/` (unit probe,
unzipped trace). Final undoctored run of the files as they now stand (`final-off.log`, `CI=1 --workers 1 --retries
0`): **5 passed (13.3s)**.

## What happens, in plain words
Three separate things, not one:

1. **`my-read-contents.spec.ts:63`, both variants, under selection lag (the runner's class).** The test clicks the
   editor and presses `Control+End`. With the click's `selectionchange` late, ProseMirror's 20 ms focus timer puts its
   own caret (position 1, the start of "First words.") back on the page and the click's caret is lost (CI-2a's
   mechanism). `Control+End` moves nothing in a Mac browser (the probe saw the page caret stay at `#text:0`), so the
   picture goes in at the START of the paragraph. There Tiptap puts the picture above the paragraph and leaves a text
   caret after it (`tr O(2,2)`, not a node selection), so the caption box (shown only on a selected picture) stays
   hidden. Error contexts agree: `figure` then `paragraph: First words.` (CI-3r alone-sel-15/250, sweep-sel-250 and
   this card's `s5-sel`).
2. **Both tests under raf:150: the picture is replaced by typed text.** `handleCommitImage` (src/Writer.tsx) runs
   `editor.chain().focus().insertImage(...)`; Tiptap's `focus()` gives the editor focus on the next animation frame.
   With every frame 150 ms late, that focus lands after the test has clicked the picture, pressed Enter (caption box
   focused) and begun typing: focus is pulled back to the editor while the picture is node-selected, and the rest of
   the typing replaces the picture. Error contexts: `ed-caption-keys` editor = "Before the picture." / "Figure 1" (or
   "1") / empty paragraph, figure gone, failing at the old line 81 (Escape step) -- this card's `s5-raf`, 2 of 2;
   `my-read-contents` = "First words." / "a captioned image", then the 90 s timeout at `caption.press("Enter")` on a
   caption box that no longer exists (CI-3r alone-raf-150 x4, sweep-raf-150). A real browser runs that frame before the
   next paint, and Playwright's own click waits for real frames first (actionability "stable"), so a person or a test
   cannot reach the caption box before it: a doctoring effect. The tests now wait for the real condition (the editor
   has focus) anyway, which makes them correct under both.
3. **`ed-caption-keys.spec.ts:50` at line 72 under raf:150 (CI-3r's alone and sweep runs; the card's named symptom).**
   CI-3r's trace (`CI-3r-out-alone-raf-raf-150/.../trace.zip`, unzipped in `v6/CI-3s5-scratch/tr-alone-raf/`): the
   figure has `ProseMirror-selectednode` in the snapshots at 4649, 4652 and 4691 ms (the click's start), and at 4702
   and 4708 ms (after the click) it is plain `doc-image` while a paragraph has `current-line` -- the click ended with
   a text caret. The click came 51 ms after the alt text's Enter, before the late focus frame (item 2), so the click
   itself gave the editor focus. **Mechanism inferred, not found:** my two probe runs under raf:150 did not hit line 72
   (both reached the Escape step and failed as in item 2). Most likely: the browser's caret from the focusing mousedown
   was read after ProseMirror's mouseup had selected the picture (the CI-2a order inversion). Checked directly with a
   temporary test (below): a click on a picture in an editor WITHOUT focus selected it 15 of 15 times, under raf:150,
   selection:250 and undoctored. The fixed test clicks only after the editor has focus, as a person would.

Card says / evidence says: the card has both tests failing under both modes. On disk, `ed-caption-keys` failures exist
only in raf folders (`CI-3r-out-alone-raf-raf-150`, `CI-3r-out-sweep-raf-150`, this card's `s5-raf`); it passed under
selection:250 in this card's probe run. `my-read-contents` fails under both (selection: item 1; raf: item 2).

## Evidence (logs `node_modules/.cache/personal-word-beta/v6/CI-3s5-logs/`)
- `probe-sel2.log` (selection:250, temporary probe in the two spec files logging transactions, focus, clicks and
  delivered `selectionchange`): `ed-caption-keys` passed; `my-read-contents` paged + continuous failed at the caption
  box (`Received: hidden`), insert transaction `O(2,2)` (text selection), page caret `#text:0` before and after
  `Control+End`.
- `probe-raf.log` (raf:150, `ed-caption-keys` `--repeat-each 2`): 2 of 2 failed at the old line 81 (`element(s) not
  found` for the figure); log: insert `R(21,22)` (node selection) at 610 ms, `focusout` of the alt box, no editor focus
  until the test's own mousedown on the picture at 683 ms. (My `-g` there matched no `my-read-contents` test, so that
  file's raf evidence is CI-3r's error contexts above.)
- Unit probe, no browser and no timing (`v6/CI-3s5-scratch/insertAt.test.ts`, own vitest config, not in `src/`):
  insert at the paragraph's start `Text(2,2)` picture above the paragraph; middle `Text(9,9)` paragraph split; end
  `Node(14,15)` picture selected.

## What changed (tests only)
- `tests/ed-caption-keys.spec.ts`: after the insert, `editorCaughtUp(editor)` (the editor has focus and has read the
  page's selection) before clicking the picture; at the last step, after clicking the first paragraph,
  `editorCaughtUp(editor)` and an assertion that the editor's own caret is in a paragraph before Enter (with the click
  read late, Enter would act on the still-selected picture and open its caption box). The `End` press is gone: on a
  Mac it is a scroll command (CI-2a) and moved nothing.
- `tests/my-read-contents.spec.ts` (`typeCaptionedImage`): click, `editorCaughtUp`, `Meta+ArrowDown` (the Mac key for
  the end of the document; `Control+End` moved nothing), `editorCaughtUp`, `expect.poll` until the editor's own caret
  is at the end of the document; after the insert, `await expect(editor).toBeFocused()` before touching the caption.
- No blind wait, no raised timeout, nothing skipped. Temporary probe and diagnostic test removed by hand:
  `grep -c "TEMP-CI3S5"` on both files = 0 and 0.

## Fail-first
CI-3r's doctored alone-runs are the fail-first (shared paragraph): `my-read-contents:63` 4/4 at selection:15 and
selection:250, 4/4 at raf:150; `ed-caption-keys:50` 2/2 at raf:150. Reproduced again on this card before the fix:
`probe-sel2.log` (my-read-contents 2 of 2 failed, caption box hidden) and `probe-raf.log` (ed-caption-keys 2 of 2
failed, figure replaced by typed text).

## Checks (as GitHub: `CI=1 --workers 1 --retries 0 --trace retain-on-failure`, through `tools/ci-timing/run.sh`)
Both whole files, `--repeat-each 5` (the two files had 6 tests then: the 5 real ones plus the temporary diagnostic
test "a click on a picture in an editor without focus selects it", removed afterwards):
- raf:150 (`fix-raf.log`): **30 passed (1.2m)**
- selection:250 (`fix-selection.log`): **30 passed (1.2m)**
- off (`fix-off.log`): **30 passed (1.1m)**
The diagnostic test was appended at the end of `ed-caption-keys.spec.ts` and touched nothing in the real tests, which
are byte-identical between those runs and the files now.

## For the coordinator (message #3476)
Product behaviour with no timing: Insert image with the caret at the start or middle of a paragraph leaves a text
caret, so the new picture is not selected and its caption box stays hidden until the picture is clicked; only at the
end of a paragraph is the new picture selected. Not a lost selection and not a stuck state (one click shows the box),
so I ruled it not a fault. Making every new picture selected is a small change in `src/editor/media.ts`
(`insertImage`), but then typing straight after an insert would replace the picture (as it already does at a
paragraph end): an owner call.

## Mac-only check
WKWebView was not run. On the Mac app: insert a picture at the end of a paragraph, then at once click the picture
and type a caption -- the picture stays and the caption takes the text; click a picture after clicking the sidebar
search box (editor without focus), including with trackpad tap-to-click -- the picture shows its handles and caption
box.

## Document lines
None (tests only; the insert-position behaviour above waits for the coordinator).
