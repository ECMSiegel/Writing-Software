# PV-7 notes (task T706, worker b5-pv15) -- CLAIMED, not verified

## What changed
- New `src/research/pdf/selectionAnchor.ts` (+ `.test.ts`, 5 cases): `chooseOccurrence(page, selected, hint)`. The selected string is normalised in three spellings (as selected, line-end hyphen joined, line-end hyphen kept), looked up in `joined` then `kept`; several copies: nearest to `hint` by the first rectangle's top-left.
- New `src/research/pdf/HighlightLayer.tsx`: `HighlightLayer`, `highlightBackground(name)` (light-dark pair as a React style), type `DrawnHighlight`. One focusable element per highlight (`data-highlight-id`, `role="button"`, `tabIndex=0`, `aria-label` "Highlight: " + first 40 characters), one block per line (percent positions) with a fill at opacity 0.4 (yellow swatch). Delete or Backspace removes it; focus selects it. The layer has `pointer-events: none`.
- `PdfPageView.tsx`: renders `HighlightLayer` while the page is live and has highlights (new props `highlights`, `selectedId`, `onSelectHighlight`, `onRemoveHighlight`).
- `PdfViewer.tsx`: `highlights`/`onHighlightsChange` now typed with `PdfHighlight` (ruling 40). The PDF's text is read through `loadDocumentText` once per viewer and only when needed (the PDF has highlights, or the writer first selects something inside the viewer); aborted on unmount. Stored highlights are resolved per page with `resolveHighlight` and drawn; nothing is written back. A `selectionchange` listener keeps the usable selection (both ends inside one `.pdf-page` of this viewer, found in that page's text; a `kept`-only match goes through `convertRange` to `joined`). "Highlight" builds the record with `makeHighlight` and adds it through `onHighlightsChange` + `addHighlight` (cap: list unchanged and the notice "This PDF has the most highlights it can hold."), then clears the selection. A plain click (nothing selected) on a mark makes it current; "Remove highlight" and Delete use `removeHighlight`; after a removal focus goes to the scroll region.
- `PdfToolbar.tsx`: buttons "Highlight" (enabled with a usable selection, or while `currentHit` -- the prop PV-8 fills -- is set) and "Remove highlight", both with `onMouseDown preventDefault` so a click keeps the selection; a `role="status"` notice span; exported type `CurrentHit`.
- `PdfPane.tsx` (added to the task: `files add`): `highlightsFor(...)` is memoised on `research?.highlights` and the asset id, so the viewer gets the same array until something changes.
- `pdf.css`: layer rules; `.textLayer` z-index 1 -> 2 so the highlight layer (z-index 1) sits between canvas and text (both under 10; no spacing declarations).
- New `tests/pv-highlights.spec.ts`: (a) triple-click + Highlight draws a mark and stores one record (text, page 0, assetId, rects, context); (b) after a reload the mark is drawn again; (c) Tab reaches the mark, Delete removes it and the record; (c2) Remove highlight after a click on the mark; (d) Highlight disabled with no selection and after a drag across blank page; SHOTS (plain/color x light/dark x 900/1280/1600: rest, focus-highlight, hover-remove).

## Card says / code says (Decision 9)
1. Step 5 says draw from `rectsFor` of the resolved range; D7 says a new highlight's rectangles are the selection's and the estimate is for re-found ones. Done: stored `rects` are used when `resolveHighlight` says `offsets` and they are non-empty; `rectsFor` otherwise (re-found ranges, or empty cache). Never drawn when `resolveHighlight` returns null or the text has not loaded.
2. The card's Files list did not hold `src/research/PdfPane.tsx`; added with `files add` for the `useMemo` above.
3. `window.getSelection().toString()` rectangle merging: `getClientRects()` returns element boxes and text boxes; rectangles under 0.5 px, taller than 10 percent of the page, or outside the page box are dropped, the rest merged per line. Not a stop case: rectangles were returned in Chromium.
4. After a highlight is made, the selection is cleared and "Highlight" goes back to disabled (so the same range is not added twice).
5. In the spec, `page.mouse.click(0, 0)` hits the "Projects" tab: a blank spot in page 1's left margin is clicked instead.

