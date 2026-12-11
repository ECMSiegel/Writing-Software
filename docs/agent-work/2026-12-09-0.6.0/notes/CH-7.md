# CH-7 -- Websites with no author (T673) -- b3-ch6 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/chicago/website.ts`: in the bibliography, a website with no author (no leading name, editors included) and a site name starts with the site name ("Cairn Guides. “Pond Edge Planting.” March 4, 2025. URL."), and the site name is not repeated later. `websiteKind.sortKey` returns the site name in that case (else undefined, so the old order rule applies). Full and short notes unchanged. `changesOverTime` prints nothing.
- New `website.fixtures.test.ts` (F26, F27, F28, all three modes).
- Existing tests rewritten to the new text (card default; paths added to T673): `src/research/citations.test.ts` two cases of a website with no author and site "W": bibliography "“Pg.” W. Accessed January 2, 2024. https://e.org." -> "W. “Pg.” Accessed January 2, 2024. https://e.org."; "“Why?” W. https://e.org." -> "W. “Why?” https://e.org.". `bibliography.test.ts` was registered but needed no edit (my first sortKey returned "" and broke it; fixed to return undefined).
- Step 2 grep ("website" in src/research/*.test.ts, tests/*.spec.ts): bibliography.test.ts, bibtexImport, citationActions, citationCheck, citations, cslImport, lookup tests; tests/my-research.spec.ts, tests/research.spec.ts. Only the two citations.test.ts cases pinned an authorless website bibliography text. The e2e specs were not read line by line; see check below.

## Fail-first
Doctored builder (site-as-author switched off): `Tests 1 failed | 2 passed`, F28 bibliography received "“Pond Edge Planting.” Cairn Guides, March 4, 2025. https://example.org/pond." expected "Cairn Guides. “Pond Edge Planting.” March 4, 2025. https://example.org/pond." Restored: 3 passed.

## Checks
- UNIT(website.fixtures, citations.test.ts, bibliography.test.ts): 3 files, 49 passed.
- TSC: no error under src/research.
- E2E tests/research.spec.ts: log `node_modules/.cache/personal-word-beta/v6/CH-7-logs/e2e.log` 20 passed, none skipped.

## Chicago output lines
Bibliography of a website with no author and a site name:
- before "“Pond Edge Planting.” Cairn Guides, March 4, 2025. https://example.org/pond." after "Cairn Guides. “Pond Edge Planting.” March 4, 2025. https://example.org/pond."
- before "“Pg.” W. Accessed January 2, 2024. https://e.org." after "W. “Pg.” Accessed January 2, 2024. https://e.org."
- before "“Why?” W. https://e.org." after "W. “Why?” https://e.org."
Order: such an entry now sorts under the site name instead of the title. Does any chicagoUnchanged fixture hold an authorless website with a site name: unknown, not run by me.

## Mac-only check
None (pure text). Hand-test: cite a website with no author and a site name, export; the bibliography line starts with the site name.

## Document lines
`docs/limitations.md`: "A website with no author is listed in the bibliography under its site name (unverified against the manual)."
