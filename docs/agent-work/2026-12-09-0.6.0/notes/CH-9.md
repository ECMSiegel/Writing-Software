# CH-9 -- Reports (F32-F34) -- CLAIMED
## What changed
- `src/research/chicago/report.ts`: real builder. Gate: title, 4-digit year (typed, else publishedDate), an author. Publisher = `publisher`, else `institution`. Report number via `reportNumberOf`, printed only when present. Italic title.
- New `src/research/chicago/report.fixtures.test.ts` (runs F32, F33, F34, all three modes).
- `src/research/citationContext.test.ts`: the ibid. test now uses a thesis with no institution (still a placeholder) instead of a report.
## Fail-first
With report.ts put back to the old `build: () => null`: "Tests 3 failed (3)". With the new builder: "Tests 3 passed (3)".
## Checks
- `npx tsc -b`: no output (clean).
- `npx vitest run report.fixtures citationContext noteForms`: 3 files, 21 tests passed.
## Chicago output lines (report kind)
Before: every report note, short note and bibliography entry was the "[Manual ... required]" placeholder. After, when title, year and an author exist:
- full: `Author, *Title*, Report no. N (Publisher, Year), locator, web address.`
- short: `Author, *Short Title*, locator.`
- bibliography: `Author. *Title*. Report no. N. Publisher, Year. Web address.`
A report missing title, year or author still gives the placeholder.
## Mac-only check
None needed (text only); a writer can add a report source and look at the note.
## Document lines
None.
