# PV-4 notes (task T700, worker b3-pv3) -- CLAIMED, not verified

## What changed
- `src/research/pdf/jump.ts` (+ `jump.test.ts`): the in-memory jump store (`PdfJump`, `requestPdfJump`, `takePdfJump`, `subscribePdfJump`); nothing is saved.
- `src/research/pdf/PdfToolbar.tsx`: `<nav aria-label="PDF controls">`: a text box `aria-label="Page"` (shows `pageCaption` of the page nearest the top; typing a label or number and Enter goes there through `indexForLabel`; an unknown entry, Escape or leaving the box puts the current value back), "of N", text buttons "Zoom out", "Zoom in", "Fit width", and the percent as text.
- `src/research/pdf/PdfViewer.tsx`: mounts the toolbar above the scroll area; reads `getPageLabels()` once (through `usableLabels`); keeps the page nearest the top in state (set by the PV-3 measure function, so the scroll handler is the one rAF-throttled listener of PV-3); the scroll area is `role="region"`, `tabIndex=0`, `aria-label="PDF: <name>"`; the root carries `data-pdf-worker-mode={pdfWorkerMode()}` once the document is open; `goToPage(index)`; subscribes to `subscribePdfJump(holderId)` and calls `takePdfJump(holderId)` once when the document is ready (the jump's `mark` is ignored: PV-8's). Reviewer's note from T699 done: if `getPage(1)` or `getPageLabels` throws after `openPdfDocument` succeeded, the document is destroyed (`loadingTask.destroy()`) before the error goes on.
- `src/research/PdfPane.tsx`: same name and required props; same `storage.readPdf` read with the same `disposed` guard, same missing alert, same `Loading PDF…` line; once it has the bytes it renders `PdfViewer` (`highlights={[]}`); on `onUnavailable` it renders a wrapper `data-pdf-worker-mode="none"` with the muted line "Text tools need the PDF reader, which did not start here." above the old `<iframe className="pdf-pane-frame" title="PDF: <name>">` built exactly as before (bytes copy, `createObjectURL`, revoked on unmount).
- `src/research/pdf/pdf.css`: toolbar rules (no spacing declarations), the focus ring of the scroll area (`outline: var(--focus-ring)`, offset inward). Budget entry stays 0.
- Specs: new `tests/pv-viewer.spec.ts`. Rewritten: `tests/research-pdf.spec.ts`, `tests/research.spec.ts`, `tests/sidebar-selection.spec.ts`: each `iframe[title="PDF: <name>"]` became `[role="region"][aria-label="PDF: <name>"]`; the case that read the frame's blob `src` now asserts the viewer region is gone after its pane closes. These three specs uploaded a broken stand-in "PDF" (`%PDF-1.4 ... %%EOF`, no pages) that the new reader cannot open; they now upload a real one made in the spec with `textPdf` (an import from `src/research/pdf/testPdfs`).

