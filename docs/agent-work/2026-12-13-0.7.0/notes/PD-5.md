# PD-5 -- Find the cause: a find mark stops short when the match is split over two lines (T892)

Workers: agent-c321 (first pass), w1d-sonnet-b (take-over: browser spec widened, slot run, notes). State: in review. CLAIMED (Chromium only, not the Mac app).

## Cause (with numbers)
Suspect (a) of the card. `rectsFor` placed the end of a match by character count (`it.width * (b + 1) / len`). PDF.js reports one text item for a whole line, and the font is proportional, so a match that ends inside a long item lands short or long by the width difference between the average character and the real ones.
- Unit, items with unequal widths: expected right edge 150, old code gave 110.82.
- Browser, real PDF.js text layer (Helvetica test PDF), mark right edge against a DOM `Range` over the same letters: old code was 3.76 px short for "known resource" (and for the split "well-known resource", whose last mark is that same stretch of line 2). "committee and more" (ending mid-line) was within 1.5 px on the old code. So the fault is not only about split matches: it is any match that ends inside a long item whose letters are wider or narrower than the average. (b) and (c) of the card were not the cause: the hyphen/line-end mapping was right (the mark starts and ends on the right words).
`normalise.ts` and `search.ts` were not touched.

## What changed
- `src/research/pdf/pageText.ts`: `PdfTextItem` gets an optional `fontFamily`; new `textOffset(item, offset)` measures the text before the offset in a canvas with the item's font, scales the ratio to the item's PDF width, and falls back to the character-count interpolation when no font is known or no canvas is available. `rectsFor` uses it for both ends of a rect (about 14 lines).
- `src/research/pdf/documentText.ts`: passes `content.styles[item.fontName]?.fontFamily` into each item.
- `src/research/pdf/pageText.test.ts`: new case "uses measured font widths for the end of a range inside a PDF text item".
- `tests/pd-find-split.spec.ts`: three cases (split "well-known resource", unsplit "known resource", mid-line "committee and more") compare the current hit's last mark with a DOM Range over the real letters (within 1.5 px), plus two SHOTS tests (light, dark).

## What it does not cover
A font PDF.js cannot give a family for, or a browser without canvas text measuring, keeps the old interpolation (a mark can still be off by up to a letter). Kerning and ligatures inside the measured stretch are measured by the canvas, not by the PDF's own spacing; the width is rescaled to the PDF's item width so only the shape inside an item can differ. Right-to-left and vertical text were not tried.

## Fail-first
Run with `pageText.ts` and `documentText.ts` put back to their HEAD text for the run (my new tests and spec kept), then restored by hand (the run script copies the saved files back).
- UNIT `npm test -- src/research/pdf/pageText.test.ts`: `Tests  1 failed | 11 passed (12)`; `expect((rect[0] + rect[2]) * SIZE.width).toBeCloseTo(150, 1)` failed.
- E2E `tests/pd-find-split.spec.ts` (log `node_modules/.cache/personal-word-beta/v7/PD-5-logs/failfirst.log`): `2 failed` -- "find mark ends at the real end of the text: well-known resource" and "... known resource"; `Expected: < 1.5  Received: 3.7589111328125`; `3 passed` (the mid-line case and both SHOTS); `failfirst exit 1`.

