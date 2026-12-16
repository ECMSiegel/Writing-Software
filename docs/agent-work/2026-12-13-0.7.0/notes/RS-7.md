# RS-7 -- Quote check, PDF search and Citation check lines (T917)

Status: CLAIMED (Chromium only; never verified in the built Mac app).

## What changed
- `src/research/pdf/QuoteCheckPanel.tsx`:
  - Added `pdf-list` to the result `ul` so rows align with the panel's content edge (removes default 40 px list indent; no CSS added).
  - Updated `STATUS.exact` to `"Exact -- the words match"` (RS-D22).
  - Added source name to each row heading via `sourceSummary(source)`: `{quotation.entryTitle} -- {sourceSummary(source)}` (falls back to `quotation.entryTitle` if source is not found).
  - For wrong-page matches (`pageNote` neither `"same"` nor `"not-cited"`), rendered `<strong>{note}</strong>` and `<span>Change the Page in the citation.</span>` before the wording verdict (RS-D13, RS-D22). Other cases keep the page note in its existing place with no correction sentence.
  - Matching logic untouched (`git diff --stat -- src/research/pdf/quoteCheck.ts src/research/pdf/quoteFind.ts` prints nothing).
- `src/research/pdf/PdfSearchPanel.tsx`:
  - Added `placeholder="Search all PDFs"` to the search input while keeping the Search button in the same `.cluster`.
  - Added `pdf-list` to the outer and inner result `ul` lists.
- `src/research/CitationCheckPanel.tsx`:
  - Changed each issue `li` from `cluster gap-3` to `row gap-3` with `<span className="row-label">` and `<button className="row-trail">` (RS-D17), and set `style={{ "--edge": "0px" } as CSSProperties}` on the `ul` so `.row`'s `padding-inline: var(--edge)` does not shift the rows' left edge inside `ModalFrame`.
- `tests/rs-checks-lines.spec.ts` (created): verifies (a)-(f) across 2560x1415 (panel 390), 1440x900 (panel 390), and 1440x900 (panel 260), plus Citation check row alignment and SHOTS. `tests/pv-quote-check.spec.ts` passed unchanged without needing any rewrite.

## Fail-first output
Before editing `QuoteCheckPanel.tsx`, `PdfSearchPanel.tsx`, or `CitationCheckPanel.tsx`:
Command: `scripts/test-slot.sh "RS-7-fail-first" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/rs-checks-lines.spec.ts -g "quote check and PDF search lines|Citation check dialog rows" --trace off --output node_modules/.cache/personal-word-beta/v7/RS-7-ff'`

```text
  1) tests/rs-checks-lines.spec.ts:113:3 › quote check and PDF search lines (2560x1415 panel 390)
     Expected: <= 1, Received: 40 (ul default 40 px indent)
  2) tests/rs-checks-lines.spec.ts:113:3 › quote check and PDF search lines (1440x900 panel 390)
     Expected: <= 1, Received: 40
  3) tests/rs-checks-lines.spec.ts:113:3 › quote check and PDF search lines (1440x900 panel 260)
     Expected: <= 1, Received: 40
  4) tests/rs-checks-lines.spec.ts:195:3 › Citation check dialog rows keep passage and Go to citation aligned (2560x1415)
     Expected: true, Received: false (hasRowClass)
  5) tests/rs-checks-lines.spec.ts:195:3 › Citation check dialog rows keep passage and Go to citation aligned (1440x900 panel 260)
     Expected: true, Received: false (hasRowClass)

  5 failed
test-slot: 00:07:30 slot 2 released (RS-7-fail-first) status=1
```

## Check output

### 1. TSC
Command: `npx tsc -b`
```text
Command exited with code 0.
No output from the command.
```

### 2. Test-file TSC (WORKER-BRIEF.md)
Command: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/rs-checks-lines.spec.ts`
```text
Command exited with code 0.
No output from the command.
```

### 3. GUARDS
Command: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`
```text
 ✓ src/nativeControls.test.ts (1 test) 1018ms
 ✓ src/testEvidence.test.ts (1 test) 781ms
 ✓ src/productName.test.ts (31 tests) 1442ms

 Test Files  3 passed (3)
      Tests  33 passed (33)
```

### 4. UNIT(src/research/pdf) & unchanged matching logic
Command: `git diff --stat -- src/research/pdf/quoteCheck.ts src/research/pdf/quoteFind.ts`
```text
Command exited with code 0.
No output from the command.
```

