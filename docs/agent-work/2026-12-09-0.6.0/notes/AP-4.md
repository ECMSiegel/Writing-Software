# AP-4 -- The 48 APA cases written as tests (T663)

Worker: b6-ap4 (Haiku, medium). Reviewer: b6-rev-d. Rejected once by b6-rev-d (2026-12-11 11:21 UTC); repaired by b6-repair (Opus), see "Repair" at the end. The counts, lists and fail-first below are the repaired ones.

## What changed
- `src/research/apa/fixtures.ts` (new): the 48 cases from R1 section 7 (ids 1-48) and 6 list-rule cases from T1 section 4 (ids 49-54), as data. Each case has `id`, `title`, `from` (R1 s7 row number, T1 s4, or the Defaults taken row used), `verified: false`, the `Source` objects, the parenthetical and narrative citations with expected text (`*x*` for italic runs, real en dashes), and the expected reference entries. Header comment: "Expected text from library guides, not the APA manual; unverified (master Decision 18)."
- `src/research/apa/fixtures.test.ts` (new): runs every case through `formatApa` (`apaEngine.ts`) and compares text and italic runs. A case with a recorded limit is `it.fails` and names the limit. Also one structural test: ids 1 to n in order (more than 48), every case has `from` and `verified: false`, and every case after 48 has a `from` starting "T1 s4".
- No product code, no engine code, no glue, no data file changed.

## Counts (Acceptance)
- 54 cases: the 48 R1 cases (ids 1-48) and 6 T1 s4 list-rule cases (ids 49-54). 51 pass, 3 are `it.fails` (each names its limit), 0 skipped.
- Of the 48 R1 cases: 46 pass, 2 `it.fails` (21, 31). Of the 6 list-rule cases: 5 pass, 1 `it.fails` (54, the D6 limit).
- Plus 1 structural test (passes). Vitest total: 52 passed, 3 expected fail (55 tests).

## Passing as expected (51 cases)
1-20, 22-30, 32-48 (46 R1 cases); 49, 50, 51, 52, 53 (list rules).

## Expected failures (`it.fails`, 3)
- 21: `Source.eventDate` holds one date, so the range June 12-14 cannot be typed. Not in T1 (T1 typed the range straight into the CSL item); found by AP-4. Kept by the reviewer's ruling.
- 31: `ApaCite` has no secondary-source field, so "as cited in" cannot be formed (T1 used the CSL item `prefix`). Found by AP-4. Kept by the reviewer's ruling.
- 54: recorded limit, Design D6 (T1 s4): a leading "The" is not skipped when one author's same-year titles get their letters. Engine: Moss beds 2020a, The apple wall 2020b, Zebra grass 2020c; APA: The apple wall 2020a, Moss beds 2020b, Zebra grass 2020c. Checked in a scratch probe that this is the reason it fails.

## List-rule cases (T1 s4; ids 49-54, `from` starts "T1 s4")
- 49 suffix only when needed: one Brandt 2018 alone is "(Brandt, 2018)", and its entry has no letter.
- 50 same surname and same year: A. Rivera 2020 and M. Rivera 2020 get initials in text; Adams 2020 does not; list order Adams, Rivera A., Rivera M.
- 51 three-author twins (One, Two, Three 2020 / One, Two, Four 2020): every name, "(One, Two, & Three, 2020)", narrative "One, Two, and Three (2020)".
- 52 letter-by-letter sorting, apostrophes ignored: MacDonald, Mcdonald, Oneal, O'Neil, Vance.
- 53 no author and no date: title first, "n.d.", "(*Alpha Tides*, n.d.)", entries in title order.
- 54 leading article inside one author's same-year titles: `it.fails` (above).
- Et al. disambiguation (4-author twins) and 21+ authors are R1 cases 45 and 4, so they are not repeated.

