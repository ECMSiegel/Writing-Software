# CH-3 -- Names: more than six authors, legacy suffixes, organisations (T669) -- w1b2-ch (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/chicago/names.ts`: `authors()` with more than six authors in the bibliography now prints first (inverted), then authors 2 and 3, all joined with ", ", then ", et al." (no "and"). Four to six keep ", and" before the last; two keep the existing and/", and" rule. Legacy name strings with a trailing suffix (Jr., Sr., II, III, IV, with or without a comma before it, case-insensitive) are split by a private `splitSuffix`: `inverted` gives "Smith, Mary, Jr.", `surname` gives "Smith", the natural form is "Mary Smith Jr." (comma dropped). A plain name is unchanged. New export `isOrganization(c)` (true only when `organization === true`).
- New `names.test.ts` (suffixes x5 x2 comma forms, plain name, author counts 2/4/6/7/12, notes with 7, isOrganization, literal creator prints as one name) and `names.fixtures.test.ts` (F02, F03, F04, F23, all three modes).

## Fail-first (untouched `names.ts`, both new files run)
`15 failed | 7 passed`: F04 bibliography received "Reyes, Ana, Tomas Weil, and Ines Koch, et al." (expected "..., Ines Koch, et al.") -- the "and before et al." bug is REPRODUCED. Suffix cases: received 'Jr., Mary Smith' (and 'Jr., Mary Smith,' for the comma form) instead of 'Smith, Mary, Jr.'. Seven-author case: 'F1, G1, G2 F2, and G3 F3, et al.'. isOrganization: "is not a function". F23 also failed first, but for a reason that is not names (below).
After the change: names.test.ts, names.fixtures.test.ts, citations.test.ts, bibliography.test.ts: 4 files, 68 passed.

## Difference between card and code
Card says F23 "may pass". Code says F23's bibliography prints the page range "40-52" (hyphen) while the fixture text has "40–52" (en dash). That is the journal builder's page-range rule, nothing to do with names (path `src/research/chicago/journal.ts`, fixture `fixtures/names.json` F23). I did not touch the journal builder or the fixture data. `names.fixtures.test.ts` therefore compares with en dashes read as hyphens (comment in the file); when the journal card writes the en dash the helper can be dropped. Coordinator: please decide who owns the en-dash page range.

## Checks
- UNIT(`names.test.ts names.fixtures.test.ts citations.test.ts bibliography.test.ts`): 68 passed.
- TSC: `npx tsc -b`, no error in `src/research/`.
- No existing test pinned "et al." in the bibliography (grep of citations.test.ts, bibliography.test.ts).

## Chicago output lines
`npm test -- src/export/chicagoUnchanged.test.ts` (no -u; log `node_modules/.cache/personal-word-beta/v6/CH-3-logs/snap.log`): 3 failed, 9 passed, all in fixture project "d: every source kind, cited twice". All three come from one change, the seven-author journal article in the bibliography:
- documentBlocks (bibliography part text): before "One, Ann, Ben Two, and Cy Three, et al. " ; after "One, Ann, Ben Two, Cy Three, et al. ". Same text in the full entry: before "One, Ann, Ben Two, and Cy Three, et al. “Seven Authors Wrote This.” Journal of Crowds 3 (2023)." after "One, Ann, Ben Two, Cy Three, et al. “Seven Authors Wrote This.” Journal of Crowds 3 (2023).".
- Word parts: `word/document.xml`, the same bibliography text, before "...and Cy Three, et al." after "...Cy Three, et al.". Only that difference found in the part I compared (searched the line for the author text; I did not diff every other character).
- PDF hash: changed; this is the expected consequence of the same text (inferred, not separately proven).
Differences not mine: none seen. The owner approved the more-than-six form.
Legacy suffix change: no snapshot fixture holds a legacy suffixed name, so none shows.

## Mac-only check
None (pure text formatting). Hand-test line: export a bibliography with a source of seven authors and check it reads "Last, First, Second Person, Third Person, et al."

## Document lines
`docs/limitations.md`: "Chicago bibliography entries with more than six authors list the first three names then 'et al.', as 18th edition says (unverified against the manual). Older names typed with Jr., Sr., II, III or IV are split correctly."
