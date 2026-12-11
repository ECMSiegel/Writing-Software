# ED-4 notes -- snippets on whole words, agreeing with counts (CLAIMED)

## What changed
- `src/organization/replaceAll.ts`: new `makeSnippet(text, from, to, reach)` (reach in characters; cut inside a word moves in to a whole word, never past the match; trim; "…" on each cut side). `findInProject` now walks the same textblocks as `rewriteRun` (non-text inline nodes = LEAF, shown as a space), counts and snippets (first 3) come from the same ranges. Image alt text is no longer used.
- `src/native/search.ts`: `snippet` calls `makeSnippet(..., 80)` (browser stand-in).
- `src-tauri/src/search.rs`: `snippet` follows the same rule on byte offsets (80 chars each side); name and arguments unchanged. Only caller is `search_project` (stop condition not met); `Hit.snippet` is only displayed (`SearchResults.tsx:97`), never a key.
- Ellipsis is in all three places (card step 2); the "default if unanswered" (sidebar only) was not needed because no stop condition was met.
- Tests: `replaceAll.test.ts` (new "snippets" block), `searchResults.test.ts:68`, `search.rs` (new `snippet_starts_and_ends_on_whole_words`, updated old length assertion), `tests/my-find-project.spec.ts:55` now exact text.

## Fail-first
- TS, old `findInProject` with new tests: `Tests 6 failed | 14 passed (20)` (the four makeSnippet cases, the alt-text case, the whole-words case).
- Rust, old `snippet` with new tests: `test result: FAILED. 7 passed; 2 failed` (`snippet_starts_and_ends_on_whole_words`, and the updated `searches_sections...` giving the 90-letter run unsnapped).

## Checks
- TSC: no errors. UNIT(src/organization src/library src/native): 315 passed (one unrelated `libraryStore.test.ts` failure under load passed alone). GUARDS: 33 passed.
- CARGO full: 159 passed, 1 failed (my own test's wrong expectation, fixed); after the fix `cargo test ... search`: 9 passed, 0 failed.
- E2E (my-find-project, sidebar-search): 14 passed, 8 skipped (the pre-existing screenshot cases gated on an env var).

## Mac-only check
- In the Mac app, search a word in a long paragraph: the library search results and sidebar hits start and end on whole words with "…" where text is cut; a hit count equals the number of matches in the section.

## Chicago output lines
None.

## Document lines
- user-guide (Find): "Search results show a few words around each match, starting and ending on whole words; '…' marks where text was left out."
