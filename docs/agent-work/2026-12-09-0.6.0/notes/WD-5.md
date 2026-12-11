# WD-5 -- File properties, Word 2013 mode and the hyphenation language (T736) -- CLAIMED, in review

## Step 1: what a built file said before (bookFixture, hyphenation off, untouched tree)
- `docProps/core.xml`: `<dc:creator>Un-named</dc:creator>`, `<cp:lastModifiedBy>Un-named</cp:lastModifiedBy>`, no `<dc:title>`.
- `word/settings.xml`: `<w:compat><w:compatSetting w:val="15" w:name="compatibilityMode" .../></w:compat>`. Compatibility mode is ALREADY 15, so that part is "not reproduced": no code and no test for it (card step 1).
- Hyphenation language: no `<w:lang>` in `styles.xml`.

## What changed
`src/export/docx/index.ts`, the `new Document({...})` options only:
- `title: project.title`, `creator: ""`, `lastModifiedBy: ""` (the empty strings are accepted by the `docx` types and written as empty, no "Un-named").
- `styles.default.document.run` gets `language: { value: "en-US" }` only when `s.hyphenate` is set.
- No widow control, hyphen limit or hyphenation zone. `compatabilityModeVersion` not passed (already 15).
New `src/export/docxPackage.test.ts` (2 tests). The title test uses `Fish & Chips <draft>`: the library escapes it correctly (`&amp;`, `&lt;`, `&gt;`), so the card's "stop and ask" does not apply.

## Fail-first (untouched tree)
`npx vitest run src/export/docxPackage.test.ts`: 2 failed.
- `expected ... to contain '<dc:title>Fish &amp; Chips &lt;draft&gt;</dc:title>'` (core.xml had no title and "Un-named" creator).
- `expected ... to match /<w:docDefaults>[\s\S]*<w:lang w:val="en-US"...` (no language in styles.xml).
After the change: 2 passed.

## Check output
- `npx tsc -b`: no errors.
- `npx vitest run` on docxPackage, defaults, pageNumbers, docx-fonts, paragraphLook, nativeControls, testEvidence, productName: 8 files, 79 tests passed (log `node_modules/.cache/personal-word-beta/v6/WD-5-logs/unit.log`). The defaults snapshot is unchanged.

## Chicago output lines
- My change does NOT alter the Chicago snapshot. Real output change for any Chicago project: `docProps/core.xml` gains `<dc:title>` = project title, and creator / lastModifiedBy go from "Un-named" to empty. `styles.xml` gains `<w:lang w:val="en-US"/>` in the document defaults only for a project with hyphenation on. `settings.xml`: no change (already 15). The card guessed the snapshot would change; it does not, because `chicagoUnchanged.test.ts` skips `docProps/` (line 202) and the four fixtures have hyphenation off.
- `npx vitest run src/export/chicagoUnchanged.test.ts` (no -u; `.../WD-5-logs/chicago.log`): 9 passed, 3 failed, all fixture d: documentBlocks, Word parts (`word/document.xml`), PDF hash. The only difference is expected `...Ben Two, and Cy Three, et al. ` vs received `...Ben Two, Cy Three, et al. `. NOT MINE (another card's names change, looks like CH-3); same three failures as in WD-4's run, nothing from styles, settings or core.

## Mac-only check
Export a book and open it in Word for Mac: File > Properties shows the project title as Title and an empty Author; the title bar does not say "Compatibility Mode". For a project with hyphenation on, Review > Language shows English (US) for the text.

## Document lines
`docs/limitations.md`: if it says exported files name "Un-named" as author, remove it; add "The Word file's author field is left empty on purpose."
