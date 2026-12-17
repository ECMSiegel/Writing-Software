# Second look at SC-13 (T1066), the MERGE7 join, and T1073 (SC-11b, third repair) -- w2c-rev-k, 2026-12-17, 07:45 to 08:15 EST

CLAIMED: Chromium and WebKit test browsers only (WebKit runs show "browser: webkit"). Nothing ran in the Mac app.

## Verdicts
- **T1066 (SC-13 repair in SC-13M, and its join in MERGE7): approve.** No words lost, doubled or put in another section by anything a writer can do at human speed. The follow-ups below are for the notes or are things a writer would hardly meet.
- **T1073 (SC-11b third repair, in MERGE7): approve.** The new name-pin rules do what REVIEW-MERGE6.md asked for, the three new sc-follow cases failed 12 of 12 on the old pin files in each browser, and they pass on the final files. Its notes have no "Third repair" section yet: the coordinator should add one.

## What I compared
- **SC-13M:** `git diff` against "base" (App.tsx, useSectionScroll.ts, sc-steady.spec.ts, the new sc-structure.spec.ts), read against REVIEW-SC-13.md items 1 to 4 and notes/SC-13.md. All four items are done as asked:
  - `dropAnchor` is called in `revealSection`, in the structure effect before the "view" `scrollToTop`, and when the mode goes off.
  - The drag holds the view with `holdView` plus a layout-effect restore before paint.
  - The selection and (b) cases start 250 px inside the section and check the top.
  - There is one fail-first line per case, plus the doctored copies A, B and C.
- **MERGE7 against the two pieces:** I rebuilt the three-way join myself in `copies/review-MERGE7-3way`: MERGE6, then SC-13M, then SC-16M, each merged from BASE3 with `git merge-file`. Compared with MERGE7, the only differences are the coordinator's items (1) to (5) and the `RemovalPlan` type. Nothing else was changed by hand.
  - (1) `settleRemoval` (App.tsx 1034).
    - **Scrolling view off:** `planRemoval` returns null, so the code is PROJECT's old ending. One difference: `remove` now tests `activeRef.current` where it used the `active` captured before the two awaits (removeMany already did). That is the newer value, and it is harmless.
    - **Paused split of two:** the plan is also null, so the same as above.
    - **PDF beside:** the pane goes to `plan.nextCaret` (not `p.order[0]`), for one section or several.
  - (2) Every added section is revealed.
  - (3) The first section's reveal goes to scrollTop 0.
  - (4) `onEdge` uses `dropAnchor`. This also releases the ids that w2c-rev-i's follow-up 1 found leaked.
  - (5) `select` = "no jump" + the structural reveal.
- **`openEntry` as the hook's `setActive`:** `finishRemoval` → `openEntry` → `setActive`, or `changeSplit(select(...))` beside a PDF. Neither starts a reveal of its own, so the only placement is SC-13's "start" reveal. This was seen in the probes: the caret is in sight, and there is no second jump.
- **Refreshed at 08:05** from MERGE7's later files: sectionView.ts, useViewedSection.ts, useSectionWindow.ts, useSectionScroll.ts (the 30-frame cap) and the three test fixes. App.tsx was unchanged since 07:44.

## What I ran
Logs are in `node_modules/.cache/personal-word-beta/v7/review-SC-13-2-logs/`. Probe specs are `tests/review-m7-*.spec.ts` in `copies/review-MERGE7`; they are not for the merge. Failures marked "probe flaw" were my own waits (an Undo notice that typing had already closed, or the wrong editor name); the PROBE lines before them hold the data.
- **Cheap checks.** `npx tsc -b` gives 0 in review-MERGE7. fileSize gives 2 passed; App.tsx is 2394 of 2394 lines.
- **MERGE7-*.log (the first run, read in full).**
  - Chromium: 517 passed, 3 failed.
  - WebKit: 195 passed, 2 failed.
  - All the failures are tests that the coordinator then changed at 07:53:
    - sc-panes (i) still expected SC-16M's `p.order[0]`; SC-13's next section is right.
    - sc-progress-redraw (b) is the opening reveal's pin from SC-15/SC-11b; the test now adds a 2 px wheel.
    - my-undo MY11d was a selection race.
  - None of them is SC-13's code, and all three pass in MERGE7b (below).
