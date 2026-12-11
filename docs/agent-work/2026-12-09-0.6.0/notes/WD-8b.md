# WD-8b -- multi-paragraph note test: stored Word hash (T751) -- CLAIMED

## What changed
- `src/export/multiparagraphNote.test.ts`: `UNCHANGED.docxDocument` `3de52ed1...` -> `304c7e9ff8ecc701dab6fe904e0b588e299ebd5634854af5da54e386f24e0418`, with a comment naming the card. Nothing else in the file changed. `docxFootnotes`, `pdfPages`, `pdfContent` unchanged and still match.

## What differs (checked before storing the hash)
Method: the test's fixture (`unchangedProject`) built into `word/document.xml` on two copies kept outside the project: `git archive HEAD src` (the committed tree) and a copy of today's `src`, each run through a scratch vitest test (`/private/tmp/claude-502/s/133683773634/scratchpad/wd8b/`). The committed copy gives `3de52ed1...` (the stored value, so the method is right); today's gives `304c7e9f...`.

The whole diff is one paragraph, the Bibliography heading:
- before: `<w:p><w:pPr><w:pageBreakBefore/><w:jc w:val="center"/></w:pPr><w:r><w:t xml:space="preserve">Bibliography</w:t></w:r></w:p>`
- after: `<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:pageBreakBefore/><w:spacing w:after="0" w:before="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b w:val="false"/><w:bCs w:val="false"/></w:rPr><w:t xml:space="preserve">Bibliography</w:t></w:r></w:p>`

Card it belongs to: WD-7 (T738), word for word the "Chicago output lines" entry of `notes/WD-7.md`. Not involved: WD-6 (the fixture has no links, no captions, no contents; its `styles.xml` changes are a different file), WD-8 (the fixture has no page break to fold), WD-3 (`footnotes.xml` only). Every difference is claimed, so the hash was stored.

## Fail-first (before the edit)
```
FAIL src/export/multiparagraphNote.test.ts > leaves DOCX and PDF output for notes without newlines identical to the pre-fix exporters
-   "docxDocument": "3de52ed1ab8ee286534e02a167b53e08c285bb6c82e16069ba285e4156eb4511",
+   "docxDocument": "304c7e9ff8ecc701dab6fe904e0b588e299ebd5634854af5da54e386f24e0418",
Tests  1 failed | 9 passed (10)
```

## Checks
See the "Check output" section below.

## Chicago output lines
None new: this card changes a test only. The difference above is WD-7's.

## Mac-only check
None (a unit test of file text only).

## Document lines
None.

## Check output
- `npm test -- src/export/multiparagraphNote.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: 4 files, 43 tests passed (UNIT + GUARDS).
- `npx tsc -b`: 6 errors, none in my paths: `src/organization/replaceAll.test.ts` (lines 266 to 321, `hidden` missing on the result type) and `src/research/citationContextApa.test.ts:28` (`"document"` not in `"manuscript" | "section"`). Both are other tasks' files in progress; not touched.
