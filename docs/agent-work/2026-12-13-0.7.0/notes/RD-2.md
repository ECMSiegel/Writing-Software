# RD-2 -- APA section titles print centred in PDF and Word

Worker: w1d-opus-d (Opus), T907. Card: `PLAN-RD.md` RD-2. Status: CLAIMED (unit tests only; no Mac check yet).

## Progress
1. Claimed and started 12:29 UTC. Read the card, `CHECKS.md` RD-2, and the registered files' diffs: `src/export/document/index.ts` already carried RD-1's `sectionHeadingsOn` gate (kept as is); `src/export/typst/data.test.ts` already carried another card's one-line `"jpeg"` -> `"jpg"` change in "3b" (kept as is, not mine).
2. Engines checked before the fix (read only): the Classic PDF (`src/export/pdf/index.ts` `mapBlock`), Word (`src/export/docx/runs.ts` `createParagraph`) and the Typst template (`src-tauri/src/typst/template.typ` lines 189 to 191, `align(aligned, par(... heading(...)))`) all honour a heading block's own `align` before their APA default (level 1 centred, others left). So no engine and no heading level needs to change: the Typst template does not ignore `align` on a heading (the card's stop condition does not apply).
3. Fail-first case written in `src/export/apaDocument.test.ts`, failed (below); fix made in `documentBlocks`; it passes.
4. Engine cases added to `apaPdf.test.ts`, `apaDocx.test.ts` and `typst/data.test.ts`; each new APA case failed on the old `index.ts` and passes on the new one (below).
5. UNIT, TSC, PINNED run (below). Sent to review.

## The change (`src/export/document/index.ts`)
`titleBlock` takes an optional `align`; the section-title call passes `sectionAlign`, which is `"center"` only when `projectLayout(project).headingLook === "apa"`. The project title block (level 1), authored headings and the endnote and list headings are unchanged; no heading level changes.

## Fail-first (step 1): `npm test -- src/export/apaDocument.test.ts`, on the tree after RD-1, before the fix
```
     × an APA project's section titles are centred and stay level 2; the project title has no alignment of its own 10ms
 FAIL  src/export/apaDocument.test.ts > APA section titles (RD-2) > an APA project's section titles are centred and stay level 2; the project title has no alignment of its own
AssertionError: expected [ …(2) ] to deeply equal [ …(2) ]

- Expected
+ Received

  [
    [
      "Introduction",
      2,
-     "center",
+     undefined,
    ],
    [
      "Method",
      2,
-     "center",
+     undefined,
    ],
  ]

 ❯ src/export/apaDocument.test.ts:153:33
 Test Files  1 failed (1)
      Tests  1 failed | 16 passed (17)
```
After the fix: `Test Files  1 passed (1)` / `Tests  17 passed (17)`.

## Engine cases on the old `index.ts` (step 3; the old file put back for one run, then the fixed file restored, `cmp` identical)
`npm test -- src/export/pdf/apaPdf.test.ts src/export/docx/apaDocx.test.ts src/export/typst/data.test.ts` (log `node_modules/.cache/personal-word-beta/v7/RD-2-logs/values-old.log`):
```
     × an APA section title carries align center and stays an outlined level 2 heading (RD-2) 30ms
     × centres the section title and makes it bold, and keeps it a Heading 2 (RD-2) 15ms
     × draws a section title centred, as Heading 1 (RD-2) 177ms
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯
      Tests  3 failed | 45 passed (48)
```
With the fix: `Tests  48 passed (48)`. The two new Chicago cases (no alignment on a Chicago section title) pass on both, as they should.

`apaPdf.test.ts`: "Method" and "Sample" in "draws Heading 1 centred and Heading 2 on the left" are headings the writer typed in the section, not section titles, so that case's expectations do not change. The section title there is the fixture's "Opening" (from `newProject`), which the new case reads.

The Typst case uses a second section ("Method"): its fixture uses the APA template, whose first section is the title page and has no heading.

## New cases (titles)
- `src/export/apaDocument.test.ts`, "APA section titles (RD-2)": "an APA project's section titles are centred and stay level 2; the project title has no alignment of its own"; "a Chicago project's section titles carry no alignment".
- `src/export/pdf/apaPdf.test.ts`: "draws a section title centred, as Heading 1 (RD-2)"; "leaves a Chicago project alone: Bibliography, headings on the left" also checks "Opening" is on the left.
- `src/export/docx/apaDocx.test.ts`: "centres the section title and makes it bold, and keeps it a Heading 2 (RD-2)"; "keeps Bibliography and plain headings" (Chicago) also checks "Opening" has `w:jc` left.
- `src/export/typst/data.test.ts`: "an APA section title carries align center and stays an outlined level 2 heading (RD-2)"; "a Chicago project's section title has no align (RD-2)".

## APA output lines that change (step 5)
Read from the tests' own fixtures, written to a scratch file by a temporary line in each test (removed afterwards; `grep -c "RD2-\|node:fs"` gives 0 in all three files). Logs: `RD-2-logs/values-old.log` (before) and `RD-2-logs/values-new.txt` (after).
- Word `document.xml`, the section title "Opening" (APA, no template): paragraph properties before
  `<w:pPr><w:pStyle w:val="Heading2"/><w:spacing w:after="0" w:before="0" w:line="480"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="left"/></w:pPr>`
  after
  `<w:pPr><w:pStyle w:val="Heading2"/><w:spacing w:after="0" w:before="0" w:line="480"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="center"/></w:pPr>`
  (only `w:jc` changes; the style stays Heading2, the run stays bold.)
- Classic PDF, the section title "Opening" (APA, no template, page 1, y 684): x 72 before, x 280.5 after. For comparison, the authored Heading 1 "Method" is at x 282.846 and the Heading 2 "Sample" at x 72, both unchanged.
- Typst data, the section-title block "Method" (APA template, second section): before
  `{"kind":"heading","level":2,"outlined":true,"runs":[{"text":"Method"}],"lang":"en","dir":"ltr",...}`
  after the same with `"align":"center"` added after `runs`; level 2 and `outlined: true` unchanged.

## Checks
- TSC `npx tsc -b --pretty false`: no output, exit 0.
- UNIT `npm test -- src/export/apaDocument.test.ts src/export/pdf/apaPdf.test.ts src/export/docx/apaDocx.test.ts src/export/typst/data.test.ts src/export/chicagoStyleSame.test.ts src/export/apaText.test.ts`:
  ```
   Test Files  6 passed (6)
        Tests  74 passed (74)
  ```
  None skipped. Added: apaDocument +2 (17), apaPdf +1 (6), apaDocx +1 (12), typst/data +2 (30).
- PINNED `npm test -- src/export/chicagoUnchanged.test.ts`: `Test Files  1 passed (1)` / `Tests  12 passed (12)`. `git status --short src/export/__snapshots__`: ` M src/export/__snapshots__/chicagoUnchanged.test.ts.snap`, which is FX-9's reviewed diff (2 lines, file last written 2026-12-14 16:10, before this card); this card wrote nothing there. Chicago bytes unchanged.
- CARGO: not run; no Rust file changed and `src/export/typst/index.test.ts` was not needed (the card's line).

## Mac-only check
In the built app, an APA project (no template) with two sections: Export > PDF with the Typst engine, open it in Preview: each section title is centred and bold; the contents (if on) still list it one step in, as a level 2 entry.

## Document lines
- `docs/limitations.md`, APA bullet: "In APA exports each section title is centred and bold, like a level 1 heading; it stays a level 2 heading in the contents and in Word's styles."
