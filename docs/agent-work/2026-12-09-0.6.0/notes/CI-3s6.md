# CI-3s6 -- More reopened before the Escapes closed it, plus items (a) to (e) (T797, fu3-s6)

No product code changed. CLAIMED, not VERIFIED. Temporary probe and hook removed by hand:
`grep -nE "TEMP|CI3S6|holdFrames|__ci3s6" tests/hs11-font-focus.spec.ts tests/my-toolbar-more.spec.ts` prints nothing
(exit 1). Logs: `node_modules/.cache/personal-word-beta/v6/CI-3s6-logs/`; unzipped traces: `v6/CI-3s6-scratch/`.

## Item (a) -- hs11:82 under selection:250: not a helper weakness; writer = ProseMirror's post-focus timer; trigger not identified
- Failing trace (`CI-3r-out-final-sel-all/hs11-...`): key 4 returned at 148007, so every held `selectionchange`
  was due by about 148260; the helper's selection poll passed on its first try at 148333-148344 and line 89 read
  "eta" at 148350. The page's own `getSelection()` was "eta": no check that compares page and editor could see it.
- Probe (a temporary test in hs11, removed): logged every `view.dispatch`, keydown (`defaultPrevented`), delivered
  `selectionchange`, and every `Selection.prototype` call that changed the page's selection text, with a stack.
  Runs: selection:250 quiet x10, selection:12 x15, selection:30 x15, selection:250 with 3 workers x30 and x45.
  **Reproduced once** (`probe4-loaded.log`, repeat 26 of 30, result "a"): after the third Shift+ArrowLeft
  (page "eta", editor still the caret: no key's `selectionchange` delivered yet) a `Selection.collapse` wrote the
  editor's own older caret over the page's "eta". Stack, mapped in the built bundle: ProseMirror's focus handler's
  20 ms timer (`handlers.focus` -> `setTimeout(..., 20)` -> `selectionToDOM` -> `docView.setSelection` ->
  `collapse`; `editor-*.js` 10:20068, 7:20823, 7:582). No `view.dispatch` came before it; no ArrowLeft was
  `defaultPrevented`. ProseMirror put its own selection back because the keys' selection had not been read (held
  250 ms). Two readings, neither confirmed (probe5, the only run with focus tracing, did not reproduce): (1) a second
  focus event reached the editor mid-keys; (2) the opening click's own 20 ms post-focus timer ran late under load,
  after the first keys. The original "eta" is the same collapse after key 1 (key 2 took 129 ms in that trace).
- Ruling: **not a helper weakness** (the helper compares the page with the editor; here the page itself was
  rewritten, and the test's own assertion caught it). Under reading (2) the test is a member: it selected before
  calling the helper, while the helper's order of use is focus, helper, select, helper. So hs11:82 now calls
  `editorCaughtUp` right after `openBlankEditor` (lets the click's focus timer pass before the keys). This covers
  reading (2) only and was NOT shown to fail first (one hit in about 115 repeats). Checks: selection:250 x5
  (`w-hs11-sel.log`) 5 passed; off x5 (`w-hs11-off.log`) 5 passed; hs11 whole file after the edit
  (`w-hs11-whole.log`) 16 passed.
  At real speed ProseMirror reads a key's selection within a few ms, so its 20 ms post-focus check finds nothing
  stale; it writes back only when the read lags past 20 ms after a refocus, which is the doctoring's hold (CI-3r
  already lists "a hold above 20 ms also outlasts ProseMirror's post-focus check"). What blurred and refocused the
  editor mid-test under load (reading 1) is **unknown**. Told the coordinator at once with this evidence (message #3501) so it can rule
  whether a real refocus while a selection read is pending is a product question; #3501 over-stated reading (1) and is corrected by a later message.

## my-toolbar-more (card CI-3s6 proper) -- TEST race, fixed
- Card says: More's click came before the Escapes closed it. Trace says (`CI-3r-out-final-raf/...`, both
  settings): after the first Escape the Align menu closed, the second Escape changed nothing (the DOM snapshot after
  it is a reference to the one before it), and More was still `aria-expanded="true"` when clicked, so the click
  toggled it shut. A wait for "More gone after the Escapes" (the card's step 3 suggestion) would only time out.
- Cause: "Align right" runs `chain().focus()...`; the editor did not have focus, so Tiptap's `focus()` defers
  `view.focus()` to the next `requestAnimationFrame` (`@tiptap/core` dist 503-508). Under raf:150 that frame came
  150 ms later: Enter 6156-6169 + 150 ms + a frame = 6306-6335, between the Escapes (6306-6317, 6321-6325); off:
  Enter 14222-14236, Escapes 14379-14390, 14393-14398. The editor took focus, so the second Escape went to the
  editor and never reached More. A person cannot reopen More, open Align and press Escape twice within one frame.
- Fix (`tests/my-toolbar-more.spec.ts`, both tests that reopen after a row, both Reduce Motion describes): after the
  Align row's action (`pick()`'s click, and Enter on "Align right") wait until the Writing editor is focused (the
  action's own end state); after each Escape pair assert More's `aria-expanded="false"`. CI-3c's Align-step fix kept.
- Fail-first (`ff-more.log`): a temporary hook in the spec held every rAF callback from just before the row action
  until the first Escape's keyup (run there, before the next key) or 300 ms; old copies of both tests beside the
  fixed ones, `--repeat-each 3`. Old: **8 of 12 FAILED** with the runner's message (`expect(locator).toBeVisible()`
  on dialog "More formatting", element(s) not found, at `openMore` after the Escapes); key log of each failure:
  `keydown Escape on Align | release 11 frame(s) (Escape keyup) | after release focus Writing editor | keydown Escape
  on Writing editor`. Fixed: **12 of 12 passed** (`release ... (300 ms) | after release focus Writing editor |
  keydown Escape on BUTTON | keydown Escape on Align`).

## Item (b) -- fp-note-peek:111 under selection:250: harness artefact, not fixed
- Tried the helper's order of use (focus, `editorCaughtUp`, Ctrl+End, `editorCaughtUp`, assert the editor's caret
  at the end). Doctored selection:250 x5 (`v-sel.log`): **1 of 5 still failed** the same way, after the new caret
  assertion had passed, so the editor's caret was right. Reverted (the file is back as CI-3b left it).
