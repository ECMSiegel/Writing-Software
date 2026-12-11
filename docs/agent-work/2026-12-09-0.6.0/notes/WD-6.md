# WD-6 -- Word styles for hyperlinks, captions and the contents (T737) -- CLAIMED

## Step 0: other exporters
`grep -rn "\.style" src/export/pdf src/export/textExport.ts src/export/markdownBundle.ts`: only `numbering.style` (page-number style) in `pdf/index.ts:114,264`; nobody reads a block's `style`. No extra file registered. Unit runs of all `src/export/pdf/*.test.ts`, `textExport`, `markdownBundle` pass after the change (PDF unchanged).

## Step 1: E5 (investigation, bookFixture, toc on, font "Georgia", untouched tree)
Reproduced as a latent fault. `document.xml`: the "Contents" title is a plain centred bold paragraph, no style. The entries use `<w:pStyle w:val="TOC1"/>` / `TOC2`, but `styles.xml` defined neither (ids were Normal, TableNormal, Title, Strong, ListParagraph, Hyperlink, Footnote*, Endnote*, Heading1-6). So the file shows Georgia (docDefaults) until Word updates the contents field; then Word makes its own TOC styles, in its own font. Fix: define the styles with the document font.

## What changed
- `src/export/docx/index.ts`: styles `TOC1`, `TOC2`, `TOCHeading` (font and size from `font`, `s.fontSize`; nothing else) and `Caption` (basedOn Normal, no run properties); "Contents" paragraph has `style: "TOCHeading"`; `styles.default.hyperlink = { run: {} }` so the library's one built-in `Hyperlink` style loses its blue and underline (no second style added; exactly one `w:styleId="Hyperlink"`).
- `src/export/docx/runs.ts`: link runs get `style: "Hyperlink"`; `createParagraph` writes `style: "Caption"` when `b.style === "caption"`.
- `src/export/document/images.ts`: the caption paragraph block gains `style: "caption"`.
- New `src/export/docxStyles.test.ts` (3 tests).
- Note: editor paragraphs whose `paragraphStyle` is `"caption"` also reach `b.style` (`document/blocks.ts:51`) and now become Caption paragraphs in Word (look unchanged: the style has no properties).
- The Hyperlink style no longer underlines: a link looks like the text around it, as before (links never had their own run colour/underline written); only the Word-side style definition changed.

## Fail-first (untouched tree)
```
FAIL the contents title and entries have styles ...   AssertionError: TOC1: expected '' not to be ''
FAIL a link run names the Hyperlink style ...          expected ... to contain '<w:rStyle w:val="Hyperlink"/>'
FAIL a caption paragraph names the Caption style ...   expected ... to contain '<w:pStyle w:val="Caption"/>'
Tests 3 failed (3)
```

## Checks
- `npx tsc -b`: no errors.
- UNIT: docxStyles, toc, defaults, docx-fonts, document, textExport, markdownBundle and every `src/export/pdf/*.test.ts`: 12 files, 121 tests passed (log `node_modules/.cache/personal-word-beta/v6/WD-6-logs/unit.log`).
- Snapshot `src/export/__snapshots__/defaults.test.ts.snap`: NOT changed (`git status` shows no change). Its fixture holds no captioned image and no link, so the card's expected `style: "caption"` / rStyle / pStyle lines do not appear in it. defaults.test.ts passes as is. No `-u` run, no diff to paste.

## Chicago output lines
`chicagoUnchanged.test.ts` (no -u) now fails Word parts for a, b, c (and d as before from CH-3). Changed lines for every Chicago Word file:
- `word/styles.xml`, before: `Hyperlink` = `<w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr>`; after: no `rPr` (plain character style). New styles added, each with rFonts of the document font and size (Times New Roman, 24 here): `TOC1`, `TOC2`, `TOCHeading` (`<w:name w:val="toc 1"/>`, `"toc 2"`, `"TOC Heading"`, basedOn/next Normal) and `Caption` (name `caption`, basedOn/next Normal, qFormat). `TOC2` also carries `<w:pPr><w:ind w:left="240"/></w:pPr>` (repair, in all four fixtures a-d); `TOC1` and `TOCHeading` carry no indent and none of the three has spacing.
- `word/document.xml`, only with contents on (fixtures b, c): "Contents" paragraph `<w:pPr><w:jc w:val="center"/></w:pPr>` becomes `<w:pPr><w:pStyle w:val="TOCHeading"/><w:jc w:val="center"/></w:pPr>`.
- Link runs (when a project has links) gain `<w:rStyle w:val="Hyperlink"/>`; captioned image paragraphs gain `<w:pStyle w:val="Caption"/>`; fixtures a-d have neither.
- documentBlocks: a caption paragraph block gains `style: "caption"` (none in a-d).

## Mac-only check
Open `test-results/export-fixtures/word/links.docx` (and book.docx with contents on) in Word for Mac: links look as the surrounding text (no blue, no underline); the caption shows in the Styles pane as "Caption" with the same look; Update field on the contents keeps the document font in the title and entries.
- In book.docx (contents on), click in the contents, Update Field, Update entire table: level-2 entries stay indented under level 1 and keep the document font.

## Document lines
None.

## Repair (b3-repair, after b3-rev-b's rejection)
What the rejection listed, and nothing else:
1. `src/export/docx/index.ts`, contents styles: `TOC2` now carries paragraph indent left 240 twips (one level step, as Word's own `toc 2` and the PDF contents indent level 2). `TOC1` and `TOCHeading` unchanged; no spacing added to any of the three.
2. `src/export/docxStyles.test.ts`, first test: asserts `TOC2` holds `<w:ind w:left="240"/>` and `TOC1` holds no `<w:ind`.
3. These notes: the TOC2 indent under "Chicago output lines"; the Update-entire-table line under "Mac-only check".

Fail-first (the new assertion against the code without the indent):
```
 FAIL  src/export/docxStyles.test.ts > WD-6 Word styles > the contents title and entries have styles that carry the document font
AssertionError: expected '<w:style w:type="paragraph" w:styleId…' to contain '<w:ind w:left="240"/>'
Received: "<w:style w:type="paragraph" w:styleId="TOC2"><w:name w:val="toc 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:rPr>...Georgia...</w:rPr></w:style>"
      Tests  1 failed | 2 passed (3)
```
After the repair:
- `npm test -- src/export/docxStyles.test.ts src/export/defaults.test.ts src/export/toc.test.ts`: Test Files 3 passed, Tests 9 passed (defaults snapshot unchanged).
- `npx tsc -b`: no errors.
- `src/export/chicagoUnchanged.test.ts` (no -u, not pass/fail in Wave 1): 6 failed | 6 passed: Word parts a, b, c, d (styles.xml lines above, now with the TOC2 indent in all four) plus CH-3's fixture-d documentBlocks and PDF hash.

