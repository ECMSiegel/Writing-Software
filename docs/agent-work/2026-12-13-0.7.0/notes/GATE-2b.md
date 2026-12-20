# The Wave 2 gate -- Writing Software 0.7.0
Run by the coordinator (the main session), 2026-12-17 from 12:15 to 13:15 EST. CLAIMED: Chromium, WebKit (test browser), unit and native tests. Nothing here ran in the built Mac app.

## The tree
- HEAD `09cd5ae1` (Wave 2, first part) plus the 40 approved pieces of the scrolling view, the on/off switch (SC-18) last. Copies: `notes/approved/`.
- `src/`, `tests/` and `src-tauri/src/` byte-identical before and after the full run.
- Logs: `node_modules/.cache/personal-word-beta/v7/GATE-2b-logs/`.

## Results
| Check | Result | First part of Wave 2 |
|---|---|---|
| TSC | exit 0 | exit 0 |
| UNIT `npm test` | 4,502 passed, 3 expected fail, 3 skipped | 4,439 passed |
| Guards (layout, native controls, test evidence, product name, file size) | 38 passed | passed |
| `src/layoutBudget.json`, `src/fileSizeBudget.json` | unchanged | |
| CARGO | first run 282 passed, 1 failed; after the test fix below 283 passed, 3 ignored | 283 passed |
| E2E full suite, 3 workers | 2,990 passed, 2 failed, 259 skipped; 33.9 min | 2,783 / 3 / 245 |
| W07 pictures (122) | 120 byte-identical to the first part's (`INT-1-pics-b`); 2 differ, `cs7-shortcut-refusal-850x600` light and dark, by the new action's row in the Shortcuts list (SC-18) | |
| The joined tree just before (MERGE9) | WebKit 230 passed, 57 skipped; Chromium 657 passed, 75 skipped | |

The two picture manifests differ only in scroll heights: Settings > Writing is 123 px longer (the new "Page" heading and its row) and Settings > Shortcuts 32 px longer (the new action's row). Both are SC-18's.

## The failures, all faults of tests
- Native `arabic_and_hebrew_compile_with_the_fixed_fonts`: looked for `pdffonts` only in `/usr/local/bin`, the old Intel Mac's Homebrew folder. It now uses the shared `find_tool`, as the other native tests do.
- `my-images.spec.ts` "Edit alt text... with Insert folded into More": pressed Escape in the description field and opened the palette about 8 ms later; the editor takes the focus back on the next frame (Tiptap's delayed focus) and the palette lost it. Same on the last commit: 14 of 20 failed there, 19 of 20 here. With a one-second pause 90 of 90 kept the focus (and 11 of 90 lost it without one; the probe ran in a private copy, its log is `palette-focus-probe.log` beside the others: count the lines KEPT and LOST under PAUSE-0 and PAUSE-1000; that probe's own failed tests come from the recording code in it). The test now waits until the editor has the focus back.
- `tb-page-setup-row.spec.ts` "air inside More": read four boxes one after another while the panel was still opening. Same on the last commit: 5 of 20 there, 8 of 20 here. The test now waits for the opening to finish.
After the change: 120 of 120 passed at 40 repeats each under load; both whole files 29 passed in Chromium and 29 in WebKit (the second run was started with `PW_BROWSER=webkit`; the log does not name the browser).
The full suite was not run again after these test-only edits. They were made by the coordinator, and read and found sound by `w3-rev-a` after the commit (notes/REVIEW-FIN.md).

`pages-zoom.spec.ts:303` shows two marks in the log: expected failures, counted as passed.

## Memory (SC-20)
The owner accepted the higher limit on 2026-12-17: today's app + 5.5 MB instead of 4.1. Measured: 1.1 MB over the old limit right after opening, 0.4 MB after typing.

## Open, for the owner's hands in the Mac app
First wheel notch after a jump (WebKit, Page view); trackpad momentum; dragging the scroll bar (HANDTEST 120 to 122; SC-21's hand-tests 2, 3, 4, 15); the View menu's check mark; the page number at zoom 50 and 150; Japanese or Chinese input. INTEGRATION.md has no open "fail": the one fail (CS-4) is closed by the row below it. Its "unknown" rows need the Mac app.

## Correction (2026-12-17, 13:56 EST)
This note first said that all 122 pictures were byte-identical, and the commit message of `d500a12b` still says so. It is 120 of 122: the coordinator's comparison script skipped a differing picture without a word when it could not open it. Found by `w3-pics-a`. The message is left as it is (rewriting history needs the owner's word).
