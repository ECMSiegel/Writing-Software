# HS-9 (T876) -- The comment dialog shows the chosen words (w1d-sonnet-s). CLAIMED, never VERIFIED.

## What changed
- `src/app/ProjectDialogs.tsx`: `NameDialog.quote?: string`; when set and not blank the form's first child is `<p className="panel-help">` with the quote (white space collapsed, cut at 160 characters plus a real "…", in curly quotes). Helper `shownQuote` in the same file.
- `src/App.tsx` `addAnnotation`: one line, passes the already computed `quote` into `setNameDialog`. (Compared to the approved WS-18 copy: only that line differs from it for this card.)
- `tests/comments.spec.ts`: four new tests (short selection and Escape; 300 characters cut at 160 with the ellipsis; 850 x 600 reach of quote, Note, Save, Tab to Save, Save keeps the comment, reopened Escape keeps one comment; a pictures test).
- `src/app/paneWriter.tsx` not edited; TSC passes.
- Default taken for "tasks": the quote shows for any dialog that carries one (comments and tasks with a selection); a task with no selection shows none.

## Fail-first (log `node_modules/.cache/personal-word-beta/v7/HS-9-logs/failfirst.log`, `quote,` line temporarily commented out in `addAnnotation`, then put back by hand)
```
✘  3 ... HS-9: the comment dialog shows the selected words above the Note field; Escape saves nothing (7.6s)
✘  4 ... HS-9: a 300-character selection is shown cut at 160 characters with a real ellipsis (1.5m)
✘  5 ... HS-9: at 850 x 600 with a 300-character selection the quote, the Note field and Save ... (1.5m)
  3 failed / 2 passed (3.4m)
```

## Checks
- TSC `npx tsc -b`: no output. Test tsc command for `tests/comments.spec.ts`: one error, `tests/comments.spec.ts(2,1): TS6133 'setPageView' is declared but its value is never read` -- that import was already unused before this card (git diff shows only my additions); not mine, left alone.
- BUDGET/GUARDS/RATCHET (layoutPrimitives, nativeControls, testEvidence, productName, fileSize): `Test Files 5 passed (5) / Tests 38 passed (38)`.
- E2E (`HS-9-logs/accept.log`): `66 passed (2.4m)`, `status=0`, 0 skipped. Per file passed / skipped / failed: comments 6 / 0 / 0, snapshots-dialog 3 / 0 / 0, features 10 / 0 / 0, my-undo 16 / 0 / 0 (the line-364 flow passes), split-view 31 / 0 / 0.
- Reach check (card): at 850 x 600 with the 300-character selection, the quote, the Note field and Save are inside the window, Tab from the field reaches Save, Save stores the comment (Comments page shows 1), and Escape on a reopened dialog saves nothing.

## Pictures (all opened with Read; `.../HS-9/comments-HS-9-pictures-.../`)
Question: are the chosen words, the Note field and Save all visible together without scrolling the dialog?
- `hs9-echo-2560x1415-light.png` / `-dark.png`: dialog centred over the blurred page; title, `"Echo"` in curly quotes in grey small text, Note label and field, Cancel and Save. Yes, all visible.
- `hs9-long-2560x1415-light.png` / `-dark.png`: the 300-character selection shown as three wrapped lines ending `word...”` (160 characters then the ellipsis), then Note, Cancel, Save. Yes, all visible, no scroll.
- `hs9-echo-850x600-light.png` / `-dark.png`: same dialog, fits with margin around it in the 850 x 600 window. Yes.
- `hs9-long-850x600-light.png` / `-dark.png`: three-line quote, Note field, Save all inside the window (dialog about 380 px tall of 600). Yes, no scrolling needed.

## Mac-only check
The dialog's quote line wraps inside the dialog in the Mac web view.

## Document lines
"The comment dialog shows the words you selected, in quotation marks, above the Note field."
