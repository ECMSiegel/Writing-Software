T941 WS-6: APPROVED -- repair met w1-rev-a's list (three-pane case (i) with fail-first; Plain+Color at 4 sizes light/dark); pictures answer the question; 47 passed/4 baseline skips.
T850 KB-9: REJECTED -- code right; SHOTS missing Color, keyboard-focus state and 850x600; notes lack picture answers.
T886 MN-17: APPROVED -- steps exact; pictures: one checkbox column, lines under the title; T6 Settings-row failure is ST-4's (T925); owner note: no space between records.
T837 FX-16: REJECTED -- code right; caret-jump and Latin pagination stop-and-ask not established; logs older than spec; Chromium pictures gone; no 850x600 or written answers; unit 'changes nothing' cannot fail.
T834 FX-13: APPROVED -- reproduced, Default (no product change); cause corrected: PDF has right ActualText, PDF.js ignores it (poppler reads it).
T838 FX-17: REJECTED -- code right; stop-and-ask (RTL/ligature copy fidelity) not established; add RTL copy case with FX-13's fixture, ligatures as unknown + hand-test.
T833 FX-12: APPROVED -- notices for no number / no room; pictures answer yes; ed-read-peek flake measured as a different cause (selectionchange hides keyboard peek).
T849 KB-8: APPROVED -- Shift-click fresh-page fix per KB9, fail-first, step 6 cases; 30 passed/1 baseline skip. Approved copy of ProjectLibrary.tsx carries PJ-3's unapproved wrapper.
T925 ST-4 (repair): REJECTED (second) -- rev-b's five items done, but the card breaks layout-invariants T6 (Save/Load row 16 below the filter row, others 12); fix spacing with primitives, update my-settings-rows 16->12, run layout-invariants.
T887 MN-18: REJECTED -- product right; no SHOTS; 1a(ii) Capture quote opened with a source already chosen, fill/enable/save missing; Escape 'nothing saved' not asserted; count line vs options not checked.
(18:26 EST) stopped after ten reviews; still in review and not reviewed by me: T860 LK-5 (w1-hydrogen-b). Repairs pending: T850, T837, T838, T887 (w1-opus-repair-a), T925 second rejection.
