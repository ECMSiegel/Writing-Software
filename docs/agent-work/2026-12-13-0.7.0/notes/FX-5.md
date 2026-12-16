# FX-5 -- Cmd+Z stops while Undo is still possible (investigate)
Task T826, worker w1-opus-b (Opus 5.5, high effort). Ledger row FX-e (NATIVE step 15 b). State: CLAIMED, not VERIFIED.

## The three lines SC-1, FX-6 and FX-7 read
- **Cause:** "other" (none of the card's three suspects). After Cite here, the keyboard focus is in the new note's "Footnote text" box in the Research panel (`ResearchPanel.tsx`, `citeHere` -> `setPendingFocus(id)` -> the `pendingFocus` effect calls `field.focus()`). `handleUndoRedoKey` (`src/undo/undoKeys.ts`) declines every Cmd+Z whose target is a text field outside the editor (`if (inOtherTextField) return false;`), before it reads either stack. The press then goes to the browser's own undo. That undo reaches the editor only as a `beforeinput` of type `historyUndo`, and only while the browser's own undo list still holds a step: WebKit sent one, so the first press removed the citation and the second did nothing; Chromium sent four, so Chromium passes. In the Mac app the declined key also goes to the menu bar's Edit > Undo item (`system.undo`, the system Undo action), which uses the same browser undo list. The toolbar's Undo (`edit.undo`'s `run`) has no text-field rule: it undoes the editor whenever the editor can undo. So the key and the button disagree.
- **Rule the key follows (unchanged by this card):** Cmd+Z in the editor: the project stack if it can undo, otherwise the editor's own history. Away from the editor (page, sidebar row, button): the project stack if it can undo, otherwise the editor if its edit is newer than the last project change. On a slider or toolbar panel: the same as away from the editor. In a text field outside the editor, or behind a dialog or menu: never taken (the field keeps its own undo). Right after Replace all, in or around the find bar: the replacement is taken back.
- **The route inside an editor: unchanged.**

## What changed
- New spec `tests/fx-undo-keys.spec.ts`, two cases (step 1):
  1. `Cmd+Z after Cite here takes back the citation, each typing step and the new paragraph, then stops with the toolbar's Undo`
  2. `the same after a click at the end of the paragraph`
  Each case: an "APA 7 student paper" project; Introduction opened; a source entered by hand (Enter manually: "Coastal Methods", "Tunde Okafor", 2019); then the page is reloaded and the project reopened, so the browser's own undo list holds none of the source form's typing (the owner's source already existed); the source opened in the Research panel; the caret put at the end of Introduction; Return, 1.5 s, "Alpha words.", 1.5 s, " Beta words", 1.5 s, Cite here. Then Meta+z five times. After each press the editor's document is checked (text, block count, citation count): the citation gone, " Beta words" gone, "Alpha words." gone, the new paragraph gone, then nothing changes; the toolbar's Undo (in the "Formatting" toolbar) is enabled after presses 1 to 3 and disabled after presses 4 and 5. Each press's failure message names where the focus was, whether the editor could undo, and each `historyUndo` input and bubbling `z` key seen so far (with whether it had been taken).
- No product code changed (the card's default for cause "other"; see "Fix").

### Differences from the card's step 1 (Decision 9, written down here, nothing else touched)
- Card: "a source entered by hand, a new paragraph; type ...". Code: opening a section from the sidebar closes the Research panel when it is the main destination, so the section is opened first and the Research panel then opens beside it.
- Card: "type ' Beta words', press Cite here". Added a 1.5 s wait before Cite here and after Return: ProseMirror's history folds steps made within 500 ms, so without the wait the citation and " Beta words" (or Return and "Alpha words.") are one step and the card's order cannot be checked (first run: press 1 took both). The owner's run was by hand, so the steps were apart.
- Added the reload (above): without it, WebKit's own undo went on into the source form's Title, Authors and Year boxes (focus moved there and Cmd+Z went on undoing those boxes), which the owner's run did not have.

## Fail-first (steps 2 and 3)
Chromium, untouched tree: **not reproduced** (log `node_modules/.cache/personal-word-beta/v7/FX-5-logs/failfirst-6.log`):
```
  ✓  1 tests/fx-undo-keys.spec.ts:118:1 › Cmd+Z after Cite here takes back the citation, each typing step and the new paragraph, then stops with the toolbar's Undo (10.9s)
  ✓  2 tests/fx-undo-keys.spec.ts:124:1 › the same after a click at the end of the paragraph (13.6s)
  2 passed (35.3s)
```
Chromium's recorded presses, case 1: focus `textarea[Footnote text]` before every press; each press `key@textarea taken=false` followed by one `historyUndo` at the editor (`div`), four times; press 5: `editorCanUndo=false`.

WebKit (`PW_BROWSER=webkit`, run for this investigation only; same log): **reproduced in case 1**:
```
browser: webkit
  ✓  2 tests/browser-identity.spec.ts:4:1 › browser identity matches PW_BROWSER (3.6s)
  ✘  1 tests/fx-undo-keys.spec.ts:118:1 › Cmd+Z after Cite here takes back the citation, each typing step and the new paragraph, then stops with the toolbar's Undo (20.9s)
  ✓  3 tests/fx-undo-keys.spec.ts:124:1 › the same after a click at the end of the paragraph (12.0s)
    Error: press 2: " Beta words" gone (focus before the press: textarea[Footnote text] editorCanUndo=true historyUndo so far=key@textarea taken=false,div)
    - Expected  - 1
    + Received  + 1
    -   "text": "Alpha words.",
    +   "text": "Alpha words. Beta words",
  1 failed
  2 passed (45.3s)
```
Case 2 (caret in the text) passes in both browsers: each press `key@div taken=true` (ProseMirror's own keymap took it), five presses as the card expects.

## Recorded values at the press that stops (step 3; WebKit, case 1, press 2)
- `event.target`: the `textarea` labelled "Footnote text" in the Research panel (the new citation's note box). Recorded.
- Taken by `handleUndoRedoKey`: no (`defaultPrevented` false at the bubble phase). Recorded. It returned at `inOtherTextField`, so the values below were not consulted.
- `stackCanUndo`: false. Inferred from the code: nothing in this flow pushes a project undo entry (Cite here's `onChange` -> `mutate` with no undo option; typing never pushes; the reload cleared the stack).
- `editorCanUndo`: true. Recorded (`editor.can().undo()` in the page).
- `editorIsNewer`: true. Inferred: no project entry, so `lastUndoAt()` is 0, and the typing recorded a transaction time.
- Project revision against the last entry's `after`: no entry on the stack. Inferred as above.
- Is `env.getEditor()` the editor that holds the text: yes. One pane; the editor that took the `historyUndo` and that the toolbar's Undo undoes is the one holding the text (recorded: its document changed). Suspect 3 ruled out.
- Suspect 1 (`clearUndo` emptying the editor timestamps): not the mechanism; the handler never reaches the timestamps. Suspect 2 (the Mac's Edit > Undo item): it is the path a declined key takes in the Mac app, but the stop happens in WebKit in the test browser too, where there is no menu bar; the cause is the decline, not the menu.

## Unit case (step 5): written and seen failing, not left in the tree
With no product fix (the default below) a failing case cannot sit in `src/undo/undoKeys.test.ts`, so it was added, run, and the file was put back by hand (`git diff -- src/undo` is empty). The case, for whoever makes the fix:
```ts
  it("FX-5 recorded state: is taken from a note box that has nothing typed in it when only the editor can undo and its edit is newer", () => {
    const noteBox = { closest: (s: string) => (s.includes("textarea") ? {} : null) };
    recordEditorTransaction("e1", 5000);
    const { env, run } = makeEnv(newProject("Cited"), { editorCanUndo: true });
    expect(handleUndoRedoKey(press(noteBox, "edit.undo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(run).toHaveBeenCalledWith("edit.undo");
  });
```
Its run on the untouched tree (`npm test -- src/undo/undoKeys.test.ts`):
```
     × FX-5 recorded state: is taken from a note box that has nothing typed in it when only the editor can undo and its edit is newer 12ms
AssertionError: expected false to be true // Object.is equality
      Tests  1 failed | 14 passed (15)
```
It contradicts the existing case "is left to a text field outside the editor" unless it is narrowed (for example to a box the writer has not typed in since it got focus).

## Fix (step 6)
The cause is "other", a "Stop and ask if" condition. The card's default applies: **no product change.** The coordinator was told by `msg` with these options:
- (A) No change in FX-5. FX-7 (FX-D5) removes the note box from an APA in-text citation, so an APA Cite here leaves the focus in the editor (`insertFootnote` focuses it) and NATIVE step 15 (b) no longer happens. A Chicago Cite here still focuses the note box, so the stop can still happen there.
- (B) Cite here keeps the focus in the editor (no `setPendingFocus` after Cite here). Changes the Chicago flow (the writer now clicks the box to type a note).
- (C) `handleUndoRedoKey` takes Cmd+Z from a note box the writer has not typed in since it got focus, when the editor's edit is newer (the unit case above). Narrows the text-field rule for that one case; FX-D4 ("Cmd+Z inside the box keeps the box's own undo") still holds once the writer has typed there.
Smallest fix if one is wanted: (A), already planned. (C) is the smallest code change that also covers Chicago.

## Specs found
None.

## Checks (Decision 18; commands printed by `plancheck.py --checks FX-5`)
1. TSC `npx tsc -b`: exit 0, no output.
2. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`:
```
 Test Files  3 passed (3)
      Tests  33 passed (33)
```
3. UNIT `npm test -- src/undo` (no case added; base count unchanged):
```
 Test Files  2 passed (2)
      Tests  37 passed (37)
```
4. E2E (the card's five specs; log `node_modules/.cache/personal-word-beta/v7/FX-5-logs/acceptance-e2e.log`, output folder `v7/FX-5`):
```
  ✓   3 tests/fx-undo-keys.spec.ts:117:1 › Cmd+Z after Cite here takes back the citation, each typing step and the new paragraph, then stops with the toolbar's Undo (14.0s)
  ✓   7 tests/fx-undo-keys.spec.ts:123:1 › the same after a click at the end of the paragraph (11.5s)
  ...
  ✓  29 tests/ap-cite-inline.spec.ts:225:1 › FX-10 (a): APA, a citation put straight before a full stop is drawn with a space before it, and none is saved (6.3s)
  ✓  30 tests/ap-cite-inline.spec.ts:250:1 › FX-10 (b): a Chicago citation after a question mark keeps the same gap when the project switches to APA (6.3s)
  30 passed (2.3m)
```
   Per file: fx-undo-keys 2 (new spec, 2 new cases), my-undo 16, my-undo-steps 2, fp-undo-sidebar 3, ap-cite-inline 7 (BASELINE 5; the two "FX-10" cases are FX-10's, already in the tree). 0 skipped (BASELINE: 0 for each).
   Tests type-check (brief) on `tests/fx-undo-keys.spec.ts`: exit 0, no error.
   Note: in WebKit case 1 of the new spec fails on this tree (the reproduction above); WEBKIT is not one of this card's checks.

## Mac-only check
- Hand-test line 4 (FX-e): in the built app, an APA project, Cite here on a source card without clicking the text, then Cmd+Z five times: each press takes back one step (citation, then each typing step, then the new paragraph) and the presses stop only when the toolbar's Undo is greyed out. Before FX-7 lands this is expected to stop after one or two presses (cause above); after FX-7 it should pass. Repeat in a Chicago project: after Cite here the focus is in the note box, and Cmd+Z there is the box's own (and the browser's) undo.
- WebKit in the test browser is not the Mac app: the menu bar's Edit > Undo item is not present there.

## Document lines
- docs/limitations.md (if no fix lands for Chicago): "Right after Cite here the focus is in the new note's box in the Research panel. Cmd+Z there belongs to the box, so it may stop taking back the text after one or two presses; click in the text first, or use the toolbar's Undo."
