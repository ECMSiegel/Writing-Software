# CH-8 -- Theses and dissertations (T674) -- b3-ch5 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/chicago/thesis.ts` rewritten: gate is title, institution, four-digit year (typed `year`, else year of `publishedDate`) and a genre (`genreOf` then `normalizeThesisGenre`); author via `authors()` (structured or legacy); short title via `shortTitle(s)` (no longer required). Note `Author, "Title" (genre, Inst, Year), locator, database.`; bibliography `Author. "Title." Genre, Inst, Year. database.`; genre first letter lower-case in the note (PhD stays "PhD diss."), upper-case in the bibliography. Database: `Archive (ID)`, or `Archive` alone, else DOI/URL; none when `unpublished`.
- New `thesis.fixtures.test.ts` (F29-F31). `citationFixtures.test.ts`: removed the two thesis entries (master's genre; no archive_location) from "keeps unqualified ... manual-required"; every other entry kept.

## Fail-first
Fixtures test against the old `thesis.ts` (restored from `git show HEAD:` for the run, then put back): `3 failed` (F29, F30, F31). Difference: the card says F29 passes today; it fails because the fixture uses the new typed fields (genre, archive, archiveLocation) while the old builder read raw `cslData`. After: 3 passed.

## Checks
- TSC: no error in thesis.ts, thesis.fixtures.test.ts, citationFixtures.test.ts.
- UNIT `thesis.fixtures.test.ts citationFixtures.test.ts bibliography.test.ts citations.test.ts chapter.fixtures.test.ts`: 5 files, 71 passed (the old-shape PhD ProQuest test at citationFixtures :182-190 still passes unchanged).

## Chicago output lines
No line of `chicagoUnchanged.test.ts` fixture "d" differs for the thesis (diff checked: only the CH-3 seven-author line and the website line from another card). Output changes only for sources that were placeholders before: master's or other genres, a thesis without archive number, with a URL/DOI, with no short title, or with a legacy author. The shape formatted before (PhD diss., ProQuest, number, no URL) is unchanged.

## Differences card / code
F29 fails today (see above). Nothing else.

## Mac-only check
None (pure text). Hand-test line: a master's thesis with a URL reads `Name, "Title" (master's thesis, College, 2020), 22, URL.`

## Document lines
`docs/limitations.md`: "Theses of any type now format in Chicago (the genre is taken as typed, PhD becomes PhD diss.); the form is unverified."

## Repair (b3-repair, after b3-rev-c's rejection)
What the rejection listed, and nothing else:
1. `src/research/chicago/thesis.ts`, `lowerFirst`: lowers the first letter only when the first word is an ordinary capitalised word (`/^[A-Z][a-z'’]*(\s|$)/`), so "MA thesis", "M.A. thesis", "MSc", "DPhil", "EdD" and "PhD diss." keep their capitals in the full note; the "PhD" special case is gone (the rule covers it).
2. `src/research/chicago/thesis.fixtures.test.ts`: new block "thesis genre capitals in the note" (comment: reviewer-added, not fixture data, unverified): the full note keeps "MA thesis", "M.A. thesis" and "DPhil thesis" as typed; "Doctoral dissertation" prints "doctoral dissertation" in the note and "Doctoral dissertation" in the bibliography.

Fail-first (new cases against the old `lowerFirst`):
```
     × "MA thesis" prints as typed in the full note
     × "M.A. thesis" prints as typed in the full note
     × "DPhil thesis" prints as typed in the full note
Received: "Ana Ruiz, “Tides” (mA thesis, Lakeside University, 2020)."
Received: "Ana Ruiz, “Tides” (m.A. thesis, Lakeside University, 2020)."
Received: "Ana Ruiz, “Tides” (dPhil thesis, Lakeside University, 2020)."
      Tests  3 failed | 4 passed (7)
```
After the repair:
- `npm test -- src/research/chicago/thesis.fixtures.test.ts src/research/citationFixtures.test.ts src/research/bibliography.test.ts src/research/citations.test.ts`: 4 files, 69 passed (F29-F31 and the new cases included).
- `npx tsc -b`: no errors.
- Chicago output lines: none new (the snapshot fixtures' thesis uses "PhD diss.", which prints as before).
