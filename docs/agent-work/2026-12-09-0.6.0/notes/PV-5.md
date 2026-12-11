# PV-5 -- The highlight record exists, is checked on load, and survives restoring a snapshot (T701) -- worker b3-pv5 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/types.ts`: new `PdfHighlight` (beside `ResearchPdf`) and optional `ResearchData.highlights?: PdfHighlight[]`. CH-1 and AP-1 fields untouched.
- `src/model.ts` (`validateProject`, after the `pdfs` check): `research.highlights` that is present and not an array, or holds an element that is not an object with string `id` and string `assetId`, throws "Invalid research highlights." Deeper shape problems are not load errors (Default taken).
- `src/organization/operations.ts` (`mergeMissingResearch`): returns `highlights` too (current first, then snapshot ones whose id is not there); no `highlights` key when neither side has any. No other line changed.
- New `src/research/pdf/highlightShape.ts` (`isPdfHighlight`), `src/research/pdf/highlights.ts` (`MAX_HIGHLIGHTS_PER_PDF` 500, `MAX_HIGHLIGHTS_PER_PROJECT` 2000, `highlightsFor`, `makeHighlight`, `addHighlight`, `removeHighlight`, `resolveHighlight`), `src/research/pdf/highlights.test.ts` (18 cases).
- Tests added: `src/model.test.ts` (good array and none accepted; four non-arrays and seven bad elements rejected), `src/organization/operations.test.ts` (merge keeps current, adds missing by id, no duplicates, inputs unchanged, no key when none).
- Saved writing: `highlights` is additive and optional; an older build keeps it as an unknown field (same as other research keys; the Rust store keeps unknown research keys in its flattened map, covered by existing owner-field tests; PV-6 adds the per-route tests).

## Decisions inside the card
- `resolveHighlight`: offsets are used only when `v === NORMALISER_VERSION`, the text at the offsets is equal and both contexts are equal. Otherwise all occurrences of `text` are found; those whose before/after context both match win ("refound-with-context", nearest to old start if several); else the nearest to the old start ("refound-text-only"); none: null. A stored `v` from another normaliser version therefore never uses offsets (D6/T2 say offsets hold only for the same extraction).
- `addHighlight` counts all array elements for the project cap and elements with the same `assetId` for the per-PDF cap (so invalid-but-present elements still count).
- `removeHighlight` always returns a `highlights` array (possibly empty) when called.

## Fail-first
`npm test -- src/model.test.ts src/organization/operations.test.ts` on the untouched model/operations (log `node_modules/.cache/personal-word-beta/v6/PV-5-logs/failfirst.log`): `Tests  13 failed | 140 passed (153)`; e.g. `AssertionError: expected [ 'a', 'b' ] to deeply equal [ 'a', 'b', 'c' ]` (merge dropped the snapshot's highlight, which is the card's doctored-copy case) and `expected [Function] to throw an error` for all 11 validate cases.
`highlights.test.ts`: the module did not exist when the tests were written, but I wrote the modules before running it, so no "cannot find module" run exists. Doctored copy instead (context matching removed): `Tests  3 failed | 14 passed (17)` (running head, twice-text, version cases); restored.

## Checks (after the change)
- UNIT: `npm test -- src/research/pdf/highlights.test.ts src/model.test.ts src/organization/operations.test.ts src/organization/duplicate.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: 7 files, 229 tests passed (log `unit.log`; one test added afterwards, the highlights file re-run alone: all pass).
- GUARDS: included above, pass.
- TSC: `npx tsc -b` reports one error, `src/organization/replaceAll.ts(178,47): 'place' is possibly 'undefined'` -- a file this card does not hold (another task's); nothing in my files.

## Differences between card and code
- `src/organization/operations.ts` stands in for `src/research/operations.ts` (does not exist), as the card says.
- No part had already added `highlights`; `mergeMissingResearch` kept the shape the card describes. No stop condition met.

## For the coordinator (open point from AP-1)
Not changed: `mergeMissingResearch` with no current research still does not carry a snapshot's `citationStyle` (restore stays Chicago). My change adds `highlights` only; with `current` undefined the snapshot's highlights ARE carried (a card test says so), but `citationStyle` is not, because the function still starts from `...a` of an empty record. Nothing to decide for this card.

## Chicago output lines
None.

## Screenshots
None (no visible work).

## Mac-only check
None for this card (pure code). The native round trip of `research.highlights` is PV-6's Rust test.

## Document lines
- `docs/architecture.md`: "`research.highlights` (optional) holds the marks a writer made on PDFs: for each, the PDF's asset id, a page, offsets in that page's normalised text, the text and 30 characters of context either side, and a cache of rectangles. Nothing is written into the PDF. At most 500 per PDF and 2,000 per project. Restoring a section keeps the current marks and adds the restored ones that are missing."
- `docs/limitations.md`: nothing for this card.