## Fail-first
- `selectionAnchor.test.ts` before the module existed (`node_modules/.cache/personal-word-beta/v6/PV-7-logs/fail-unit.log`): "Test Files 1 failed (1) ... Tests no tests", exit 1. After: 5 passed.
- Spec (a) on the untouched viewer (`PV-7-logs/failfirst-e2e.log`): 
```
1) tests/pv-highlights.spec.ts:78:1 › (a) selecting a line and pressing Highlight draws a mark and saves a record
    Error: expect(locator).toBeEnabled() failed
    Locator: getByRole('navigation', { name: 'PDF controls' }).getByRole('button', { name: 'Highlight', exact: true })
    Error: element(s) not found
```

## Checks
- TSC: `npx tsc -b`: no output.
- UNIT: `npm test -- src/research/pdf src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/designTokens.test.ts src/motion.test.ts`: 18 of 19 files pass; `quoteMatch.test.ts` "compares against 300 pages" failed once at 12.5 s with the Mac busy (listed as a busy-only test) and passes alone (21 passed). BUDGET (`pdf.css` still 0), GUARDS included.
- E2E, run 1 (`e2e1.log`): `tests/pv-highlights.spec.ts tests/pv-viewer.spec.ts tests/pv-policy.spec.ts tests/research-pdf.spec.ts`: all of pv-viewer (10), pv-policy (4) and research-pdf (2) passed; pv-highlights (a), (c), (d) passed; (b), (c2) and SHOTS failed from test faults (the click at (0,0); after a reload the app restores the open PDF pane by itself and the spec clicked Research again). I stopped that run at 12 minutes (own process) after the SHOTS timeouts. Spec fixed.
- E2E, run 2 (`e2e2.log`, slot 2, exact Decision 10 command): `tests/pv-highlights.spec.ts`: 9 passed (a, b, c, c2, d, four SHOTS). pv-viewer, pv-policy and research-pdf were not re-run after the spec fix (product code did not change between the runs).

## Screenshots
Light and dark, Plain and Color, widths 900, 1280, 1600; per width: `rest`, `focus-highlight`, `hover-remove`. Saved through `testInfo.outputPath` under `node_modules/.cache/personal-word-beta/v6/PV-7/pv-highlights-SHOTS-<plain|color>-<light|dark>/<palette>-<scheme>-<width>-<state>.png` (36 files; Playwright empties that folder at the next run with `--output ...v6/PV-7`). Looked at: `plain-dark-1280-focus-highlight.png` (mark in olive tint on the white page, accent ring round it, "Remove highlight" enabled, "Highlight" muted) and `plain-light-900-rest.png` (pale yellow mark; the new buttons wrap to a third line in the narrow pane). Not looked at: the other 34.
- For the reviewer: in dark mode the page stays white, but `light-dark()` picks the dark tint (#5c4d00 at 0.4), so the mark reads olive on white. It is the card's rule (the editor's yellow swatch); not changed here: a visible choice for the owner.

## Mac-only check
- Mac-only check: select a line of a PDF with the mouse, press Highlight, quit and reopen the app: the mark is there.
- Mac-only check: marks sit on the selected words (rectangles come from the selection, so on proportional fonts they should match; a re-found mark uses the estimate and may be a few pixels off).
- Mac-only check: clicking "Highlight" keeps the selection in the Mac web view (mouse down is cancelled on the button); if it clears, the button does nothing.
- Mac-only check: Tab reaches a mark, Delete removes it; the focus ring shows in light and dark.

## Limitations lines
- A selection across two pages, or text the PDF stores in a different order, cannot be highlighted (the button stays disabled).
- A mark that is re-found at another place (the PDF text changed) is placed by estimate and can be a few pixels off on proportional fonts.
- In dark mode the highlight is an olive tint on the white page.

## Chicago output lines
None.

## Document lines
- `docs/user-guide.md`: "In a PDF beside your writing, select some words and press Highlight to keep a mark on them. Marks come back whenever you open the PDF. Click a mark (or Tab to it) and press Remove highlight or Delete to take it away. The PDF file itself is never changed."