## Checks
- TSC `npx tsc -b --pretty false`: no output before my last edits (a later run showed only `src/App.tsx(136,10) 'ASIDE_MIN'`, another task's file).
- Test TSC (the Decision-35 command) on `tests/pd-find-split.spec.ts`: exit 0, no output.
- UNIT `npm test -- src/research/pdf/pageText.test.ts src/research/pdf/search.test.ts src/research/pdf/normalise.test.ts`: `Test Files  3 passed (3)`, `Tests  38 passed (38)`.
- E2E (slot 2, log `PD-5-logs/e2e.log`): `tests/pd-find-split.spec.ts tests/pv-find.spec.ts tests/pv-highlights.spec.ts` -> `25 passed (1.2m)`, `e2e exit 0`, none skipped. New cases: "find mark ends at the real end of the text: well-known resource", "...: known resource", "...: committee and more", "SHOTS: split find mark, light", "SHOTS: split find mark, dark".
- GUARDS and RATCHET: see the PD-4 and PD-1 runs of the same session (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` 33 passed; `src/fileSize.test.ts` 2 passed).

## Pictures (2560 x 1415, saved under `node_modules/.cache/personal-word-beta/v7/PD-5/` after, `.../PD-5-ff/` before = the untouched code)
`pd-find-split-SHOTS-split-find-mark-{light,dark}/`: `split-hit-*`, `split-hit-window-*`, `split-hit-selected-*` (the same words then selected in the text layer). Question: does the yellow mark end where the selected text ends? What I saw (light, selected): before, the mark under the selection on line 2 stops a few pixels inside the blue selection; after, the mark and the selection end on the same edge after "resource". The dark pair was taken the same way and not inspected separately (same code path; the numbers above are the evidence).

## Mac-only check
In the built app open a PDF whose text is in a proportional font (a book scan with text, or an article), find a phrase of three or more words that ends inside a long line, and check the mark ends at the last letter. Do the same for a phrase that wraps over a hyphen.

## Document lines
(superseded by the Repair section below)

## Progress (w1d-opus-c, repair of the rejection by w1d-rev-b)
- Items 1 and 3 done in `src/research/pdf/pageText.ts`: one module-level 2D context made on first use and reused; the font is `<size>px <family>` with a generic keyword (serif, sans-serif, monospace, cursive, fantasy, system-ui) unquoted as the PDF.js text layer sets it, any other name quoted. New unit case in `pageText.test.ts`; the existing measured-width case now shares one stand-in context (the module keeps its context).
- Item 2: `tests/pd-find-split.spec.ts` now asserts < 1 px and prints each residual. Item 6: two close-ups per scheme added (mark alone, mark with the words selected). One slot run queued (log `v7/PD-5-logs/e2e-r2.log`): before build (HEAD files, restored at once), then the card's E2E.

## Repair (w1d-opus-c) -- the six items of w1d-rev-b's rejection
CLAIMED, Chromium only.

### What changed
- Item 1, `src/research/pdf/pageText.ts`: the canvas font is now `<size>px <family>` with the family written the way the PDF.js text layer writes it: a generic keyword (`serif`, `sans-serif`, `monospace`, `cursive`, `fantasy`, `system-ui`) unquoted, any other name quoted (an unquoted name with spaces would be refused by the canvas and leave the previous font in place). PDF.js gives `styles[fontName].fontFamily` = the font's `fallbackName`, so in practice it is one of the generic keywords.
- Item 3: one 2D context made on first use and kept at module level (`measureContext`), the font set per item; no canvas per call.
- `src/research/pdf/pageText.test.ts`: new case "measures in the family the text layer uses: a generic keyword unquoted, a real name quoted" (expects `12px sans-serif`, `12px monospace`, `12px "Test Font"` on the context). Because the module keeps one context, both canvas cases share one stand-in context (`fakeContext`, `stubCanvas`); the old case's assertion is unchanged.
- Item 2, `tests/pd-find-split.spec.ts`: < 1 px (card step 1) for all three cases, and each residual printed.
- Item 6: two close-ups per scheme, 140 x 60 px around the end of "resource" on line 2 (`split-hit-end-closeup-*`: the mark alone; `split-hit-selected-end-closeup-*`: the mark with the same words selected in the text layer).
- `documentText.ts` unchanged by this repair.

### Fail-first (item 1's unit case)
`pageText.ts` with the font line put back to `JSON.stringify(it.fontFamily)` (restored from a copy, `cmp` equal):
```
     × measures in the family the text layer uses: a generic keyword unquoted, a real name quoted 10ms
AssertionError: expected [ '12px "sans-serif"', …(2) ] to deeply equal [ '12px sans-serif', …(2) ]
      Tests  1 failed | 12 passed (13)
```

### Before and after in the browser (one slot run, log `node_modules/.cache/personal-word-beta/v7/PD-5-logs/e2e-r2.log`)
The script built the untouched files (`git show HEAD:` of `pageText.ts` and `documentText.ts`), put the fixed files back at once (`RESTORED fixed files (cmp equal)`), ran the spec on that build (output `v7/PD-5-ff`), then rebuilt and ran the card's E2E (output `v7/PD-5`).
Before (HEAD):
```
RESTORED fixed files (cmp equal)
BEFORE-BUILD-EXIT=0
  ✘  1 tests/pd-find-split.spec.ts:47:3 › find mark ends at the real end of the text: well-known resource (7.6s)
  ✘  2 tests/pd-find-split.spec.ts:47:3 › find mark ends at the real end of the text: known resource (8.0s)
PD-5 residual committee and more: 0.628 px
    Expected: < 1
    Received:   3.7589111328125
  2 failed
  3 passed (34.0s)
BEFORE-RUN-EXIT=1
```
After, E2E `tests/pd-find-split.spec.ts tests/pv-find.spec.ts tests/pv-highlights.spec.ts`:
```
PD-5 residual well-known resource: 0.025 px
PD-5 residual known resource: 0.025 px
PD-5 residual committee and more: 0.018 px
  25 passed (55.8s)
E2E-EXIT=0
```
Residuals (item 2): before 3.759 / 3.759 / 0.628 px, after 0.025 / 0.025 / 0.018 px. Executed and skipped by file: `tests/pd-find-split.spec.ts` 5 passed (3 edge cases, 2 SHOTS), 0 skipped; `tests/pv-find.spec.ts` and `tests/pv-highlights.spec.ts` the rest of the 25, 0 skipped.

### Checks on the final files (log `PD-5-logs/checks-r3.log`, run after the slot run's restore)
- TSC `npx tsc -b`: `tsc-exit=0`, no output.
- GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files  3 passed (3)`, `Tests  33 passed (33)`.
- RATCHET `npm test -- src/fileSize.test.ts`: `Test Files  1 passed (1)`, `Tests  2 passed (2)`.
- UNIT `npm test -- src/research/pdf/pageText.test.ts src/research/pdf/search.test.ts src/research/pdf/normalise.test.ts`: `Test Files  3 passed (3)`, `Tests  39 passed (39)`, none skipped; the two canvas cases:
```
 ✓ src/research/pdf/pageText.test.ts > rectsFor > uses measured font widths for the end of a range inside a PDF text item 1ms
 ✓ src/research/pdf/pageText.test.ts > rectsFor > measures in the family the text layer uses: a generic keyword unquoted, a real name quoted 3ms
```
- Spec tsc (the brief's full command) on `tests/pd-find-split.spec.ts`: exit 0, no output.

### Pictures (item 6), 2560 x 1415; before = `v7/PD-5-ff/...`, after = `v7/PD-5/...`, folders `pd-find-split-SHOTS-split-find-mark-{light,dark}/`
Start: the split PDF open beside, "well-known resource" found. Question: does the mark end where "resource" ends?
- `split-hit-end-closeup-light`: before, the mark stops inside the word, the final "e" of "resource" is outside it; after, the mark ends just past the "e". Opened both.
- `split-hit-end-closeup-dark`: the same as light: before, the "e" is outside the mark; after, inside. Opened both.
- `split-hit-selected-end-closeup-light`: before, the blue selection runs on past the end of the mark (over the "e"); after, the mark and the selection end on the same edge. Opened both.
- `split-hit-selected-end-closeup-dark` (after only opened): the mark and the selection end on the same edge after "resource".
- The page-size pictures (`split-hit-*`, `split-hit-window-*`, `split-hit-selected-*`) are still taken; at that size a 3 px difference is not visible, so the close-ups answer the question.

### What it does not cover (item 4, corrected)
The mark is placed by measuring the item's text in PDF.js's generic fallback family (sans-serif, serif or monospace) at the item's size and scaling it to the item's width in the PDF; it is not the PDF's own embedded font. Where an embedded font's letter shapes differ from the generic face the end can still be off by a fraction of a letter. Where no family is known, or there is no canvas, the old character-count placing stays (off by up to a letter). Kerning and ligatures are the generic face's. Right-to-left and vertical text were not tried.

### Mac-only check
In the built app (WebKit), open a PDF in a proportional font and one in a monospaced font; find a phrase ending inside a long line, and one across a hyphenated line end; the mark should end on the last letter in both PDFs.

### Document lines (item 4, replaces the earlier line)
`docs/limitations.md`: "A find mark in a PDF is placed by measuring the line in a standard font of the same kind (serif, sans serif or monospaced) and fitting it to the line's width; with an unusual embedded font its end can be off by part of a letter, and where the kind of font is unknown, by up to a letter."
