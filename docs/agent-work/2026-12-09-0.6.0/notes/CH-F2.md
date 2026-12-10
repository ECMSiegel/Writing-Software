# CH-F2 -- Fixture data, part 2 (F29-F51)

Worker: wk-CH-F1 (haiku, medium). Task T607. Reviewer: rev-e1-b2.

## What changed
Seven data files under `src/research/chicago/fixtures/` (no other file touched):
- `thesis.json`: 3 (F29, F30, F31)
- `report.json`: 3 (F32, F33, F34)
- `conference.json`: 3 (F35, F36, F37)
- `newspaper.json`: 4 (F38, F39, F40, F41)
- `interview.json`: 4 (F42, F43, F44, F45; F44 added in the Repair below)
- `media.json`: 4 (F46, F47, F48, F49)
- `other.json`: 2 (F50, F51)

Total 23 of the 23 ids in F29-F51 (22 at first review; F44 added in the Repair below).

## Left out at first: F44 (settled by the reviewer; added in the Repair below)
F44 (unpublished interview by the writer, Bela Quist, Riverton, OR, 2025-03-03) has no title in R8 Part D. Every fixture needs a `source.title` for the shape check, and the card forbids inventing one. Its three expected texts are in R8 and are unchanged by a title, so the entry was removed from `interview.json` and not written in any form. Coordinator to decide: name a title for it (or say the title does not print), and I will add it in a follow-up. Its expected texts, for that follow-up:
- full: `Bela Quist, interview by author, Riverton, OR, March 3, 2025.`
- short: `Quist, interview.`
- bibliography: `Quist, Bela. Interview by author. Riverton, OR, March 3, 2025.`
- rules S8, S9, M15 (LOW); the bibliography entry is an owner question in R8.

## Fail-first
The shape test lives in `shape.test.ts` (CH-F1) and checks F01-F28 only, so it does not cover F29-F51. Its shape checks (`problems()`) run on every entry in the folder, including these 22, and pass. The fail-first for CH-F1 (missing ids on an empty folder) is in `notes/CH-F1.md`. The new entries were checked with the same `problems()` rule.

## Check output
- Id count, Python over all `*.json` in the folder: 50 entries, 50 unique ids, missing only F44. F01-F28 unchanged.
- `npx vitest run src/research/chicago/fixtures/shape.test.ts`: `Tests 5 passed (5)`.
- `npx tsc -b`: 1 error, `src/editor/extensions.ts(15,1): TS6133 'DocumentEnds' is declared but its value is never read` (owned by wk-ED-8, task T615). None in a file I hold.

## Decisions taken (please check in review)
- Where a short note differs from `shortTitle(title)`, `source.shortTitle` is set and `from` says so: F29 "Listening", F30/F31 "Heron Colonies", F35/F36/F37 "Cheap Sensors", F38/F39 "Ferry Line".
- Mixed R8 confidence pairs use the lower value: F30 (S2/M11), F45 (S8/S4 given as LOW), F51 (M14/O9).
- `unpublished: true` set on F31 (thesis), F35 and F36 (paper). F51 carries `genre` "unpublished manuscript" only.
- Thesis: "PhD diss." and "master's thesis" in `genre`; "ProQuest 9876543" as `archive` and `archiveLocation`.
- Report numbers in `reportNumber`; podcast season and episode in `season` and `episode`; talk date in `eventDate`; film platform in `container`.
- F42 and F46 expected texts are copied from R8 and agree with the current tests (`citationFixtures.test.ts`). F42's short is R8's "Bell, interview." (the test does not pin it).
- F41 month-only date stored as `publishedDate` "2023-02"; F40 unsigned so `creators` is empty.
- Expanded R8 "same" and "..." cells from F35 (F36), F46 (F47), F42 (F43, bibliography "same as F42 B").

## Mac-only check
None. No visible work.

## Document lines
None.

## Repair (opus-repair-b2, after rev-e1-b2's rejection of 2026-12-10T11:11)
The rejection listed three things; all three are done and nothing else changed.

### What changed
1. F44 added to `interview.json` (between F43 and F45). The title is not invented wording that prints: PLAN-CH-chicago.md "Defaults taken", row "Interview title when unpublished -- Stored (the form needs a title) but not printed -- R8 F44". Source: kind `interview`, stored title "Interview with Bela Quist", creators `[{role author, Bela Quist}]` with no interviewer (that is what prints "interview by author"), `unpublished: true`, `eventPlace` "Riverton, OR", `publishedDate` "2025-03-03". One case, locator "", full/short/bibliography R8's three cells (checked by script against the R8 Part D row: all three equal). Rules S8, S9, M15; LOW; `verified: false`; `from` names R8 F44, says the title is stored but not printed (the CH Defaults row) and that the bibliography entry is an R8 owner question (R8 owner Q4; the plan's default prints it).
2. `media.json`: F48 `source.medium` = "film", F49 `source.medium` = "podcast" (R8's inputs say film / podcast; CH-13 picks its form by `medium`).
3. `src/research/chicago/fixtures/shape.test.ts` registered on T607; its id test now runs F01 to F51 ("holds F01 to F51 across the twelve files").

### Fail-first (loop to F51, before F44 was added)
```
 ❯ src/research/chicago/fixtures/shape.test.ts (5 tests | 1 failed) 21ms
     × holds F01 to F51 across the twelve files 14ms
AssertionError: missing F44: expected [ 'F01', 'F05', 'F06', 'F07', …(46) ] to include 'F44'
 Test Files  1 failed (1)
      Tests  1 failed | 4 passed (5)
```

### Check output after the repair
- `npx vitest run src/research/chicago/fixtures/shape.test.ts`: `Test Files 1 passed (1)`, `Tests 5 passed (5)`.
- Python over all 12 `*.json`: 51 entries, 51 unique ids, none missing in F01-F51. F44's three texts equal R8 Part D's row (True True True). Media: F46 video, F47 video, F48 film, F49 podcast.
- `npx vitest run src/research/chicago`: 1 file, 5 passed (the shape test is the only test there now).
- `npx tsc -b`: 1 error, in `src/editor/extensions.ts` (not a T607 path; the same one noted above).