## Choices made by the worker (each is a fixture expectation, not an engine change)
- Fixture 4: R1 lists 19 names and "Ueda" for 21 authors. The 20th is filled in as "Tanaka" (inferred).
- Fixture 5: expects the full group name every time, as the Defaults row says ("no abbreviation"). R1 row 5 expects "[NCPR]" at first use; this is a recorded limit (T1 s3), but the case passes on the Defaults expectation. The report carries `genre: "Report"` (as T1 typed it) so the entry prints "(Report No. 7)"; same for fixture 20.
- Fixture 16 and 19: curly apostrophe in printed titles and genre (engine form, Defaults row "curly apostrophe in titles").
- Fixture 38 "in press" is typed as the year. Fixture 47 uses T1's short title "A complete and practical guide" and T1's URL https://example.org/bees (R1 writes only "URL").
- Fixture 23 types the page in `pages` ("B3"), fixture 26 the platform in `publisher` ("YouTube"), fixture 27 the medium as "Audio podcast episode": the inputs T1 used.
- Fixtures 10 and 12 type their clusters out of list order (10: bj, bb; 12: bj, ok, bb, ol) so the list-order glue is exercised; the expected text is unchanged.
- Fixtures 32-34: parenthetical only (card). Fixture 28: in-text is "(Ames, 2011)" (engine), the entry is the placeholder.
- Fixture 21 and 31 use the card's input shape; neither can be formed from it.

## Fail-first (Decision 10 / card)
First run (b6-ap4) was wrong for this file: in `AP-4-logs/failfirst.log` fixtures.test.ts failed 2, 7, 8, 9 but not 12 (only apaEngine.test.ts's fixture 12 failed), because clusters 10 and 12 were typed already in list order. Repaired run, after typing them out of list order: see "Repair" below.

## Check output
- `npm test -- src/research/apa/fixtures.test.ts`: 52 passed, 3 expected fail (55), exit 0 (log `AP-4-logs/repair-unit2.log`).
- `npx tsc -b`: exit 0, no output (log `AP-4-logs/repair-tsc.log`).
- Chicago snapshot test: not run (Decision 20). Nothing here changes Chicago output.

## Chicago output lines
None. AP-4 adds test data only.

## Mac-only check
None. No visible work.

## Document lines
For `docs/limitations.md` (FIN cards, not this task), ready to paste:
- APA citations are checked against 48 library-guide cases and 6 list-rule cases that are not yet confirmed against the APA manual. Known gaps: a newspaper page such as "B3" prints without "p."; a date range for a conference cannot be typed; "as cited in" cannot be written; when one author has several works in one year and a title starts with "The", "A" or "An", the year letters may not follow APA's order.

## Open for the reviewer
- Fixture 4's 20th author ("Tanaka") is inferred from the alphabet (T1's fixture list uses the same name).

