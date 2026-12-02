# MY44a -- small written defects, research (T391, agent-025f, Claude Code (Haiku))

## Defect 82 -- PDF removed while open beside leaves an alert (NOT FIXED here)
- Checked: `src/research/PdfPane.tsx:33` shows "This PDF is not stored in this project." when `source.pdf` is missing. `src/App.tsx:3039` shows the same alert when `splitPdfSource` is missing.
- Root cause (per docs/limitations.md:82): `prune()` in `src/split.ts:132-144` checks that the source still exists, not that it still has a PDF, so the right pane is kept.
- The fix belongs to `src/split.ts` (prune) and `src/App.tsx` (the PDF pane). Neither is a registered path of T391. Not changed here. Sent to the coordinator with the exact change (see message log).

## Defect 83 -- PDF size shown only in KB (FIXED)
- Test: `tests/my-defects-research.spec.ts` "a PDF of several megabytes is sized in MB, not KB" (2 MiB file, expects "2.0 MB").
- Failing output before fix (MY44a-fail.log): `Expected: "2.0 MB"  Received: "2048.0 KB"`.
- Change: `src/research/SourceForm.tsx` around line 180: sizes of 1 MiB or more now show MB with one decimal.
- Passing output after fix: `1 passed (3.8s)`.

## Defect 43 -- "Cite here" focus lands in the Page field (NOT CHANGED: owner decision)
- Checked: `src/research/CitationCard.tsx:77-78` and `:102` send focus to the Page field after Cite here.
- `docs/design-system.md:386` writes this as a decision ("After Cite here, focus goes to the card's own Page field (wave 7)"). `docs/changelog.md:83` and `docs/user-guide.md:46` describe the older behaviour (the footnote text field).
- The plan says to stop and ask when a defect is a written decision. Left as it is. Question sent to the coordinator.

## Other checks
- `npx tsc -b`: fails with errors in other tasks' files (for example `src/actions/menuModel.test.ts`, `src/organization/groups.test.ts`). No error in any T391 file.
- `npm run build` (which runs tsc first) failed on the same unrelated error, so the spec was run after `npx vite build` (rc=0).
- Playwright spec: `tests/my-defects-research.spec.ts` 1 passed.
