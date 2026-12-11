# CH-6b -- Page ranges print with an en dash (T749) -- b3-ch6 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/chicago/journal.ts`: new exported `pageRange(pages)`: a hyphen between two digits (spaces allowed around it) becomes an en dash with no spaces; everything else is printed as typed. Used only for the bibliography `pages` field. Stored data and the note locator are untouched.
- `names.fixtures.test.ts` and `journal.fixtures.test.ts`: the dash-equalising helper is removed; F21 and F23 compare exactly. The F25 short-note skip stays (reviewer's instruction; the F25 vs citations.test.ts:91 contradiction is still open for the coordinator). `journal.fixtures.test.ts` also holds the `pageRange` unit cases: 40-52, 40 - 52, 40–52 (kept), e0123, A1, "40, 45", "A-1" (unchanged).
- `citations.test.ts`: one case, journal with no author, pages "1-2": bibliography "“Art.” J 1 (2020): 1-2." -> "1–2.".

## Fail-first (pageRange doctored to identity; log node_modules/.cache/personal-word-beta/v6/CH-6b-logs/fail.log)
`Tests 6 failed | 49 passed`: F21 and F23 (journal.fixtures) and F23 (names.fixtures) got "(2022): 40-52" expected "40–52"; two pageRange cases; the rewritten citations.test.ts case. Restored: all pass.

## Checks
- UNIT(src/research/chicago, citations.test.ts, citationFixtures.test.ts) plus GUARDS (nativeControls, testEvidence, productName): 14 files, 156 passed.
- TSC: no error under src/research.
- Search: no dash-equalising (`dash(`, `replace(/–/`) left in names.fixtures.test.ts or journal.fixtures.test.ts.
- No other builder under src/research/chicago prints a `pages` field (grep), so none is named for the coordinator.

## Chicago output lines
- Journal bibliography with pages typed "n-n": before "...(2022): 40-52." after "...(2022): 40–52." (F21, F23); "J 1 (2020): 1-2." -> "1–2.".
- chicagoUnchanged snapshot: the snapshot file holds "(2020): 45-67" three times (the three printed ranges the card names) ("Journal of Examples 12, no. 3 (2020): 45-67"), appearing in the Word XML part and in the bibliography text, where it will now read "45–67" (test not run with -u).

## Mac-only check
None (pure text). Hand-test: a journal source with pages 40-52 exports as "40–52" in Word and PDF.

## Document lines
`docs/limitations.md`: "Chicago bibliography entries print a page range typed with a hyphen (40-52) with an en dash (40–52); a locator typed in a note is printed as typed."