- **probe1, probe2, probe3 and the add timing (both browsers).**
  - Every case below checked that the other sections' stored text was unchanged. Note: this compares plain text with newlines collapsed, not content bytes. The split's halves were compared exactly: Section 2 + the new section = the original, character for character (probe3 SU).
  - probe1 ran on the files from before the 08:05 refresh; probe2, probe3 and the timing runs ran on the refreshed files. The refresh touched no file in SC-13's paths except the 30-frame cap. That cap applies only to reveals that carry an action (`after`); SC-13's reveals carry none.
  - **Deleting the caret's section, then typing at once with no click.**
    - From its row: both letters go to Section 4 (D1).
    - From the top bar: the same (D2).
    - Several sections, the caret's among them: the letters go to Section 5 (D3).
    - With Find open in it: the letters go to Section 4 (F).
    - Right after a jump to it (row click, then delete at once): the letters go to Section 7 (J).
  - **Split, then "Z" at once:** at the start of the new section (S1). **Merge, then "Z":** in Section 2 (S2). Both browsers.
  - **Drag** of the viewed section: the view holds (-100 px).
    - Chromium: the focus is on the row, and nothing is typed.
    - WebKit: the letter goes into the caret's Section 1, and the view returns there (SC-11's rule).
  - **With a PDF beside (P1, P2).**
    - Deleting the caret's section moves the pane to the next section; "Y" lands there.
    - Delete then Undo at once: the section comes back in place, and the pane returns to it.
    - A split beside the PDF: the pane follows the new section, and "Z" lands there.
    - Deleting a viewed-only section leaves the pane alone.
  - **Paused split of two, and the scrolling view off (T2, O2).** These are the same as PROJECT's code:
    - The focused pane's deleted section closes that pane, and the other pane holds the caret (the breadcrumb names it).
    - With the view off, deleting the open section opens Section 1. Undo restores the section but does not reopen it.
  - **The last remaining section (L2):** it is deleted, then Undo, then "Y" and "X". Both letters are in it, and the "ab" typed earlier is kept.
  - **An Undo after another edit (U).**
    - Typing in Section 1 after deleting Section 3 ends the notice. The deletion is then no longer undoable (the stack's rule), and Cmd+Z only takes out the typing.
    - Two deletions undone, by the notice and then by Cmd+Z: both are back in order, with byte-identical text.
  - **probe3: Undo at a human pace (100 ms), both browsers.**
    - Toolbar Undo of a split, or of a merge: the sections and texts come back exactly; the letter after is dropped (no editor has focus).
    - The notice's Undo of a caret deletion: "Q" lands at the start of the restored Section 3, in sight.
    - Several deleted beside a PDF (Section 3 with the caret, and 4): the pane goes to Section 5, and the PDF stays. Undo puts both sections back, the pane returns to Section 3, and "Q" lands there.
    - "New section below" and a custom header's "+" at 100 ms: "Zq" goes into the new section, the caret is in sight.
  - **The first section's reveal:** scrollTop 0. This also holds after a drag makes Section 3 the first: Section 3 is at scrollTop 0, and Section 1 (now second) has its top at the view's top.
  - **Added sections:** every add shows the new section with the caret in it and in sight, focus in the new editor.

## Follow-ups (none loses words; a writer would hardly meet the first two)
1. **A letter typed in the same instant as the dialog's Save.**
   - After Cmd+Shift+N with the caret in Section 2, a letter typed with no delay after Enter lands in Section 2. The dialog gives the focus back to the old editor before the reveal arrives.
   - Measured: Chromium 3 of 3 at 0 ms, 0 of 9 at 10 to 30 ms; WebKit 1 of 2 at 0 ms. On MERGE6 (before SC-13), every letter went to Section 2 at any delay, so SC-13 is a large improvement.
   - After a header's "+" or "New section below", a 0 ms letter is dropped in Chromium (the focus is on the button).
   - Done, if wanted: in the mode, `add` blurs the old editor when the dialog closes. Then a too-early letter is dropped, never misplaced.
2. **The same kind of instant after the notice's Undo of a caret deletion beside a PDF.** In WebKit, a letter typed 0 ms after the Undo click lands in the section the caret had moved to (Section 6), before the reveal puts the caret back in the restored Section 5. It goes where the caret was at that moment.
3. **notes/SC-13.md says "Undo ... The caret is not moved".** For the deletion of the caret's own section, the Undo reveals the restored section with the caret at its start (`place: "start"`). This is sensible, but the notes and the Document lines should say so.
4. **`structuralSelect` keys on the strings "Split section" and "Merge sections"**, as the notes say. A rename of those undo labels would silently stop the reveal.
5. **After a toolbar Undo of a split, no editor has the focus**, and App's undo listener sets the caret's section to the first section (`order[0]`), which may be off screen. A letter typed then is dropped, not misplaced: the writer clicks first. This comes from App's existing undo listener, not from SC-13.
6. **The coordinator's test changes after the first MERGE7 run** (sc-panes (i), sc-progress-redraw (b), my-undo) are not in the coordinator log's list (1) to (5). Record them with the MERGE7b result.

## T1073 (SC-11b, third repair)
- **Item 1** (REVIEW-MERGE6.md): `pinAway` counts the time away in drawn frames, at most 34 ms each. A section seen back resets the count, so a 300 ms stall counts as one frame.
- **Item 2:** `wheelStream` is shared with the window's hold. Momentum that continues the stream is not the reader's input; a wheel after a 60 ms gap, or a stronger one, is.
- **Item 3:** while the pin stands, the pinned section is named. A section that stays away ends the pin through `startWatch`, which then measures again.
- **The coordinator's runs.** `scratchpad/pin2-OLDPIN-chromium.log` and `pin2-OLDPIN-webkit.log`: 12 failed, 4 passed each (the new cases, three repeats). `pin3-MERGE7-*.log`: 40 passed in each browser. MERGE7b-webkit.log: the three new cases pass.
- **Writer-facing risk by reading:**
  - A deliberate, steady, non-increasing wheel within 60 ms of the end of the momentum counts as momentum. The name then follows only once the pinned section has been away about 250 ms. That is harmless.
  - No path touches the text.
- **To do:** notes/SC-11b.md needs a "Third repair" section with these logs.

## Not checked
- The Mac app (WKWebView), real trackpad momentum, input-method composition.
- Nothing open here: MERGE7b ran on the final files and I read its logs whole.
  - `MERGE7b-e2e.log` (Chromium): 523 passed, 63 skipped, 0 failed.
  - `MERGE7b-webkit.log` (all sc specs): 200 passed, 43 skipped, 0 failed; sc-structure 11 of 11.
  - Type check: empty. Unit tests: 1041 passed.
