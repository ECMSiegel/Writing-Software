# TY-3 notes (board T719, worker w1b1-ty) -- CLAIMED, not verified

## What changed
- `src/export/typst/data.ts`: the TY-2 guard is gone. Now converts: tables (columns, `colWidths` copied, `headerRows` by the old exporter's row-group rule, colspan/rowspan from `placeSpans`, cell blocks in the same shape, nested tables kept, headings in cells `outlined:false`, page breaks in cells dropped as the old exporter does), pictures (`index`, `format`, size, `keepNext`; bytes in `images` in first-use order, no dedup), footnotes (first reference `{note:k}`, repeat `{text, sup:true}`, `notes` from `noteParagraphs` with italics kept), endnote mode (`notes: []`, no `note` runs, `createEndnoteBlocks` appended), bibliography (`{title, entries}` or `null`), `contents` marker (position as `pdf/index.ts` does) and `bodyStart` marker (`frontMatterBlockCount`).
- `src/export/typst/data.test.ts`: TY-3 guard test replaced by 10 cases (3a, 3a2, 3b, 3c, 3c2, 3d, 3e, 3f, 3g, 3h); 26 tests in the file.
- `src/export/typst/types.ts`: unchanged (the D8 bibliography entry shape was already `{heading, runs}`).
- `src/export/document/` and `src/export/pdf/` untouched.

## Card says / code says
- Stop-and-ask check, repeated reference: `pdf/geometry.ts` `paginate` keeps a `drawn` set and draws a note only on the first page that cites it, so a repeat gets no second entry. D8's rule holds; no stop.
- `tocEntries` returns only level 1 and 2 headings with non-blank text; `outlined` (TY-2) counts level only. The contents block decision uses `tocEntries` (as the old exporter), so an empty-text heading sets `outlined` but never produces a contents block alone.
- Contents position: the old exporter uses `layout.titlePage` (not `titlePageUnnumbered`) for "after the first page break"; I used `titlePageFirst` as the card says. Both are true only for Chicago today. No difference now.

## Fail-first
The new cases were run against a stub `typstData` returning `blocks: [], notes: [], bibliography: null`: `Tests  26 failed (26)` (all, including 3a to 3h). With the code: `Tests 26 passed (26)` after one test-expectation fix of mine (the model ends a Chicago first section with its own page break, so 3f expects a trailing "pageBreak").

## Checks
- UNIT: `npx vitest run src/export/typst/data.test.ts` -> 26 passed.
- `npx tsc -b`: no error in `src/export/typst/*` (other workers' files had errors at the time, not touched).
- `grep -n templateId src/export/typst/*.ts`: prints nothing. `git status --short src/export/document src/export/pdf`: prints nothing.

## Mac-only check
None (pure data).

## Chicago output lines
None: no existing export code changed.

## Document lines
None for this card.
