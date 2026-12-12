# CI-3b -- The editor has not read the page's selection yet (T789; fu3-b, finished by fu3-b2)

Verdict for hs11:81: **TEST race**, not a product fault. No product code changed. CLAIMED, not VERIFIED.
Temporary hooks and OLD copies are removed (`grep -n CI3B tests/*.ts` finds nothing, exit 1).
(Line numbers below: the added import moved each test down one line: hs11 :82, fp-note-peek :44, my-toolbar :9.)

## Step 1 -- hs11:81: TEST race, not a product fault (fu3-b)
The command ran on the editor's stale caret; no selection was lost by the product.
- Default size is 12: every try's trace has `inputValue` = "12" before the click (try 0 at 266923.5, retry1
  269220.8, retry2 270833.9). After the click the size box shows 13 in all three.
- 13 alone does not decide it (a caret with a stored mark also shows 13, as the test at :93 shows). The paragraph does:
  resolving the snapshot references in the post-click snapshot (`@79`, all three tries) gives the editor's
  content as `["P", {"class": "current-line"}, "Alpha Beta"]` -- no `<span style="font-size: ...">` around "Beta"
  (the font-size mark renders as such a span, `src/editor/formatting.ts:22-24`). The doc did not change; the size
  went to a stored mark at a collapsed caret.
- Timing: the last Shift+ArrowLeft returned at 266920.5; the click evaluate ran about 10-20 ms later.
- Mechanism (prosemirror-view `dist/index.js`): `onSelectionChange` returns at once when the view lacks focus
  (`hasFocusAndSelection`, line ~4774). The test's `pointerClick` does `button.focus()` (the editor blurs) and the
  click in one task, so a still-pending `selectionchange` from the keys is never read. The click handler then calls
  `editor.view.focus()`, which runs `selectionToDOM` and writes the editor's stale caret over the page's "Beta":
  `getSelection().toString()` = "". A real person's click on the toolbar comes long after the key's
  `selectionchange`, so a real selection is not lost. The trailing-hold fail-first below confirms it: with the keys'
  `selectionchange` still pending at the click, the old test gets exactly the runner's "" every time.

## The helper
`tests/editor-sync.ts`, `export async function editorCaughtUp(editor: Locator)` (FROZEN name and signature). A new
small file, so the sweep cards import only this and nothing else; `tests/` is not in `tsc -b`'s scope, running the
specs is its check.

Contract: returns once (1) the editor has focus and ProseMirror's own focus handler has run (`view.hasFocus()` and the
`ProseMirror-focused` class, `expect.poll`), (2) a 25 ms page timer set AFTER that poll passed has run, and (3) the
editor's own `state.selection` anchor/head equals the page's `getSelection()` mapped with the public `view.posAtDOM`
(`expect.poll`; a timeout prints `editor a-h, page a-h`).

Why step 2 is not a blind wait: ProseMirror's focus handler sets its 20 ms post-focus timer in the same task that
adds the `ProseMirror-focused` class (`handlers.focus`, prosemirror-view `dist/index.js:3923-3935`); the poll sees the
class only after that, so a 25 ms timer set then is due later and runs after it (timers run in due order). It orders
two timers; it does not guess how long anything takes. This is CI-2a's approved pattern (20-25 ms after focus).

Change by fu3-b2 (insides only): fu3-b's version waited until `view.input.lastFocus + 25`, a private field. It was
replaced because ProseMirror itself sets `view.input.lastFocus = 0` in `readDOMChange` when, within 200 ms of a focus
that came without a click, the browser resets the selection to the start (`dist/index.js:4879-4883`). On that path
(the `editor.focus()` route the order of use recommends) the old wait would have been 0 ms while the 20 ms timer was
still pending. The plain 25 ms timer has no such hole and reads no private field. All runs below are on the new
insides. The other workers were told by board message (name and signature unchanged).

Order of use: give the editor focus -> `editorCaughtUp` -> set the selection -> `editorCaughtUp` -> act. Called only
after a step that both focused and selected (e.g. `selectText` on an unfocused editor) it can pass on the old caret
the focus timer put back, so also assert the selection you mean. Example:
```ts
await editor.focus();
await editorCaughtUp(editor);
await editor.selectText();
await editorCaughtUp(editor);
expect(await editor.evaluate((el: any) => el.editor.state.selection.empty)).toBe(false);
await page.keyboard.press("Meta+b");
```
Internal API it touches: `el.editor` (Tiptap) and `view.state.selection`; no private ProseMirror field.

## What changed
- `tests/editor-sync.ts`: the helper (above).
- `tests/hs11-font-focus.spec.ts` :82 test: `editorCaughtUp` after the four Shift+ArrowLeft, then asserts the editor's
  own selection text is "Beta"; the same-task product assertion (focus back, `getSelection()` "Beta") is unchanged.
- `tests/fp-note-peek.spec.ts` :44 test: `editorCaughtUp` after the click (the focus timer passes), then
  `setBaseAndExtent`, then `editorCaughtUp` in place of `waitForTimeout(100)`.
- `tests/my-toolbar.spec.ts` :9 test: `editor.focus()` + `editorCaughtUp`, `selectText`, `editorCaughtUp`, assert the
  editor's selection contains "opening paragraph", then the palette.

## Fail-first
Each with a temporary hook in the spec (an `addInitScript` under an environment variable, marked CI3B-TEMP-HOOK) and
the old test kept as a temporary "CI3B-TEMP-OLD" copy beside the fixed one in the same run; both removed by hand
afterwards (grep above). `CI=1 --workers 1 --retries 0`. Logs in `node_modules/.cache/personal-word-beta/v6/CI-3b-logs/`.