- Cause (from code; which held event hid it is inferred, not measured): NotePeek hides a keyboard-shown peek on every
  `selectionchange` (`src/research/NotePeek.tsx:115`). With every `selectionchange` held 250 ms, the one from
  Ctrl+End (61888) arrives at about 62140, after the palette's Enter (62032-62043), and hides the peek between the
  expect's first two looks. Other candidates: the click's own held event (due near the Enter) or the palette's
  focus return. Discriminating run: selection:15 (a small, runner-like lag) x10 (`w-peek15.log`): **10 passed**,
  so the palette's own event does not hide the peek at a small lag. On the runner a key's `selectionchange` is not 250 ms and a dozen keys late, so this is
  the uniform hold, not the runner. Nothing on the page shows that a held event has been delivered, so the test has
  no real condition to wait for.

## Item (c) -- my-format Clear highlight (now :238): TEST race, fixed
`selectWord` sets the page selection; the toolbar acts on the editor's own selection, read only on the next
`selectionchange`, and the colour panel takes focus first. Fix: `editorCaughtUp` after the click, `selectWord`,
`editorCaughtUp`, assert the editor's selection is "quick". From the trace: `selectWord` ended 196540 and the toolbar click began 196544 (4 ms, inside the 250 ms hold). Old failure: the coordinator's `final-sel-all.log`
(no red span); no fresh fail-first (quiet 1-worker x5 greens do not separate old from fixed).

## Item (d) -- my-format:145 Align icon: TEST race, fixed
The bar's Align row runs `chain().focus()` while the row has focus, so Tiptap's `view.focus()` waits a frame; that
`view.focus()` writes the editor's selection onto the page (`selectionToDOM`). Inferred (the trace's click times were not checked against the frame): under raf:150 it landed after the
test's click on the first paragraph and before ProseMirror read it, so the click's caret was lost for good (icon
stayed "center" for 5 s). Fix: after `pickAlign`, `await` one `requestAnimationFrame` requested in the page (frames
run in request order, so it runs after Tiptap's; under raf mode it is delayed with it). An ordering wait like the
helper's 25 ms timer, not a guess. A person cannot click within one frame. Old failure: `final-raf-all.log`; no fresh fail-first (quiet 1-worker x5 greens do not separate old from fixed).

## Item (e) -- my-images:233 screenshot test: TEST race, fixed
Call log: the click on the caption box waited 90 s with "element is not visible" (the caption box shows only on a
selected picture); the picture click before it ended normally. Inserting runs `chain().focus().insertImage(...)`
from the alt-text box, so the editor's focus came a frame later (from the trace: Enter 195161-195175, picture click
195339-195515, inside 150 ms + a frame); that the picture's selection was lost by it is inferred; nothing clicked again. Fix: `editorCaughtUp(editor)` after
`insertImage` and before the picture click (focus, ProseMirror's focus timer passed, editor and page agree).
Old failure: `final-raf-all.log`; no fresh fail-first (quiet 1-worker x5 greens do not separate old from fixed).

## Checks (CI=1, --workers 1, --retries 0, --trace retain-on-failure, as GitHub; through run.sh slots)
- raf:150 `--repeat-each 5` (`v-raf.log`): my-toolbar-more whole file, my-format:145, my-images:233: **50 passed**.
- selection:250 `--repeat-each 5` (`v-sel.log`): my-toolbar-more whole file (the card asks x3), my-format:238:
  all passed; fp-note-peek:111 (the reverted attempt) 1 failed, item (b) above. 49 passed, 1 failed.
- off (undoctored) `--repeat-each 5`: fp-note-peek:111, my-format:145, my-format:238, my-images:233 (`v-off5.log`):
  **20 passed**; my-toolbar-more:27 and :53, both settings (`v-off5b.log`): **20 passed**.
- Whole files once, undoctored, after their last edit (`v-whole.log`): hs11, fp-note-peek, my-format, my-images,
  my-toolbar-more: **54 passed**. fp-note-peek again after the revert (`v-peek-whole.log`): **9 passed**.

## Mac-only check
None (tests only). Chromium results are not the Mac app.

## Document lines
None.
