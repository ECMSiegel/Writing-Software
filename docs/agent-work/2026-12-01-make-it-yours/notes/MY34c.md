# MY34c (T448): citation notes from the T441 Opus review

Agent: agent-fb90 (Claude Code, Haiku). Files: src/research/citations.ts, src/research/citations.test.ts.

## Failing output before the fix

Saved in `node_modules/.cache/personal-word-beta/MY34c-before.txt`. Four new tests, all failing:
- editor-only book: received `Edited Volume (Press, 2020), 5.` (no editor name)
- two editors, no author: received `Edited Volume (Press, 2020), 5.`
- journal with no journal name: received `Jane Smith, “Article,”  5 (2025): 8.` (empty italic slot)
- publishedDate: journal received `Jane Smith, “Article,” Journal.` (year missing)

## Changes

(a) Editor-only book. `authors()` takes an optional role (default "author"); an editor role never falls back to `s.authors`. For a book with no author, the editor names are printed first: `Jane Smith, ed.,` or `eds.` for two or more editors (`namesForRole` count). Short notes use the editor's family name with no "ed." Bibliography: `Smith, Jane, ed.`
(b) Journal with no name. Non-short notes and bibliography entries fall back to `manualRequired` (the existing "[Manual note required: ...]" / "[Manual bibliography entry required: ...]"). Short notes are unchanged, because they never print the journal name (existing short-note tests depend on this).
(c) publishedDate. Book, journal and website use `publishedDate` when the plain year is empty. Book and journal take the four-digit year from it; website prints it through the existing `chicagoDate` (e.g. "March 4, 2025"). Bibliography goes through the same code path, so it is fixed too (no separate bibliography printer gap found).

## Difference from the brief

- Journal name fallback. Existing test `bibliography.test.ts` ("Markdown and plain text exports ... exactly bibliographyItems order") uses a journal fixture ("Journal Beta") that sets `container: "Journal of Testing"` and no `journal`. With the placeholder alone, that test fails because the Markdown exporter escapes `[` and `]`. The fixture is clearly meant as a journal with a name, and cslImport sets `container` for every kind, so the printer now uses `container` when `journal` is blank. The placeholder appears only when both are blank. This is a judgment call: please check it. The alternative is to leave the placeholder and change that test's fixture (not in this task's files).
- Book/journal date: the year is printed, not the full publishedDate (Chicago uses the year for books and journals). Website prints the full date.

## Checks

- `npx vitest run src/research src/export`: 509 passed, 1 failed. The failure is the known endnotes-order test (`src/export/document.test.ts`, "places PDF endnotes after a two-section body..."). No `.snap` file changed (`git status -- '*.snap'` clean).
- `npx tsc -b`: 4 errors, all in `src/shortcuts/store.ts` (another task's work in progress). None in citations.ts or citations.test.ts.
- No browser run. No CSS touched.

## Open question for Chicago

- Should a book with an editor and an author both be shown? Left as is (author only, as before).

## Repair, 2026-12-02

Review (agent-15d0): the bibliography sort ignored the editor lead, so an editor-only book printed as "Smith, Jane, ed." but was filed under its title.

Fix: one helper `leadingName(s, bib, short)` in src/research/citations.ts (authors, or for a book with no author its editors). `citationParts` and the `bibliography()` sort key both use it, so printing and sorting cannot disagree. Author-led and title-led entries keep the same key as before.

Fail-first output (saved in `node_modules/.cache/personal-word-beta/MY34c-repair-before.txt`): the new test "files an editor-only book under its editor in bibliography order, not its title" fails with the order coming out by title (Alpha, Mid, Zulu).

After the fix:
- `npx vitest run src/research src/export`: 510 passed, 1 failed (the known endnotes-order test in src/export/document.test.ts). No .snap file changed.
- `npx tsc -b`: no errors in citations.ts or citations.test.ts.
- Reviewer probe (`node_modules/.cache/personal-word-beta/T448-review/probe.test.ts`, run with the vitest.config.ts in that folder). The probe rewrote `probe-out.txt`. ORDER line now reads:
  `ORDER: Anon. P, 2020. | F0, G0, ed. Zeta Volume. P, 2020. | Yu, Charles. T: Sub. P, 2020. | Zed, Z, ed. Alpha. P, 2020.`
  Editor-led entries now sort by their editor (Zed after Yu, F0 between Anon and Yu) instead of by title.

Not changed (listed by the reviewer as follow-ups): website "n.d.." double full stop, comma outside quotes for author-less websites, missing comma before "and" with two names, author+editor books never printing "ed.".