### hs11 (fu3-b2): trailing hold, deterministic
Hook: every `selectionchange` is stopped; each one cancels the pending delivery, and one is delivered on `document`
1000 ms after the last (`CI3B_TRAIL=1000`). So the keys' `selectionchange` is still pending at the click, as on the
runner. `-g "font size \+ changes" --repeat-each 6` (`b2-hs11-trail.log`):
```
  ✓   1 tests/hs11-font-focus.spec.ts:83:1 › pointer click on font size + changes the selection's size and keeps the selection (3.4s)
  ✘   2 tests/hs11-font-focus.spec.ts:98:1 › CI3B-TEMP-OLD pointer click on font size + changes ... (1.3s)
  ... (the same pair 6 times)
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: "Beta"
    Received: ""
        at .../tests/hs11-font-focus.spec.ts:104:72      (the old getSelection().toString() line)
  6 failed
  6 passed (35.3s)
```
Old: **6 of 6 FAILED** with the runner's message. Fixed: **6 of 6 passed** under the same hold. (fu3-b's fixed-delay
holds of 40/200/1500 ms failed the old test only 0-1 of 2-3 times, with "", "ta"; a fixed delay lets a late event
from an earlier key land before the click. The trailing hold removes that chance.)

### fp-note-peek (fu3-b2): focus held until the selection is set, reproduced
CI-3r could not reproduce it because this Mac is slower than 20 ms between the click and `setBaseAndExtent`. The
hook models the runner's order without touching ProseMirror's timer (a hook that stretched the 20 ms timer would be
invalid: the fix relies on that timer): the editor's `focus` event is held until the first `setBaseAndExtent` (then
delivered at once; 2000 ms fallback, which the fixed test's first `editorCaughtUp` waits for), and only
`selectionchange`s after `setBaseAndExtent` are held 60 ms (`CI3B_PEEK=60`), so the editor still reads the click's
caret as on the runner. It logged the order. `-g "resting on a number ..." --repeat-each 4` (`b2-peek-doctored.log`):
```
CI3B order ["focus held +983",...,"setBaseAndExtent +1795","focus delivered (at set) +1795","after focus timer: page 2-2 +1821","selectionchange delivered +1860","selectionchange delivered +1882"]
  ✘  1 tests/fp-note-peek.spec.ts:45:1 › CI3B-TEMP-OLD resting on a number shows the note in the right margin (2.1s)
  ✓  2 tests/fp-note-peek.spec.ts:58:1 › resting on a number shows the note in the right margin, level with it and clear of the text (4.7s)
  ... (the same pair 4 times; the order log the same each time)
    Error: expect(received).toMatchObject(expected)
    -   "anchorOffset": 0,
    +   "anchorOffset": 2,
    -   "selected": "Evi",
    +   "selected": "",
    > 55 |   expect(caret).toMatchObject({ editorFocused: true, selected: "Evi", anchorOffset: 0, focusOffset: 3 });
  4 failed
  4 passed (35.6s)
```
Old: **4 of 4 FAILED** with the runner's message (a collapsed caret at offset 2 instead of "Evi"). Fixed: **4 of 4
passed**. The log shows the mechanism directly: just after ProseMirror's 20 ms focus timer the page selection is
2-2 (the click's caret put back over "Evi"), before the held `selectionchange` arrives. So the fix is shown by a
doctored run, not only inferred. What is inferred: that the runner's own order came from being faster than 20 ms
between the click's focus and `setBaseAndExtent` (not measured on the runner; no trace for this retried-then-passed
test).

### my-toolbar (fu3-b)
Hook: each `selectionchange` held 40 ms. Old **4 of 4 FAILED** with the runner's message
(`expect(locator).toContainText ... Expected substring: "opening paragraph" ... element(s) not found`,
`failfirst-old-40.log`); fixed 2 of 2 passed (`doctored-old-vs-new.log`). CI-3r's calibration reproduced the same
failure at selection:15/40/100/250/400. That run used the helper's old insides; the undoctored repeats below are on
the new ones.

## Checks
- Plain run of the three files as they stood at handoff (fu3-b2's first step, `b2-plain.log`): **29 passed (1.2m)**.
- TSC: `npx tsc -b` exit 0 (after the helper change and the hook removal).
- GUARDS: 3 files, 33 tests passed (fu3-b; no `src/` change since).
- Undoctored repeats as GitHub (`CI=1 --workers 1 --retries 0 --trace retain-on-failure`, `b2-repeats.log`):
  the three tests (`tests/hs11-font-focus.spec.ts:82 tests/fp-note-peek.spec.ts:44
  tests/my-toolbar.spec.ts:9`) `--repeat-each 10`: **30 passed (1.6m)**, nothing failed, flaky or skipped.
- The three fixed tests under CI-3r's harness, new helper insides (`run.sh selection:<ms> ... --workers 1 --repeat-each 5`,
  `b2-sel250.log`, `b2-sel15.log`): selection:250 **15 passed (44.7s)**; selection:15 **15 passed (42.7s)**. (The
  injection itself was not re-probed for these two runs; run.sh's own probe is CI-3r's.)
- Each file once whole, same flags: the three files: **29 passed (1.1m)**.

## Same pattern elsewhere (not mine; for the sweep)
- `tests/hs11-font-focus.spec.ts:103` (Space x3 after Shift+ArrowLeft): same race but its assertions tolerate it
  (CI-3s2 confirms or fixes).

## Mac-only check
None (tests only). Hand-test line that already holds: select a word with Shift+Arrow, click "Increase font size":
the word grows and stays selected.

## Document lines
None.
