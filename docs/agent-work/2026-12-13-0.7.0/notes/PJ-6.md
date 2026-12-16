# PJ-6 -- Matching words are marked in each result (T901, w1d-sonnet-c)

## What changed
- NEW src/library/searchMarks.ts: `splitMatches(text, query)` pure function (trimmed query, case folded, original offsets kept where lower-casing lengthens a character, literal match, empty query -> one unmarked piece).
- NEW src/library/searchMarks.test.ts (9 cases).
- src/library/SearchResults.tsx: each snippet goes through `splitMatches(hit.snippet, normalized)`; hits are `<span className="search-hit">` inside the same result button (no new tab stop).
- src/library/search-results.css: added `.search-hit { font-weight: 600; color: var(--text); }`; removed the dead `.search-results-empty` rule (nothing renders that class since PJ-4; grep shows no use in src or tests).
- NEW tests/pj-search-marks.spec.ts (4 behaviour cases + 8 picture cases) and tests/pj-empty-lines.spec.ts (2 cases).
- Empty states: PJ-4 already removed "No results found."; pj-empty-lines checks exactly one "No matches in project names or text." and none of "No results found.", "No matching text.", "No matching projects.".

## Fail-first
- UNIT: before searchMarks.ts existed, `npm test -- src/library/searchMarks.test.ts` -> "Test Files 1 failed (1), Tests no tests" (module missing).
- E2E (added by w1d-sonnet-e after review; one slot run, log v7/PJ-6-logs/ff-and-real.log): built with src/library/SearchResults.tsx's snippet block put back to PJ-4's plain `{hit.snippet}` for the build only, restored at once: `RESTORED: cmp identical` (scratch copy of the real file vs src/library/SearchResults.tsx; I also checked `cmp` again after the whole run: same). tests/pj-search-marks.spec.ts on that build:
```
✘ 1 each result marks the typed word by weight and colour, with no fill
    Locator: locator('.search-result').first().locator('.search-hit')   Expected: 1   Received: 0
✘ 2 a partial word and a padded query mark just what was typed
✘ 4 a long passage with the match near its end keeps the mark in view at narrow width and opens by keyboard
✘ 5..12 pictures: three hits {2560x1415,1240x840} {light,dark} {plain,color}   (8 cases, same Expected 1 Received 0)
  11 failed
  1 passed (1.8m)     (case 3, "one result is one button...", counts Tab stops; it passes without marks, as it should)
```
Then the real file was built and the cases pass (below).

## Checks
- `npx tsc -b`: no output. Spec TSC (strict brief command) on both new specs: exit 0.
- UNIT: `npm test -- src/library/searchMarks.test.ts src/library/searchResults.test.ts` -> 2 files, 15 tests passed.
- GUARDS: 3 files, 33 tests passed.
- E2E (slot, log v7/PJ-6-logs/e2e.log): "69 passed, 8 failed (14.4m)". Passing: pj-empty-lines 2/2, pj-search-marks 12/12 (4 behaviour + 8 pictures), w9-projects-page and projects-screen all passed. The 8 failures are ALL in tests/pv-project-search.spec.ts (a..f, SHOTS light/dark), each a 90 s timeout at setup: the page snapshot shows the Research panel on its "Sources" tab and the spec never gets the "PDFs" tab (`Search all PDFs` box). These tests exercise PDF search, not `SearchResults` (the library text search). Probably another card's Research panel change in the shared tree (RS cards edit ResearchPanel.tsx/research.css); not proven by a base run. Coordinator: these 8 need an owner.
- New case titles: pj-search-marks: "each result marks the typed word by weight and colour, with no fill", "a partial word and a padded query mark just what was typed", "one result is one button: Tab lands once per hit and the mark is not a stop", "a long passage with the match near its end keeps the mark in view at narrow width and opens by keyboard", "pictures: three hits {2560x1415,1240x840} {light,dark} {plain,color}" (8); pj-empty-lines: "nothing found shows one message and none of the old empty lines", "a search that finds text shows no empty line at all".

## Pictures seen (v7/PJ-6/pj-search-marks-pictures-three-hits-*/marks-*.png)
- 2560x1415 light, "color" case: "IN THE TEXT" label; three results (Third, Quiet pier, Harbour notes). In each snippet the typed word is bold and black ("Lantern" in "Lanterns hang...", "lantern" in "A lantern near...", "Lantern" in "A Lantern was lit..."); the rest of the snippet is grey and regular. No fill behind any word. For "Lanterns" only the typed "Lantern" is bold, the "s" is grey (partial word handled).
- 1240x840 dark, plain: same: typed word bold in white, rest muted grey, no fill.
- Answer to "Which words in each result are the ones I typed?": the bold, brighter ones.
- Not opened one by one: the other 6 pictures. The "color" pictures use `document.documentElement.dataset.palette = "color"` set after load; the Color tint is not visibly different on this page (the page has few coloured parts). Treat Color as unseen for tint.
- Layout note (not this card): "IN THE TEXT" sits directly under the Start new project button with almost no gap.

## Mac-only check
Search a word in the Projects page: the typed word is bold inside each result, nothing is highlighted with a fill, and Tab stops once per result.

## Document lines
- "Projects page search results: the words you typed are marked in each result by weight and colour, never a fill."

## For the coordinator
- The sidebar's search snippets (parts WS/SB) can use `splitMatches` from src/library/searchMarks.ts.
- Long clipped passage at 862 x 682: the mark is in the viewport and Enter opens the section (pj-search-marks case 4).

## Reviewer repair (w1d-sonnet-e, 2026-12-15)
1. E2E fail-first: shown above (11 of 12 mark cases fail on the plain-snippet build; the build was doctored only inside the slot run and restored at once).
2. Real build, same slot run: `npm run test:e2e -- tests/pj-search-marks.spec.ts tests/pj-empty-lines.spec.ts tests/pv-project-search.spec.ts`: `8 failed, 15 passed (14.5m)`. 23 tests ran: pj-search-marks 12/12 pass, pj-empty-lines 2/2 pass, pv-project-search 1 of 9 passes (the one that needs no PDF) and 8 fail. The 8 failures (a, b, c, d, e, f, SHOTS light, SHOTS dark) are WS-17's, not this card's: each times out at its `addSource` setup, `page.locator(".group-title").filter({ hasText: /^Research$/ }).click()` ("element is not visible", 286 retries), before any PDF search. The error-context page snapshot shows the Research panel on its "Sources" tab with "Show sidebar" collapsed and the "Research sections" navigation listing Sources, Notes, From this folder, PDFs; the spec never gets to the "PDFs" tab. There is no SearchResults / library text search involved (no PDF or Research file touched by this card). Same symptom ("sidebar row not visible") fails layout-invariants MN-18, fp-version-pages and split-view:224 in other cards' runs; coordinator: the sidebar is not showing in these windows.
3. Stop-and-ask grep: `grep -rn 'No results found' src tests` finds only tests/pj-search-order.spec.ts:44 (PJ-4's, asserting it is absent) and tests/pj-empty-lines.spec.ts:24 and :33 (this card's, asserting it is absent): the stop condition is not met.
4. Removing the `.search-results-empty` rule in src/library/search-results.css was cleanup of PJ-4's now-dead selector (nothing renders that class and no test uses it); the card did not ask for it.
