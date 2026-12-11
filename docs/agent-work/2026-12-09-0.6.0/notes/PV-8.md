# PV-8 notes (task T707, worker b5-pv15) -- CLAIMED, not verified

## What changed
- New `src/research/pdf/search.ts` (+ `search.test.ts`, 10 cases): `SearchHit`, `searchPageText(page, query)`, `searchDocument(doc, query, {signal, limit})`. Query and each page form go through `normaliseText` then `foldForMatch`; both forms are searched (`joined` first); a place both find (same raw start) is one hit, the joined one; hits sorted by raw position; non-overlapping; snippet = up to 40 characters either side of the display text, trimmed; label from `labelFor`. The signal is checked between pages.
- New `src/research/pdf/PdfFindBar.tsx`: `<div role="search">` with the text box (accessible name "Find in this PDF", described by the status), "Previous", "Next" (disabled until there are hits) and the status text (`.pdf-find-status`, `role="status"`).
- `PdfToolbar.tsx`: renders the find bar after the zoom cluster (Tab order: page box, zoom buttons, find box, Previous, Next, Highlight, Remove highlight, scroll area).
- `PdfViewer.tsx`: holds the typed text, the search that was run (`find`: query + current index), `hits` (memo of `searchDocument`, at most 1,000, shown as "1000+"), the jump mark, and the read progress. Enter: a new phrase starts a search (reads the PDF's text first, once per viewer, through `loadDocumentText` with `onProgress`; the status says "Reading text 3 of 12" meanwhile); the same phrase steps on (Shift+Enter steps back); Previous and Next wrap. The current hit is scrolled to a third of the way down the scroll area. Escape clears hits and marks, empties the box and focuses the scroll region. Status: "N of M", "No matches", "Reading text d of t", or "The text of this PDF could not be read.". `currentHit` (PV-7's prop) is now the current hit, so "Highlight" acts on it: it is turned into a `joined` range with `convertRange` (when it was found in `kept`) exactly like a selection; a real selection wins when both exist. A `requestPdfJump` with a `mark` is drawn like the current hit (the text is read first, then the view scrolls to it).
- `PdfPageView.tsx`: `HitLayer` (in this file, as the card says): one `.pdf-hit` per hit (`data-hit`, and `data-hit-current` on the current one) with one block per line, orange swatch from `highlightBackground("orange")`; drawn only while the page is live.
- `pdf.css`: hit-layer rules (z-index 1, under the text layer), the find box shares the page box's rule, the status shares the muted count rule. No spacing declarations; budget entry still 0.
- New `tests/pv-find.spec.ts`: (a) Enter, "1 of 3", `[data-hit-current]` on page index 1; Next goes to index 4; Previous returns; (b) Escape clears marks, empties the box, focuses the region; (c) a MutationObserver (installed before Enter) records that the status said "Reading text n of 12", and afterwards the box's accessible description is "1 of 3"; (d) "No matches", no marks; (e) reader unavailable: no find box; (g) "Highlight" with a current hit stores one record (text = the phrase, page 1); SHOTS. (f) the jump mark is not testable from this page: PV-12's spec case (d) proves it.
- `tests/pv-viewer.spec.ts` (added to the task, Decision 7): case (e) now expects the Tab order Zoom out, Zoom in, Fit width, Find in this PDF, scroll area (a text box shows focus through the shared input rule, not an outline, so the ring check skips INPUT, as the page box was never checked), and the SHOTS flow presses Tab four times (was three) to reach the scroll area.

## Card says / code says (Decision 9)
1. Step 1 wants tests over `documentTextFromPages` built from `textPdf`, `hyphenPdf` and a 300-page text file. The unit tests build pages from hand-made text items (the same way `quoteMatch.test.ts` does): "interpre-/tation", "well-/known", a 300-page document of generated lines; no PDF is extracted in the unit tests. The real-PDF path (extraction, then search) is covered by the Playwright spec (a 12-page `textPdf`).
2. The card's default for a 300-page text read is "batches of 10 with a yield". That batching already lives in `loadDocumentText` (PV-2; one page at a time through the worker, so typing stays free); `searchDocument` itself runs synchronously over the loaded text (the 300-page unit case checks it finishes in under 3 s; it measured a few milliseconds).
3. The card says the toolbar's "Highlight" and (PV-9's) "Capture quote" act on `currentHit`; only "Highlight" exists so far.
4. Previous and Next are disabled while there are no hits (so they leave the Tab order then).
5. An edited box text (not yet searched) does not change the marks; Previous/Next keep stepping the search that was run, and only Enter starts a new one.

