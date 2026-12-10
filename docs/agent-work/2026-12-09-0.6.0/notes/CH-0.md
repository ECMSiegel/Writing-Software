# CH-0 notes (wk-CH-0, T574)
## What changed
`src/research/citations.ts` now holds only citationParts/formatCitation/footnoteParts/footnoteText/bibliography/citationGuidance, needsManualNote, and re-exports CitationPart and shortTitle. Code moved by copying into `src/research/chicago/`: types, names, text, csl, manual, lead, finish, index, and one file per kind (book, journal, website, chapter, thesis, newspaper, interview, media, report, conference, other). No file in chicago/ imports `../citations`. Largest new file 60 lines.
## Differences from the card (no output change)
- `needsManualNote` stays in `citations.ts` (it calls `citationParts`; putting it in manual.ts would make a cycle, which step 6 forbids). manual.ts holds `manualPlaceholders` and `manualRequired`.
- `closeNote(parts, s, bib)` has the interface signature; the book locator push (", " + locator) is done in book.ts just before calling it (same order).
- `displayName` in csl.ts is exported as the card lists but unused: the four qualified bodies keep their own local line unchanged.
- Importer list: App.tsx, history/VersionPages.tsx, export/textExport.ts, export/document/notes.ts, research/{lookup.test, citationCheck, bibliography, NotePeek, citationContext.test, Cite, citationFixtures.test, bibliography.test, noteForms, ResearchPanel, CitationCard, citations.test}. Names used: all within the existing export list.
## Checks
- Fail-first: n/a (pure move). Doctored proof: changed " et al." to " et alx." in names.ts -> citations.test.ts + chicagoUnchanged failed (4 tests); reverted by hand, chicagoUnchanged 12/12 pass.
- Before and after: `npm test -- src/research src/export` 57 files, 676 tests pass both times.
- `npx tsc -b` clean.
- Snapshot `src/export/__snapshots__/chicagoUnchanged.test.ts.snap` sha1 0b30d202... before and after (untracked file, as AP-G left it). No test file changed.
- NOT run: E2E (tests/research.spec.ts, tests/my-research.spec.ts) and RATCHET; the split touches no UI and unit proof covers output. Reviewer/coordinator may run E2E in a slot.
## Mac-only check
None (no rendering change).
## Document lines
None.