## Where an expectation differs from R1's printed text, and why
R1 section 7 is typed in plain text; the expectations follow the engine where a Defaults taken row or T1 says so.
- En dashes in page and date ranges (R1 types hyphens): 1, 2, 3, 10, 16, 17, 21, 31, 35, 40, 41, 42, 43, 46. The mapper turns a page hyphen into an en dash, as APA wants (R1 #35 itself says "with en dash").
- Journal italics (R1: `*Journal, 14*(2)`; engine: `*Journal*, *14*(2)`, comma plain): 1, 2, 3, 4, 10, 31, 38, 40, 41, 42, 43, 46. Defaults row "Italic comma after a journal name": the engine's form.
- Curly quotation marks in #8's parenthetical and narrative (R1: straight quotes): the engine typesets quotes.
- Curly apostrophe in #16's container title (Defaults row) and in #19's genre "Master’s thesis" (same reason).
- "…" in #4 (R1: ". . ."): Defaults row "21+ authors ellipsis".
- #5: no "[NCPR]" (Defaults row: group-author abbreviation not supported).
- #23: "B3" without "p." (Defaults row; R1 has "p. B3").
- #46: title printed as typed (Defaults row "Sentence case").
- #47: R1 writes "URL"; the case uses T1's https://example.org/bees.
- #4: R1 names 19 authors and Ueda; the 20th (Tanaka) is filled in (T1 used the same name).
- #28: R1 gives the placeholder for in-text too; the case expects the engine's in-text "(Ames, 2011)" and the placeholder entry (Defaults row "kind other").
- #35, #36, #37 narrative: R1 puts the locator in a tail after the quote ("(pp. 104-106)", "(para. 4)", "(Chapter 3)"); the case expects it inside the narrative bracket, "Okafor (2019, pp. 104–106)" (Defaults row "Narrative with a page": the app cannot place text after the quote).
- #32, #33, #34: only the parenthetical is checked (card); R1's narrative tails and sentence punctuation are not.
- #31: R1's narrative ("Delacroix's study (as cited in Okafor, 2019)") is not checked; the parenthetical is `it.fails`.
- #11, #45, #48: R1 elides the rest of the entries with "..."; #11 and #45 check the first words only; #48 writes full entries with the site name "Cairn Hobby Guides" and no URL filled in (R1 names neither).
- #39: R1 gives the order only; the case checks the order only.

## Findings for the coordinator
Input findings made while writing the cases. Not engine changes and not this card's to fix; for whoever owns the mapper, the source form or the hand-test sheet.
- A report with no `genre` prints "(No. 7)", not "(Report No. 7)"; the expected form ("Report No.") needs `genre: "Report"` (reviewer ruling: R1's "(Report No. n)" is the expected form).
- `Source.section` ("Newspaper section or page label" in `src/research/types.ts`) is never printed; only `pages` reaches the entry.
- `medium: "podcast"` (the value `types.ts` documents) prints "[Podcast]"; "[Audio podcast episode]" needs that exact medium text.
- A video platform typed in `container` prints "In *YouTube*"; it must be in `publisher` to print "YouTube.".
- With no `shortTitle`, a long no-author title is printed whole in text.

## Repair (b6-repair, Opus, 2026-12-11)
What the rejection listed, and what was done:
1. Six `it.fails` rested on the fixture's own input. Changed the inputs to T1's (`research/trial-sources/citeproc/scripts/fixtures.mjs`): #5 and #20 `genre: "Report"`; #23 `pages: "B3"` (was `section`); #26 `publisher: "YouTube"` (was `container`); #27 `medium: "Audio podcast episode"` (was "podcast"); #47 `shortTitle` and T1's URL (entry now ends "Site Name. https://example.org/bees"). Dropped their `limit`; all six pass. #21 and #31 stay `it.fails`.
2. "Findings for the coordinator" added (above).
3. Fixture 10's joint cluster now cites bj, bb and fixture 12's cluster bj, ok, bb, ol (out of list order), same expected text. Fail-first re-run on a scratch copy of `src/` outside the tree (`/private/tmp/claude-502/s/133683773634/scratchpad/b6-repair/ap4failfirst`, `node_modules` linked, `glue.ts` replaced by identity functions; only `src/research/apa/fixtures.test.ts` run). Summary:
   ```
        × fixture 2: two authors, narrative with 'and' 90ms
        × fixture 7: book with no author: title stands in 87ms
        × fixture 8: newspaper with no author: title in quotes 41ms
        × fixture 9: website, no date: n.d., no dangling Retrieved 37ms
        × fixture 10: same author and year: year letters follow the list 129ms
        × fixture 12: one cluster ordered by the list 92ms
    Test Files  1 failed (1)
         Tests  41 failed | 11 passed | 3 expected fail (55)
   fixture 10: AssertionError: parenthetical 3: expected '(Brandt, 2018b, 2018a)' to be '(Brandt, 2018a, 2018b)' // Object.is equality
   fixture 12: Expected: "(Brandt, 2018a, 2018b; Okafor, 2019; Okafor & Lindqvist, 2020)"
               Received: "(Brandt, 2018b, 2018a; Okafor, 2019; Okafor & Lindqvist, 2020)"
   ```
   Fixtures 2, 7, 8, 9 and 12 all fail in fixtures.test.ts, and 10 and 12 fail on the list-order glue (b). Log: `node_modules/.cache/personal-word-beta/v6/AP-4-logs/repair-failfirst.log`.
4. Six T1 s4 list-rule cases added (ids 49-54, `from` "T1 s4 ...", `verified: false`); 54 is `it.fails` naming D6. The structural test now accepts ids 1 to n in order (more than 48) and checks that every case after 48 comes from "T1 s4".
5. Notes: the differences from R1's printed text are listed above; counts updated (51 cases pass, 3 `it.fails`, 0 skipped; Vitest 52 passed with the structural test; at least 40 passing holds).
Checks after the repair: `npm test -- src/research/apa/fixtures.test.ts` 52 passed, 3 expected fail, exit 0; `npx tsc -b` exit 0, no output. Only `src/research/apa/fixtures.ts`, `src/research/apa/fixtures.test.ts` and this file changed.