## Fail-first
- `search.test.ts` before `search.ts` existed (`node_modules/.cache/personal-word-beta/v6/PV-8-logs/fail-search.log`): "Test Files 1 failed (1) ... Tests no tests".
- Doctored copy (kept form not searched; a scratch copy of `search.ts` and the test, both removed afterwards):
```
× finds well-known in the kept form and wellknown in the joined form, each once
AssertionError: expected false to be true
Tests  1 failed | 9 passed (10)
```
- Spec (a) on the untouched viewer (`PV-8-logs/failfirst-e2e.log`): `getByRole('textbox', { name: 'Find in this PDF' })` -> "Expected: visible ... element(s) not found".

## Checks
- TSC: `npx tsc -b`: no output.
- UNIT: `npm test -- src/research/pdf src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/designTokens.test.ts src/motion.test.ts`: 20 files, 231 tests passed (includes BUDGET and GUARDS).
- E2E (`PV-8-logs/e2e1.log`, slot 2, Decision 10 command, one run): `tests/pv-find.spec.ts tests/pv-highlights.spec.ts tests/pv-viewer.spec.ts tests/pv-policy.spec.ts tests/research-pdf.spec.ts`: 35 passed, none skipped. `pv-policy` (c)'s "no find box in the fallback" assertion now bites and passes.

## Screenshots
Light and dark, Plain and Color, widths 900, 1280, 1600; per width: `rest` (current hit marked), `focus-find` (box focused), `hover-next`. Saved through `testInfo.outputPath` under `node_modules/.cache/personal-word-beta/v6/PV-8/pv-find-SHOTS-<plain|color>-<light|dark>/<palette>-<scheme>-<width>-<state>.png` (36 files; the next run with `--output ...v6/PV-8` empties the folder). Looked at: `plain-light-900-rest.png` and `color-dark-1280-hover-next.png` (orange mark over "the red lantern", "1 of 3", hovered "Next" in faux bold, no fill). Not looked at: the other 34. In dark the mark is a dark amber on the white page (the editor's orange swatch through `light-dark()`), as for the yellow highlights in PV-7.
- Layout note for the reviewer: at 900 px (pane about 315 px wide) the toolbar now wraps to four lines (page and zoom; find; highlight buttons); it stays inside the pane and everything is clickable.

## Mac-only check
- Mac-only check: type a phrase, Enter, Next, Previous: the orange mark follows and the view scrolls to it.
- Mac-only check: open an Arabic PDF, type the word, see a hit (PDF.js reads lam-alef swapped; the search folds both).
- Mac-only check: open a 300-page book PDF and search: the status counts "Reading text n of 300", typing stays smooth, then the hits appear.
- Mac-only check: Escape in the find box returns focus to the PDF and clears the marks.

## Limitations lines
- Search reads the whole PDF's text once per time the PDF is opened (a 300-page book takes a few seconds); a scanned PDF with no text says "No matches".
- Marks for search hits are placed by estimate (character position inside each text item) and can be a few pixels off on proportional fonts.
- Search stops showing hits after 1,000 and says "1000+".

## Chicago output lines
None.

## Document lines
- `docs/user-guide.md`: "Search inside a PDF: type a phrase in the Find box above the PDF and press Enter. The first match is marked in orange; Next and Previous (or Enter and Shift+Enter) move between matches, Escape clears them. Case, curly quotes, line-end hyphens and Hebrew points do not matter. While a match is current, Highlight keeps a mark on it."

## Repair (b5-repair, after b5-rev-b's rejection)
1. **The current hit hid its words.** Two changes:
   - `src/research/pdf/pdf.css`: `.pdf-hit-layer` gets `mix-blend-mode: multiply`, so every hit mark multiplies onto the page: over the white page a fill looks exactly as before, and over the black glyphs it stays black, at any strength. The current hit's fill is now `opacity: 1` (was the worker's 0.75).
   - `src/research/pdf/PdfPageView.tsx`: the current hit's fill colour is `light-dark(<orange highlight light>, color-mix(in srgb, <orange highlight dark> 45%, white))` (from `COLOURS.orange.highlight`, so the orange swatch is kept: the light swatch itself in light, the dark swatch mixed 45% into the white page in dark); the other hits keep `highlightBackground("orange")` at 0.35. 45% is the strongest mix that keeps the words at least as readable as under a PV-7 yellow highlight at 0.4 in dark (worked out below); in light the full swatch already does.
   - Measured from the new close-ups (pixel colours read from the PNGs; text is black in all four, darkest pixel (0, 0, 0)) and contrast ratios (WCAG formula):

     | | light | dark |
     |---|---|---|
     | PV-7 yellow highlight at 0.4 (text vs its background) | 5.98 : 1 | 8.24 : 1 |
     | current hit before (0.75, normal blend) | 1.94 : 1 | 2.58 : 1 |
     | current hit now (black on its fill) | 15.7 : 1 on (255, 217, 168) | 9.0 : 1 on (188, 166, 140) |
     | another hit (black on its fill) | 19.0 : 1 on (255, 242, 225) | 11.1 : 1 on (203, 186, 166) |
     | current fill vs other-hit fill | 1.21 : 1, peach against pale peach | 1.24 : 1, tan against light tan |

     So the words under the current hit are more readable than under a yellow highlight in both themes, and the current hit is still the deeper colour of the two. In dark the difference between current and other hits is smaller than before (the price of readable words); the status ("1 of 3") and the scroll to the current hit still say which one is current.
