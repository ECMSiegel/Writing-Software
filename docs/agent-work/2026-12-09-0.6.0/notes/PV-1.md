# PV-1 notes (task T697, worker w1b1-pv) -- CLAIMED, not verified

## What changed
New folder `src/research/pdf/` (pure code, no PDF.js, no new package):
- `normalise.ts`: `NORMALISER_VERSION`, `Mapped`, `normaliseText`, `foldForMatch`, `tokenise`.
- `pageText.ts`: `Rect`, `PdfTextItem`, `Variant`, `PageText`, `DocumentText` (type only), `buildPageText`.
- `pageLabels.ts`: `usableLabels`, `labelFor`, `indexForLabel`, `pageCaption`.
- `testPdfs.ts`: `textPdf`, `labelledPdf`, `hyphenPdf`, `twoColumnRowByRowPdf`, `emptyPagesPdf`, `paddedPdf` (pdf-lib only).
- Tests beside each. Extra file `testPdfs.test.ts` (path added to T697 with `files add`) proves the helpers make real PDFs, with labels and the padded size.

## Card says / code says (Decision 9)
1. Step 3(a): card expects `kept.text` = "The government of the colony was well-known to all." D5 defines `kept` as "only the line end is removed", which gives "The govern-ment of the colony was well-known to all." No rule can tell "govern-/ment" from "well-/known". Followed D5; the test expects "govern-ment" in kept. PV-11 is unaffected (the `joined` form matches "government"). Coordinator told by msg.
2. Step 5: `pageCaption` "iv" at index 3: D9 says label alone when it equals index + 1, which "iv" is not as text. Implemented as: equal as text, or a roman numeral whose value is index + 1. "201" at index 4 gives "201 (PDF page 5)" as the card says.
3. Small additions not on the card: `usableLabels` also returns null when the label list length differs from the page count; `tokenise` lower-cases the words (the card's example lists "it's" for "It's"); `foldForMatch` swap of lam-alef keeps the map non-decreasing; NFKC would turn a double prime into two single primes, so U+2033/U+2036 are made `"` before NFKC.

## Fail-first
- `normalise.test.ts`, `pageText.test.ts` run before their modules existed: "Failed to resolve import ./normalise" / "./pageText", "no tests", exit failure (normalise output saved in `node_modules/.cache/personal-word-beta/v6/PV-1-logs/fail1.log`).
- `pageLabels.test.ts` was written, but I wrote `pageLabels.ts` before running it, so no "cannot find module" run exists for it. Doctored-copy check instead: usableLabels with the half rule loosened -> `returns null when more than half are empty` FAILS (1 failed, 9 passed); restored.
- Doctored copy for `joined` (keep every line-end hyphen): `joins a line-end hyphen in joined...` FAILED (Expected "The government of the colony was wellknown to all." Received "The govern-ment of the colony was well-known to all.") and `maps a range found in kept ...` FAILED (Expected "wellknown to", Received "well-known to"); restored.

## Check output
- UNIT: `npm test -- src/research/pdf/` 4 files, 39 tests pass.
- GUARDS (`nativeControls`, `testEvidence`, `productName`) with the PV tests: 7 files, 72 tests pass.
- TSC: `npx tsc -b` reports 4 errors, all in `src/editor/pageUnits.test.ts` (`findLastIndex`, lines 255-256), a file this task does not hold (another worker's); none in `src/research/pdf/`.

## Limitations lines
- Page text follows the order the PDF file stores it; two-column pages drawn row by row come out mixed (D5, not fixed in 0.6.0).
- Highlight and search rectangles are an estimate (character position proportional inside each text item); rotated text is not handled.
- The Arabic lam-alef fold is inferred from one reader's behaviour; its effect on real research PDFs is unknown.

## Mac-only check
none (pure code; nothing here touches the Mac web view).

## Document lines
none from this card.

## Repair (w1b1-fix, after rejection by w1b1-rev2, 2026-12-10)
Only what the rejection listed: `foldForMatch` broke `map.length === text.length + 1` for characters outside the Basic Multilingual Plane (one map entry per code point, while `text.length` counts UTF-16 units).
- `src/research/pdf/normalise.ts` `foldForMatch`: now pushes one map entry per UTF-16 unit of each lowered character, all pointing at that character's source index. `out[]` still holds whole characters, so the lam-alef swap is unchanged. `normaliseText` untouched.
- `src/research/pdf/normalise.test.ts`: "keeps a map that points into its input" now also runs `"a😀b"` and `"𐐀X"` (Deseret capital, lower-cases to an astral letter).
Fail-first (test added, fix not yet made):
```
 ❯ src/research/pdf/normalise.test.ts (15 tests | 1 failed)
     × keeps a map that points into its input
 FAIL  src/research/pdf/normalise.test.ts > foldForMatch > keeps a map that points into its input
AssertionError: expected 4 to be 5 // Object.is equality
 ❯ src/research/pdf/normalise.test.ts:57:26
     57|       expect(map.length).toBe(text.length + 1);
      Tests  1 failed | 14 passed (15)
```
Probe before the fix: `"a😀b"` text.length 4, map.length 4, map [0,1,3,4]; `"𐐀X"` text.length 3, map.length 3, map [0,2,3].
Probe after: `"a😀b"` map [0,1,1,3,4] (length 5); `"𐐀X"` -> "𐐨x", map [0,0,2,3] (length 4).
Checks after repair: `npx tsc -b` no errors (exit 0); UNIT + GUARDS (`npm test -- src/research/pdf/ src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): 7 files, 72 tests passed.
