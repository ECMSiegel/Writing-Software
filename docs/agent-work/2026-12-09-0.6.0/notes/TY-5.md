# TY-5 notes (board T721, worker b4-ty5) -- CLAIMED, not verified

## What changed
- `src/export/typst/fonts.ts`: `planFonts(project, blocks, fontSource)` returns `{ plan: FontPlan; faces: Uint8Array[] }`. Keyword fonts give Times New Roman / Arial / Courier New and no faces. A chosen font is accepted by `pdfTypefaceVerdict` (same refusal reasons as the PDF export); then regular, bold, italic, bold italic are resolved. Runs' families are collected with the same walk as `loadFonts` (table cells, headings bold). One `resolve` per family and style (cached), a throwing `resolve` counts as null, restricted faces never go in. Faces ordered by lowercase family name, then regular, bold, italic, bold italic.
- `src/export/typst/fonts.test.ts`: 9 tests (cases a-h of the card plus table/heading bold and the name-mismatch drop).
- Nothing in `src/export/pdf`, `fontSource.ts`, `documentFont.ts` touched (`git status --short src/export/pdf src/export/fontSource.ts` printed nothing).

## Card says / code says
- The regular face is always requested for every family, even when a run asks only bold: it names the family (Default if unanswered: regular's name wins, faces with a different name are dropped; tested).
- Body font setting is read as `{...defaultDocumentSettings, ...project.documentSettings}.font`, as `documentBlocks` does.

## Fail-first
Stub `planFonts` (empty plan, no faces) in place of fonts.ts, then restored (`cmp` identical to my saved copy):
`Tests  9 failed (9)` (all of a to h and the extra case).

## Checks
- UNIT `npx vitest run src/export/typst/fonts.test.ts`: 9 passed.
- `npx tsc -b`: no line mentioning `typst/fonts`.

## Mac-only check
None (pure TypeScript; real font files are only seen by the engine cards).

## Chicago output lines
None.

## Document lines
None.