2. **Highlight pressed twice on one hit.** `src/research/pdf/PdfViewer.tsx`, `highlightSelection`: before storing, if a highlight with the same PDF (`assetId`), holder, page, start and end already exists, nothing is stored. New case `(g2) Highlight pressed again on the same current hit stores nothing new` in `tests/pv-find.spec.ts`: Highlight, Highlight again, Next, Highlight: exactly two records, pages [1, 4].
3. **The find box's focus check.** `tests/pv-viewer.spec.ts` (e): for an INPUT the check now reads the shared input focus rule's real cue: the bottom border colour equals the resolved `--accent` and differs from the top border (still `--line`). Buttons keep the outline/box-shadow check.
- Fail-first for 2 and 3 on a doctored copy outside the shared files: the tree's `src/` (with `index.html`, `vite.config.ts`, `package.json`, `tsconfig.json`, `docs/changelog.md`, and links to `node_modules` and `src-tauri/icons`) copied to my scratch folder (`/private/tmp/claude-502/s/133683773634/scratchpad/b5-repair/pv8-doctored/`), with the new dedupe line removed from `PdfViewer.tsx` and the `input:not([type="checkbox"]):focus-visible` rule removed from `styles.css`; built from there into the slot's out folder and the two cases run (log `PV-8-logs/repair-failfirst.log`):
  ```
  ✘ tests/pv-viewer.spec.ts:121:1 › (e) Tab goes page box, ... each with a focus cue
    Error: Find in this PDF shows a focus ring   Expected: true   Received: false
  ✘ tests/pv-find.spec.ts:136:1 › (g2) Highlight pressed again on the same current hit stores nothing new
    Array [ 1, + 1, 4 ]
  2 failed
  ```
  (The old (e) check passed whatever the box showed, so it would have passed this doctored build.) Item 1 has no automatic test (the reviewer asked for pictures); its evidence is the table above and the close-ups.
- Checks after the repair: TSC (`npx tsc -b`) exit 0, no output. UNIT (`npm test -- src/research/pdf src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/designTokens.test.ts src/motion.test.ts src/palette.test.ts`): 243 passed, 1 failed: `quoteMatch.test.ts` "compares against 300 pages in a few seconds at most" (6072 ms under load; a listed load-flaky test); alone: 21 passed. E2E(`tests/pv-find.spec.ts tests/pv-highlights.spec.ts tests/pv-viewer.spec.ts`, slot 2, log `PV-8-logs/repair-e2e.log`): `30 passed (1.3m)`, none skipped.
- SHOTS re-made by the same SHOTS tests (light/dark, Plain/Color, 900/1280/1600, rest, focus-find, hover-next), plus new close-ups at 1280 of the same words as the current hit and, after Next, as another hit: `<palette>-<scheme>-hit-current.png` and `<palette>-<scheme>-hit-other.png`. Playwright's copies in `node_modules/.cache/personal-word-beta/v6/T707/pv-find-SHOTS-<plain|color>-<light|dark>/` (44 files); kept copies in `node_modules/.cache/personal-word-beta/v6/PV-8-logs/repair-shots/`. What I saw at the current hit: light: "the red lantern" in black on the peach orange swatch, the other hit in black on pale peach; dark: black on a tan (the dark orange swatch mixed into the white page), the other hit black on a lighter tan; `plain-dark-1600-rest.png` shows the whole pane with the tan mark and black words on the white page. Plain and Color are the same at the hit (the palette does not reach the PDF page).
- Mac-only check (added): in dark mode, search a PDF: the words under the current match are black on a tan mark and easy to read; press Next and the previous match turns lighter.
