# PV-9 notes (task T708, worker b6-pv9) -- CLAIMED, not verified

## What changed
- `src/research/CaptureQuote.tsx`: optional props `initialText`, `initialLocator` seed the two boxes; nothing else changed.
- `src/research/pdf/PdfToolbar.tsx`: new optional props `onCapture`, `canCapture`; a "Capture quote" button (shown only when `onCapture` is passed), before "Highlight", with the same `onMouseDown preventDefault` so a click keeps the selection. Enabled with a selection or a current search hit.
- `src/research/pdf/PdfViewer.tsx`: new state `grabbed` {text, start page index}: any selection inside the viewer whose two ends are in this viewer's pages, even across two pages or not found in the page text (those cannot be highlighted, but can be captured). `readSelection` was restructured to set `grabbed` first and `picked` (used by Highlight) as before. `captureQuote`: the selected string (or, with no selection, the current hit's words) through `cleanPastedQuote`, and `labelFor(labels, start page)` (usable labels, else index + 1). A real selection wins over a hit.
- `src/research/PdfPane.tsx`: `capture` state; renders `CaptureQuote` with the source preselected when the pane's source is in `research.sources` (standalone PDF: "Choose a source"); Save builds `{id: crypto.randomUUID(), kind: "quote", text, sourceId, locator}`, appends it through `onResearchChange`, and calls `onInsertQuote` for "Save and insert" (as `ResearchPanel` does).
- New `tests/pv-capture.spec.ts` (cases a to i and SHOTS; (i) and the (h) assertions added in the repair).

## Fail-first
Scratch copy of the tree (`node_modules/.cache/personal-word-beta/v6/PV-9-scratch/tree`) with the button line removed, built into the slot and served; spec (a) (`PV-9-logs/failfirst2.log`):
```
Locator: getByRole('navigation', { name: 'PDF controls' }).getByRole('button', { name: 'Capture quote', exact: true })
Expected: enabled ... Error: element(s) not found
1 failed
```
(The first attempt failed to build because the scratch copy lacked `src-tauri/icons`; fixed with symlinks, no shared file touched.)

## Checks
- TSC `npx tsc -b`: no output.
- UNIT `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts src/research/pdf`: 18 of 19 files pass; the one failure is the known busy-only `quoteMatch.test.ts` "compares against 300 pages" timing case (not touched by this card). BUDGET, GUARDS, RATCHET included, none raised.
- E2E (slot 1, `PV-9-logs/e2e.log`): `tests/pv-capture.spec.ts pv-highlights pv-viewer pv-find my-research comments layout-invariants my-quote-insert research`: 113 passed, 6 skipped. The 6 skipped are the environment-gated T8 screenshot cases in `tests/layout-invariants.spec.ts` (around line 810), not an acceptance spec of this card; nothing in `pv-capture.spec.ts` was skipped. (Corrected in the repair: the first version said "none skipped".)

## Card says / code says
- Card step 3 says the button is enabled "like Highlight (selection or current hit)". A selection that Highlight cannot use (two pages, not found in the text) still enables Capture, because cases (e) and (f) require it; Highlight stays disabled there (checked in the spec).
- No stop condition met: `insertResearchNote` takes the note unchanged; the editor is mounted beside the PDF (case c). A doubled "p. p." prefix was not tested here (the locator is stored bare, "202").

## Screenshots
`node_modules/.cache/personal-word-beta/v6/PV-9/pv-capture-SHOTS-{light,dark}/capture-{light,dark}-{900,1280,1600}.png` (the modal opened from the viewer). Opened `capture-dark-900.png`: Source "Ada Example -- A local source", Quotation "Page 4 of the file", Page "202". No new CSS, no hover rule added.

## Mac-only check
- Mac-only check: Capture quote from a selection fills the right page; Save and insert puts the quote and note in the manuscript. Also: the toolbar has one more button; on a narrow pane check it wraps cleanly.

## Chicago output lines
None.

## Document lines
- `docs/user-guide.md`: "In a PDF beside the editor, select words and press Capture quote. The quote box opens with the words and the printed page number filled in; choose the source if it is not chosen, then Save to source or Save and insert. Without a mouse, find a phrase and press Capture quote while its hit is current."

## Repair (b6-repair, Opus, 2026-12-11)
Rejected once by b6-rev-b. What the rejection listed, and what was done (only `tests/pv-capture.spec.ts` and this file changed; no product code):
1. Case (h) asserted nothing (with `window.Worker` removed the reader falls back to main-thread mode). Note: when the repair started (11:37 UTC) the spec already blocked the reader files with `page.route(READER_FILES-pattern, route.abort())` and waited for the frame; the file had been changed at 11:34 UTC, after the rejection (11:33), by someone other than this repair worker (inferred: the first worker; the file was registered only to T708). The repair keeps that route and adds the unconditional assertions: `.pdf-viewer` has `data-pdf-worker-mode="none"`, then the toolbar's Capture quote button has count 0, and no button named /capture quote/i exists anywhere on the page (as `tests/pv-policy.spec.ts` (c) does).
2. New case (i): a standalone PDF (Research > Upload PDF, not attached to a source) opened beside the editor; a selected line on page "202" is captured; the quote box shows Quotation and Page filled, the Source control shows "Choose a source", Save to source is disabled; after choosing "Ada Example -- A local source" the control shows it and Save to source is enabled.
3. The skipped count is corrected above.

Fail-first (scratch copy of the build inputs outside the tree, `/private/tmp/claude-502/s/133683773634/scratchpad/b6-repair/pv9failfirst`, `node_modules` linked; in its `src/research/PdfPane.tsx` the no-reader frame also renders `<nav aria-label="PDF controls"><button>Capture quote</button></nav>`, and a standalone PDF preselects the first source). Built into slot 1 by `scripts/test-slot.sh`; only (h) and (i) run. No shared file was edited. Log `node_modules/.cache/personal-word-beta/v6/PV-9-logs/repair-failfirst.log`:
```
  ✘  1 tests/pv-capture.spec.ts:166:1 › (h) with the PDF reader unavailable there is no Capture quote button (8.0s)
  ✘  2 tests/pv-capture.spec.ts:176:1 › (i) a standalone PDF: the quote box asks for a source, and Save waits for one (8.7s)
    Error: expect(locator).toHaveCount(expected) failed
    Expected: 0
    Received: 1
    Error: expect(locator).toContainText(expected) failed
    Expected substring: "Choose a source"
    Received string:    "Ada Example -- A local source"
  2 failed
```

Re-run after items 1 and 2: E2E(`tests/pv-capture.spec.ts`) through `scripts/test-slot.sh` (slot 1): 11 passed (a to i, SHOTS light, SHOTS dark), none skipped, none failed (log `node_modules/.cache/personal-word-beta/v6/PV-9-logs/repair-e2e.log`). The other specs of the first run were not re-run: no product file changed in the repair. TSC `npx tsc -b`: exit 0, no output (`PV-9-logs/repair-tsc.log`). The SHOTS were re-made by this run at the same paths.
