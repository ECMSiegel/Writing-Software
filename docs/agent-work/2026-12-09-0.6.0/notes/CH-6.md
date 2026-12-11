# CH-6 -- Journal articles with an article number (T672) -- b3-ch6 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/chicago/journal.ts`: the part after the year prints the locator (note) or pages (bibliography); when that is empty it prints "article <articleNumber>" (via `articleNumberOf`). `status` not printed. Journal with no journal name still a placeholder.
- New `src/research/chicago/journal.fixtures.test.ts`: F21, F22, F24, F25 (journal.json) and F23 (names.json), all three modes.

## Fail-first
Before the edit: `2 failed | 3 passed`. F22 got "(2022)." with no "article e0457" in full and bibliography (log `node_modules/.cache/personal-word-beta/v6/CH-6-logs/fail.log`). F25 short also failed (see differences). After: 51 passed (journal fixtures, citations.test.ts, bibliography.test.ts).

## The dash
F21 and F23 expect "40–52" (en dash); the builder prints the stored "40-52". Not changed here (CH-6b). The test compares with the two dashes treated as equal, as names.fixtures.test.ts does.

## Differences between card and code
- Card says F25 passes today. Code says F25 SHORT fails: fixture "Adair, “Why Reeds?” 3." versus output "Adair, “Why Reeds?,” 3." (comma kept after "?" when there is a locator, `lead.ts`). `citations.test.ts:91` pins the comma version ("Did It Work?,” p. 12."), so the fixture and an existing test contradict each other. I changed neither (lead.ts frozen, test not registered, fixture text never edited). The test skips F25's short text only. COORDINATOR MUST DECIDE: which is right; if the fixture, lead.ts and citations.test.ts:91 change together.
- Stop-and-ask check ("a project stores an article number in pages"): grep of tests/ for "e0" found only UUIDs; nothing to do.

## Checks
- UNIT(journal.fixtures, citations.test.ts, bibliography.test.ts): 3 files, 51 passed.
- TSC: no error in journal.ts or journal.fixtures.test.ts.

## Chicago output lines
Only for a journal with an article number and neither locator nor pages: full note before "... (2022), https://doi..." after "... (2022): article e0457, https://doi..."; bibliography before "(2022). https://..." after "(2022): article e0457. https://...". No snapshot fixture holds such a source (chicagoUnchanged.test.ts not run by me; nothing in it uses articleNumber, inferred).

## Mac-only check
None (pure text).

## Document lines
None.
