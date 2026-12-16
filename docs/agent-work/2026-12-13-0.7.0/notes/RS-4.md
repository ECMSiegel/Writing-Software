# RS-4 -- Author labels in capitals; APA calls a citation a citation (T958)
Worker: w1d-opus-s (Opus). State: CLAIMED (Chromium only).

## What changed
- `src/research/SourceForm.tsx`: a small `capital(role)` helper is used for a creator row's title, its field labels, its name-type label and its Remove name (RS-D6). Examples: "Author 1", "Author 1 given name", "Author 1 family name", "Author 1 organisation or literal name", "Author 1 name type", "Remove Author 1". The stored `role` stays lower case. MN-5's spelling "organisation" is kept.
- `src/research/ResearchPanel.tsx` (RS-D7, APA only; every Chicago string is unchanged):
  - `citationCount(notes)` counts the notes whose `markKind(note, data)` is "inline". `usedInCounts(all, citations, quotes)` gives "N citation(s)", then "N footnote(s)" only when there is one, then the quotes. Under Chicago it gives "N footnote(s), N quote(s)" as before.
  - Used in's count line and the source-list summary (`sourceNotes` now also returns `citations`) both use it.
  - The section's `aria-label` is "Citations of this source" under APA ("Footnotes from this source" under Chicago). The empty line under APA reads "No citations of this source yet. Use Cite here."
  - `renderFootnote`: the row's label and its `data-research-title` (the rail's name) say "Citation" when `markKind` is "inline", else "Footnote". `markKind` always returns "note" under Chicago, so Chicago rows read "Footnote".
- Specs (Decision 7):
  - `tests/research-library.spec.ts`: the two exact queries became "Editor 1 ..." and "Author 1 organisation or literal name".
  - `tests/ch-source-names.spec.ts`: the 7 exact queries became "Remove Translator 1" (4), "Remove Author 1" and "Author 1 name type" (2). Queries without `exact` ignore case and were left alone.
  - `tests/ap-research-panel.spec.ts`: the APA test's "Footnotes from this source" became "Citations of this source". The Chicago test's line is unchanged.
  - `tests/w9-used-in.spec.ts`: no change needed. It is Chicago only, and its "1 footnote" and "0 footnotes" still hold.
- `tests/rs-labels-used-in.spec.ts` (new, 6 cases).

## Specs found
- `tests/fx-apa-note-box.spec.ts`, registered on T958 (`files add`) before it was edited. It looked up the APA Used in section as "Footnotes from this source" in "FX-7 (a)" and in "FX-7 SHOTS" for APA. Both now use "Citations of this source" under APA, and the SHOTS loop keeps the Chicago name for Chicago.
- Also checked by grep: `tests/layout-invariants.spec.ts:647,659` read "0 footnotes, ..." for a source without citations, in a Chicago project, so it is unchanged. No other spec reads the APA strings.

## New cases
1-3. `an author row reads "Author 1" with capitalised labels (Plain)`, `(Color)`, `(Night)`. A person author is brought in by a Zotero (CSL) import, because hand entry has no "Add author" for a person. The cases check the row title, the given and family labels (with their values), "Remove Author 1", that no text or label reads "author N" in lower case, and that the stored role is still `["author"]`.
4. `APA: one in-text citation reads 1 citation and its row is a Citation`: "1 citation, 0 quotes" in Used in and in the source-list summary, and the row label "Citation".
5. `APA: a citation and a note with text read 1 citation, 1 footnote`. A Chicago footnote is given its own words, then the project switches to APA (so it stays a note), and then a new Cite here adds a citation. It checks "1 citation, 1 footnote, 0 quotes" and the row labels "Footnote -- ..." and "Citation".
6. `Chicago: one cited footnote still reads 1 footnote`: the guard.

## Fail-first (tree after RS-3, product untouched)
Log `node_modules/.cache/personal-word-beta/v7/RS-4-logs/failfirst.log`
```
  ✘  1 ... an author row reads "Author 1" with capitalised labels (Plain)   -- waiting for getByText('Author 1', { exact: true }): not found
  ✘  2 ... (Color)  -- same
  ✘  3 ... (Night)  -- same
  ✘  4 ... APA: one in-text citation reads 1 citation and its row is a Citation -- getByLabel('Citations of this source'): not found
  ✘  5 ... APA: a citation and a note with text read 1 citation, 1 footnote -- Expected "1 citation, 1 footnote, 0 quotes", Received "2 footnotes, 0 quotes"
  ✓  6 ... Chicago: one cited footnote still reads 1 footnote
  5 failed, 1 passed
```

## Checks (`plancheck.py --checks RS-4`)
1. TSC `npx tsc -b`: no output, exit 0.
2. UNIT(src/research) `npm test -- src/research`: `Test Files 82 passed (82)`, `Tests 1094 passed | 3 expected fail (1097)`.
3. GUARDS: `Test Files 3 passed (3)`, `Tests 33 passed (33)`.
4. E2E: the card's six specs plus the found `tests/fx-apa-note-box.spec.ts`, slot 2. Log `node_modules/.cache/personal-word-beta/v7/RS-4-logs/e2e-1.log`
```
  64 passed (1.5m)
test-slot: 20:36:43 slot 2 released (RS-4) status=0
```
   Per file: rs-labels-used-in 6 (new), research-library 8, ch-source-names 6, w9-used-in 10, ap-research-panel 5, research 20, fx-apa-note-box 9. None skipped.
5. Spec type-check (the brief's line) on the five specs I edited or created: no output, exit 0.
6. PINNED: not needed (no export file). No citation's output changes, because only panel labels and counts changed. `markKind` and the formatters are untouched, as the unit run shows.

## Stop-and-ask items
- A citation's output changes: no.
- FX-8's filter lines differ from what this card edits: the count reads still use `inText(f)` as before. RS-4 only splits that same list by `markKind`.

## Mac-only check
- In the Mac app, open a source that came from Zotero: its author row reads "Author 1", with "Author 1 given name" and "Author 1 family name". In an APA project, cite a source once: its Used in reads "1 citation, 0 quotes" and the row says "Citation".

## Document lines
- user guide, Research panel: creator rows read "Author 1", "Translator 1" and so on. Under APA, Used in counts in-text citations as citations and notes with text of their own as footnotes, the footnote count shown only when there is one. The section is "Citations of this source", and its empty line reads "No citations of this source yet. Use Cite here."