Command: `npm test -- src/research/pdf`
```text
 Test Files  1 failed | 17 passed (18)
      Tests  1 failed | 191 passed (192)
```
The 1 failure was `src/research/pdf/quoteMatch.test.ts > matchQuotation > compares against 300 pages in a few seconds at most` hitting Vitest's default 5000 ms timeout under concurrent multi-agent CPU load (neither `quoteMatch.ts` nor `quoteMatch.test.ts` was touched). Re-running with `--testTimeout=30000`:
Command: `npm test -- src/research/pdf/quoteMatch.test.ts --testTimeout=30000`
```text
stdout | src/research/pdf/quoteMatch.test.ts > matchQuotation > compares against 300 pages in a few seconds at most
matchQuotation on 300 pages: exact + close in 1907 ms

 Test Files  1 passed (1)
      Tests  21 passed (21)
```

### 5. E2E
Command: `scripts/test-slot.sh "RS-7" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/rs-checks-lines.spec.ts tests/pv-quote-check.spec.ts tests/pv-project-search.spec.ts tests/my-research.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/RS-7'`
```text
  45 passed (2.5m)
test-slot: 00:33:37 slot 1 released (RS-7) status=0
```

#### Executed and skipped breakdown by file (matches BASELINE.md)
- `tests/rs-checks-lines.spec.ts` (new, 15 passed, 0 skipped):
  - `quote check and PDF search lines (2560x1415 panel 390)`
  - `quote check and PDF search lines (1440x900 panel 390)`
  - `quote check and PDF search lines (1440x900 panel 260)`
  - `Citation check dialog rows keep passage and Go to citation aligned (2560x1415)`
  - `Citation check dialog rows keep passage and Go to citation aligned (1440x900 panel 260)`
  - `RS-7 screenshot quote check 2560x1415-p390 light` / `dark`
  - `RS-7 screenshot quote check 1440x900-p390 light` / `dark`
  - `RS-7 screenshot quote check 1440x900-p260 light` / `dark`
  - `RS-7 screenshot citation check 2560x1415 light` / `dark`
  - `RS-7 screenshot citation check 1440x900 light` / `dark`
- `tests/pv-quote-check.spec.ts` (BASELINE: 10 passed, 0 skipped -> 10 passed, 0 skipped).
- `tests/pv-project-search.spec.ts` (BASELINE: 9 passed, 0 skipped -> 9 passed, 0 skipped).
- `tests/my-research.spec.ts` (BASELINE: 11 passed, 0 skipped -> 11 passed, 0 skipped).

## Pictures (SHOTS)
Saved under `node_modules/.cache/personal-word-beta/v7/RS-7/` via `testInfo.outputPath(...)`:
1. **2560 x 1415 (panel 390, light & dark)** -- `rs7-quote-check-2560x1415-p390-light.png`, `rs7-quote-check-2560x1415-p390-dark.png`. Starting state: PDFs tab with 4-row fixture. Action: click "Check quotations". Question: "For the wrong-page row, what is the cited page, what is the real page and how do I correct it, before I open the PDF?" Answer: Cited page 12, real page 2 ("Cited page 12; the words are on page 2" in bold above "Change the Page in the citation." and "Exact -- the words match"), under heading "Opening -- Smith -- Smith book (2026)".
2. **1440 x 900 (panel 390 & 260, light & dark)** -- `rs7-quote-check-1440x900-p390-{light,dark}.png`, `rs7-quote-check-1440x900-p260-{light,dark}.png`. Same starting state and action. Question: "Are all four rows flush with the panel edge, inside the panel without horizontal scroll, and is the wrong-page correction clear at 260 px too?" Answer: Yes; zero 40 px indent, no overflow, bold page mismatch leads the row.
3. **2560 x 1415 & 1440 x 900 (light & dark)** -- `rs7-citation-check-2560x1415-{light,dark}.png`, `rs7-citation-check-1440x900-{light,dark}.png`. Starting state: project with an incomplete cited source. Action: Export -> PDF to open "Check citations before export". Question: "Is the affected passage next to its Go to citation button?" Answer: Yes; each row places the issue text on the left and a single-line "Go to citation" button aligned to the right edge beside it.

## Mac-only check
- In the built Mac app, open Research > PDFs at 2560 x 1415 and at a 260 px panel width: confirm "Search all PDFs" shows its placeholder level with "Search", and after "Check quotations" every row starts on the panel's left edge with no 40 px indent and wrong-page rows lead with the bold page mismatch + "Change the Page in the citation." before "Exact -- the words match".
- Trigger Export > PDF with citation issues and confirm "Go to citation" stays on one line, right-aligned beside each issue text.

## Document lines
Research panel > PDFs: quote-check and PDF-search lists align with the panel edge; a wrong-page quote check leads with the bold page mismatch and "Change the Page in the citation." before "Exact -- the words match", and each row heading names the section and source. Search all PDFs carries the placeholder "Search all PDFs". Citation check rows place each issue beside a single-line right-aligned "Go to citation" button.