## Card says / code says (Decision 9)
1. Card step 4: the toolbar is built from `.bar` and `.cluster gap-2`. `.bar` has a fixed `height`, so in a pane of about 315 px (a 900 px window with the sidebar open) the zoom buttons ran out of the window and Playwright could not click "Fit width" (first browser run: "element is outside of the viewport"). The card's "Stop and ask" for this case is "the toolbar cannot fit a 900 px window without a spacing rule not in the primitives": it can, with primitives only. Used `.panel` holding one `.row gap-2` that has `flex-wrap: wrap` (CSS in `pdf.css`, no spacing declaration), so at a narrow pane the zoom buttons drop under the page box. At 1280 and 1600 the toolbar is one line. The default "none -- must ask" does not apply because the stop condition is not met.
2. Card step 3 case (e) says "each shows a focus ring (`outline-style` is not none, or a box-shadow is set)". The page box's own focus cue is the shared input rule (accent bottom border); case (e) asserts the ring on the three buttons and the scroll area only, as the card lists them.
3. The Zoom buttons are not `disabled` at the ends (50 and 300): `nextZoom` stays at the end, and a disabled button leaves the Tab order (a first version disabled them and the zoom-step test hung on a disabled button).
4. A PDF that PDF.js cannot open at all (damaged, or password-protected) also goes to the old frame with the line "Text tools need the PDF reader, which did not start here." (`onUnavailable` has no argument, so the pane cannot tell a refused reader from a bad file). For a password-protected PDF the old frame lets the browser ask for the password; the line is then not quite true. Not changed (card text).
5. Case (d) presses Page Down 25 times and then End instead of Page Down all the way to page 300.
6. At a 900 px window the pane is about 315 px wide and "Fit width" is clamped at 50 percent, so a Letter page (408 px at 50 percent) is wider than the pane: only its left part shows and the area scrolls sideways. Not changed (zoom steps 50 to 300 are D4's).

## Fail-first
- `jump.test.ts` before `jump.ts` existed (`node_modules/.cache/personal-word-beta/v6/PV-4-logs/fail-jump.log`): "Test Files 1 failed (1) ... Tests no tests", exit 1; after: 3 passed (`green-jump.log`).
- Spec case (a) on the old pane (I put the old `PdfPane.tsx` back for this one run, then my version back, `cmp` identical; `failfirst.log`):
```
✘  1 tests/pv-viewer.spec.ts:49:1 › (a) the pane shows page boxes and a canvas, not an iframe, and the reader runs in a worker
  Expected: visible
  - Expect "toBeVisible" locator('[role="region"][aria-label="PDF: labelled.pdf"]') with timeout 5000ms
  1 failed
```

## Check output
- TSC: `npx tsc -b` exit 0 (`tsc4.log`, after the last product edit).
- UNIT: `jump.test.ts`, `viewerMath.test.ts` pass; BUDGET (`layoutPrimitives`, pdf.css at 0), GUARDS (`nativeControls`, `testEvidence`, `productName`), `designTokens`, `motion`: 8 files, 75 tests passed (`unit.log`).
- E2E, run 2 (`e2e2.log`; before the (c) fix and the toolbar edit below): `tests/pv-viewer.spec.ts tests/research-pdf.spec.ts tests/research.spec.ts tests/sidebar-selection.spec.ts tests/my-research.spec.ts tests/w9-open-beside.spec.ts tests/split-view.spec.ts tests/my-third-pane.spec.ts`: 110 passed, 4 skipped (the three-pane shots, skipped by the spec itself), 1 failed: case (c), my own test bug (it pressed "Zoom out" twice and the second press hit a disabled button at 50 percent). Fixed in the spec and by item 3.
- E2E, run 3 (`e2e3.log`, final tree): `tests/pv-viewer.spec.ts tests/sidebar-context-menu.spec.ts tests/layout-invariants.spec.ts tests/scrollspy.spec.ts tests/readme-shots.spec.ts`: 89 passed, 11 skipped (shots and the README spec, skipped by the specs themselves), 0 failed. All ten `pv-viewer.spec.ts` cases passed in it (a to f and the four SHOTS).
- Not re-run after the (c) fix: the other specs of the acceptance list (`research-pdf`, `research`, `sidebar-selection`, `my-research`, `w9-open-beside`, `split-view`, `my-third-pane`), whose last run is run 2 (all passed there, before the removal of `disabled` and the (c) edit; neither touches them).
- Case (a) proves the module worker starts in Chromium: `data-pdf-worker-mode="worker"`. So PV-2's one-line `pdfWorker.ts` wrapper works; no change to PV-2's default.
- Case (d): at most 9 canvases with a width above 0 while paging through 300 pages (the viewer keeps at most 7).
- `externalRequests` is empty in `research-pdf.spec.ts` (no request leaves the page's origin).

## SHOTS
Light and dark, Plain and Color, widths 900, 1280, 1600; per width: rest, hover (Zoom in), keyboard focus on a button, keyboard focus on the scroll area, Reduce Motion (after Zoom in, Fit width). Saved through `testInfo.outputPath` under `node_modules/.cache/personal-word-beta/v6/PV-4/pv-viewer-SHOTS-<palette>-<scheme>/<palette>-<scheme>-<width>-<state>.png` (state: `rest`, `hover`, `focus-button`, `focus-region`, `reduce-motion`); 4 folders of 15 files, 60 in all, from the last run that executed the SHOTS (run 3). Playwright empties that output folder when the next run starts, so a reviewer should look at them before another run with `--output ...v6/PV-4`, or re-run `tests/pv-viewer.spec.ts -g SHOTS`. I looked at plain-light-900-rest, color-light-900-hover and color-dark-1280-focus-region: the toolbar wraps at 900 (page box and "of 12" on one line, the buttons under it), the hovered "Zoom in" is faux bold with no fill, the scroll area shows an inward accent ring, in dark the pages not yet drawn are `--paper` (dark) boxes and a drawn page is white. I did not look at the other 57.

## Mac-only check
- Mac-only check: pages draw (open a PDF beside, see its first page).
- Mac-only check: the Page box reads printed labels (a book PDF with roman front pages: "iv", then "1 (PDF page 9)" or similar).
- Mac-only check: the fallback line "Text tools need the PDF reader, which did not start here." appears only if the Mac web view refuses the module worker; read `data-pdf-worker-mode` on the viewer root ("worker" is expected).
- Mac-only check: the toolbar wraps in a narrow pane and its buttons stay clickable.

## Limitations lines
- At 50 percent zoom a Letter page is 408 px wide: in a pane narrower than that (about a 900 px window with the sidebar open) the page scrolls sideways.
- A PDF the reader cannot open (damaged or password-protected) is shown in the browser's own PDF frame, and the text tools are off.

## Document lines
`docs/limitations.md`: "A PDF that the reader cannot open (a damaged or password-protected file) opens in the browser's own PDF frame, without the page box, zoom buttons or text tools."

## Repair (b3-repair, after b3-rev-e's rejection)
What the rejection listed, and nothing else:
1. `src/research/pdf/pdf.css`, `.pdf-scroll`: `background: var(--desk)` (the colour of the editor's Page view, `src/editor/editor.css` `.is-paged`), so the white pages read as sheets on grey in light and dark. Colour only, no spacing declaration.
2. `src/research/pdf/PdfViewer.tsx`, the zoom-anchor `useLayoutEffect`: it moves the scroll only when something has been scrolled (`region.scrollTop > 0`). Before, on opening (and on Fit width at the top) it put page 1's top at the region top, scrolling the list's top padding away. Now page 1 keeps the same space above it as beside it; once scrolled, a zoom still keeps the page nearest the top in place (unchanged code path).
3. `tests/pv-viewer.spec.ts`, case (c): after opening, the region's `scrollTop` is polled to be 0; after the last Fit width it is 0.

Fail-first (case (c) against a build of the unfixed `PdfViewer.tsx`, swapped in only for the build and put back: log line `RESTORED: src/research/pdf/PdfViewer.tsx identical to fixed copy`; script `node_modules/.cache/personal-word-beta/v6/PV-4-logs/repair-run.sh`, log `PV-4-logs/repair.log`):
```
  ✘  1 tests/pv-viewer.spec.ts:78:1 › (c) Zoom in goes to the next step and Fit width returns (8.3s)
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: 0
    Received: 12
    > 85 |   await expect.poll(() => region(page, "labelled.pdf").evaluate((el) => el.scrollTop)).toBe(0);
  1 failed
```
After the repair:
- E2E(`tests/pv-viewer.spec.ts`), exact Decision 10 command, same log: 10 passed (a to f and the four SHOTS).
- BUDGET + GUARDS + `src/research/pdf` units: 15 files, 169 passed. `npx tsc -b`: no errors.

SHOTS re-taken (60 files): `node_modules/.cache/personal-word-beta/v6/PV-4/pv-viewer-SHOTS-<plain|color>-<light|dark>/<palette>-<scheme>-<900|1280|1600>-<rest|hover|focus-button|focus-region|reduce-motion>.png`. Opened `plain-light-1280-rest.png` (pages white on the grey desk, 12 px above page 1 as beside it) and `plain-dark-1600-reduce-motion.png` (white page on the dark desk after Fit width, space above kept). Seen, not in the rejection and not changed: in `plain-dark-900-rest.png` page 1 is still the placeholder colour, because the canvas is redrawn after the width change and the shot is taken before it finishes.

Mac-only check (added): open a PDF beside the editor in light and dark: the pages sit on the grey desk with a gap between them, and page 1 has the same space above it as at its sides; Fit width at the top keeps that space.
