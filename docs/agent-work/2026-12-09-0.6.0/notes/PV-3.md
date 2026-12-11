# PV-3 notes (task T699, worker b3-pv3) -- CLAIMED, not verified

## What changed
New files under `src/research/pdf/`, plus one line in `src/layoutBudget.json` (`"src/research/pdf/pdf.css": 0`, between `note-peek.css` and `research.css`):
- `viewerMath.ts` (+ `viewerMath.test.ts`): `ZOOM_STEPS`, `nextZoom`, `fitPercent`, `scaleFor`, `livePages`, `drawScale`.
- `PdfViewer.tsx`: `PdfViewer(props)` with the Interfaces props (`projectId, assetId, name, holderId, bytes, onUnavailable?, highlights, onHighlightsChange?, onCapture?`; the last three and `projectId/assetId/name/holderId` are accepted and unused here), and an exported hook `usePdfZoom(base, availableWidth)` returning `{percent, fitting, zoomBy, fitWidth}` for PV-4's toolbar (nothing calls `zoomBy`/`fitWidth` yet). It opens the document only through `openPdfDocument` (PV-2), reads page 1's size (every placeholder starts at it), shows `Loading PDF…` in `.pdf-pane-loading` while opening, calls `onUnavailable` on any open error, destroys the document with `doc.loadingTask.destroy()` when the bytes change or the viewer goes away. One `IntersectionObserver` (root = scroll area, `rootMargin: 100% 0 100% 0`, i.e. one screen) over every page box, one rAF-throttled scroll listener on the scroll area, and a `ResizeObserver` for the width. A page is drawn when it comes within one screen and is released when it is more than 3 pages from the page nearest the top; drawn pages are always inside `livePages(nearest)`, so at most 7 are live (D4 said 9) whatever the observer reports. A zoom change re-draws only live pages and keeps the page nearest the top (and the fraction of it above the top edge) in place. Zoom starts as fit width: `fitPercent(scroll width minus the list's own side padding, page 1 width)`.
- `PdfPageView.tsx`: one page box (`data-page-index`), memoised. When live: fresh canvas sized at `drawScale`, `page.render`, text layer (`new pdfjs.TextLayer(...)`), `--scale-factor` and `--total-scale-factor` set to the CSS scale (the library's own `setLayerDimensions` reads `--total-scale-factor`; checked in `legacy/build/pdf.mjs`). A redraw is made in a hidden layer and swapped in when finished, so the page does not go blank on zoom. Release: cancel render and text layer, wait for the render to settle, canvas width 0, remove, `page.cleanup()`. Late results after a release or zoom are dropped (cancelled flag).
- `pdf.css`: flat rules only (no nested CSS, so the budget guard sees every declaration): `.pdf-viewer`, `.pdf-scroll`, `.pdf-pages`, `.pdf-page`, `.pdf-page-draw`, `.textLayer` rules copied from `node_modules/pdfjs-dist/web/pdf_viewer.css` (not `.highlight`, `.endOfContent`, `.selecting`, `.selectionRendering`, `.textLayerImages`: none is created here and `.highlight` carries margin/padding). Spacing: the page list is `className="panel gap-4"` (padding and gaps from the primitives). The list is `width: max-content; min-width: 100%` with `align-items: safe center` (a `center` fallback line before it), so a zoomed page is centred when narrower than the area and scrolls from its left edge when wider. Selection is `color-mix(in srgb, var(--accent) 30%, transparent)` (translucent: the text is transparent, an opaque `--selection` would cover the glyphs). The placeholder box is `var(--paper)`; the drawn canvas is white (PDF.js paints white) in both themes. No z-index of 10 or more (the text layer is 1).

## Card says / code says (Decision 9)
1. Step 4: `page.render({canvasContext, viewport})`. Code: the installed `RenderParameters` (`types/src/display/api.d.ts:399`) has `canvas` as the required key and `canvasContext` optional/deprecated. Used `page.render({ canvas, viewport })`. This is the card's own "Stop and ask" case ("use the form the installed types ask for and note it"): no stop needed.
2. Interfaces: `highlights: PdfHighlight[]`. `PdfHighlight` is not in `src/research/types.ts` yet (PV-5 is still to add it; `highlightShape.ts` already imports it from there). Typed `highlights: readonly unknown[]` and `onHighlightsChange?: (next: (all: any[]) => any[]) => void` with a comment; PV-7 or PV-5's follow-up should tighten it. A caller passing `highlights={[]}` and the real function type compiles either way.
3. D4 says "at most 9 pages are live"; the card's `livePages` is nearest -3 to +3 (7). Both hold (7 <= 9). PV-4's case (d) asserts at most 9.
4. Card step 5 says zoom "keeps the page nearest the top in place". Done with a remembered anchor (page index and fraction), updated on every scroll/observer tick and applied in a layout effect when the percent changes (also when a resize changes the fit percent).
5. Card step 8 (largest number of live pages with a 300-page file): not measured, no harness was built. PV-4's spec case (d) is the proof.
6. The component code was not run in a browser by this card (the card says PV-4's spec proves component behaviour); only type-checked, guarded and the pure math tested.

## Fail-first
- `viewerMath.test.ts` written first and run before `viewerMath.ts` existed (`node_modules/.cache/personal-word-beta/v6/PV-3-logs/fail1.log`): "Test Files 1 failed (1) ... Tests no tests" (import of `./viewerMath` unresolved), exit 1.
- After `viewerMath.ts`: 7 tests passed (`green1.log`).
- Doctored copy (`livePages` returns every page): 
```
FAIL  src/research/pdf/viewerMath.test.ts > viewerMath > keeps the pages near the nearest one
AssertionError: expected [ Array(100) ] to deeply equal [ 7, 8, 9, 10, 11, 12, 13 ]
Tests  1 failed | 6 passed (7)
```
  Restored by hand; `cmp` against the saved copy showed identical.

## Check output
- UNIT(`src/research/pdf/viewerMath.test.ts`), BUDGET (`src/layoutPrimitives.test.ts`, new file at 0, no number raised), GUARDS (`nativeControls`, `testEvidence`, `productName`) and `src/designTokens.test.ts src/motion.test.ts`: 7 files, 72 tests passed (`checks.log`).
- TSC (`npx tsc -b`, `tsc1.log`): one error, `src/organization/replaceAll.ts(178,47): error TS18048: 'place' is possibly 'undefined'` -- file held by b3-ed5 (T693, ED-5, in progress), not mine; no error in `src/research/pdf/` or the budget file.

## Screenshots
none (nothing mounts the viewer yet; PV-4 adds the pane, the toolbar and the SHOTS).

## Mac-only check
- Mac-only check: pages draw; text selects (open any PDF once PV-4 lands; select a word and copy it).
- Mac-only check: after a zoom step the page nearest the top stays under the pointer area; no blank flash while a page redraws.
- Mac-only check: if the text layer shows blank or wrong glyphs in the app, set `DISABLE_FONT_FACE` to true in `src/research/pdf/pdfjs.ts` (PV-2's one-line switch).
- Mac-only check: `align-items: safe center` is supported in the Mac web view (if not, a page wider than the area is centred with its left edge cut; the preceding `center` line is the fallback).

## Limitations lines
- Pages of a different size from page 1 are laid out at page 1's size until they first draw; the pages below may then shift a little.
- At most 7 pages are drawn at a time; a page far from the one on screen is a blank box until it comes within a screen of view.

## Document lines
none from this card.
