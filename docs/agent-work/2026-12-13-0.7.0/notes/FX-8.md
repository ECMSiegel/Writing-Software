# FX-8 -- "Used in" lists only citations that are in the text (T829, w1d-sonnet-d)

## What changed
- `src/research/ResearchPanel.tsx`: new `inText(f)` = no `footnoteLocations` given, or it holds the record's id. Used where a source's open panel lists its footnotes (`renderSource`) and in `sourceNotes` (the "N footnotes" count on the row). Nothing is deleted or pruned (a Redo or a snapshot brings the mark back with the same id). The `pendingFocus` effect now also depends on `footnoteLocations`, so Cite here's new note box (record made in one change, mark in the next) still gets the caret.
- `tests/w9-used-in.spec.ts`: 2 cases + 4 screenshot cases (see below).

## Fail-first
Slot run with the filter switched off for one build (log `node_modules/.cache/personal-word-beta/v7/FX-8-logs/run.log`, "FAIL-FIRST"): the new "taken back with Undo" case fails (`1 footnote`/count stays), plus the 4 screenshot cases (count stays 2 where 1 expected): `5 failed`.

## Checks
- TSC `npx tsc -b`: no errors. Test-file tsc (strict, the brief's command) on `tests/w9-used-in.spec.ts`: no output.
- E2E full run (`FX-8-logs/run.log`, "FULL"): `34 passed`, `1 failed` (research.spec.ts:800 "Upload PDF stores a standalone PDF..." -- see coordinator) plus my own two-citation cases, which then failed only because the test typed less than half a second after the first citation (ProseMirror folds those into one undo step). Fixed in the test (`citeAgain` pauses 700 ms), re-run (`FX-8-logs/run2.log`, w9-used-in + research.spec): `29 passed`, `1 failed` (the same Upload PDF case), 0 skipped. w9-research-panel and fx-apa-note-box passed in the full run. Executed new cases: "a citation taken back with Undo leaves ...; Redo brings both back", "two citations of one source: taking the second back leaves exactly the first ...", 4 x "FX-8 screenshots ... <size> <scheme>".
- The caret goes into the new note's box after Cite here: checked in the first new case (`textarea[aria-label="Footnote text"]` focused after Cite here).

## Step 5 (read, nothing changed)
`cited` (`data.sources.filter(s => data.footnotes.some(f => f.sourceId === s.id))`) feeds the Bibliography list (`bibliography({ ...data, sources: cited })`): it DOES count a record with no mark, so a source whose only citation was taken back still appears in the in-panel Bibliography until the record is gone. This meets the card's stop condition ("the Bibliography lists a source whose only citation was taken back"); by the card's default, steps 1-4 only and this finding is recorded. There is no symbol `referenceItems` in this file now; the "Sources cited in footnotes appear here." hint sits next to it.

## Pictures seen (SHOTS, `node_modules/.cache/personal-word-beta/v7/FX-8b/...`)
2560 x 1415 light: before (`used-in-two-2560-light.png`): text "Evidence here.1 More evidence.2", Research panel row "2 footnotes, 0 quotes", Used in lists two Footnote rows. After Cmd+Z (`used-in-one-2560-light.png`): mark 2 gone, row reads "1 footnote, 0 quotes", Used in shows one Footnote row (the first, "Ada Okafor, Coastal Methods (2019).", the same as note 1 at the page foot). The other sizes/schemes (1240 x 840 light/dark, 2560 dark) pass the same count assertions; I looked at the 2560 light pair only.

## Mac-only check
In the Mac app: Cite here twice, Cmd+Z once with the caret in the text: Used in drops to one row and the count to "1 footnote"; Cmd+Shift+Z brings both back.

## Document lines
none.

## For the coordinator
- `tests/research.spec.ts:800` ("Upload PDF stores a standalone PDF with no source, opens beside, survives reload, and removes") fails: the sidebar row "Loose Paper.pdf" under Research is hidden (`.sidebar [data-group="research"] .entry-main`). My change does not touch the sidebar or PDFs; the tree has other uncommitted sidebar/research changes.
- The Cmd+Z in these tests only takes back one step when the steps are >500 ms apart (history folding); a hand test goes at human speed.

## Repair (after the rejection by w1d-rev-c; this section replaces the earlier fail-first and run numbers above)
1. Final spec, citeOnce pauses 700 ms before Cite here and after it (the editor folds edits less than 500 ms apart into one undo step); after Undo the first paragraph's text must equal exactly "Evidence here."; before Undo I record the marker's id and the paragraph's `innerHTML`, and after Redo both must equal. (Step 2 and 3 of the rejection.) The text no longer vanishes with the pause.
2. Fail-first, one slot run on a build with `inText` switched off (file restored at once; the script printed `restored: cmp identical`), final `tests/w9-used-in.spec.ts` (log `node_modules/.cache/personal-word-beta/v7/FX-8-logs/run3.log`, section "FAIL-FIRST"):
   - step-1 case: `Expected substring: "0 footnotes"`, `Received: "Okafor -- Coastal Methods (2019)Book -- 1 footnote, 0 quotes ... Used in1 footnote, 0 quotes ..."` (the count stays 1).
   - two-citation case: `Locator: ... getByLabel('Footnotes from this source').locator('.footnote-item')  Expected: 1  Received: 2`.
   - `2 failed`.
3. Question sent (step 4): `msg --kind question --task T829` to the coordinator with file and symbol (`cited`/`bibliography(...)` in `src/research/ResearchPanel.tsx`, near "const cited ="); default stands, steps 1-4 only.
4. Acceptance run, same log, section "ACCEPTANCE": `tests/w9-used-in.spec.ts tests/research.spec.ts tests/w9-research-panel.spec.ts tests/fx-apa-note-box.spec.ts`: `39 passed`, `1 failed`, 0 skipped. Executed new titles: "a citation taken back with Undo leaves "Used in" and the count; Redo brings both back"; "two citations of one source: taking the second back leaves exactly the first in "Used in""; 4 x "FX-8 screenshots: a source with two citations, before and after the second is taken back <2560x1415|1240x840> <light|dark>". The one failure is `tests/research.spec.ts:800` "Upload PDF stores a standalone PDF with no source, opens beside, survives reload, and removes" (sidebar row hidden; the reviewer says it is the WS-1 tuck, for WS-17 T940): not this card's, not fixed.
5. Pictures, one line each (`node_modules/.cache/personal-word-beta/v7/FX-8-acc/...`):
   - 2560 x 1415 light: before 2 rows ("2 footnotes"), after 1 row ("1 footnote"); mark 2 and its page note are gone, the first citation's row stays.
   - 2560 x 1415 dark: after: "1 footnote, 0 quotes", one Footnote row, text reads "Evidence here.1 More evidence." with only mark 1; the second (mark 2) is gone.
   - 1240 x 840 light: after: "1 footnote, 0 quotes", one row, only mark 1 in the text; second gone.
   - 1240 x 840 dark: before: "2 footnotes, 0 quotes", marks 1 and 2 in the text and two Footnote rows (the second starting below); after pair asserts one row whose `data-research-row` is the first mark's id.
