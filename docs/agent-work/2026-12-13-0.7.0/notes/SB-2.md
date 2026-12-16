# SB-2 -- With a search active the Manuscript heading shows, a result's name stands apart from its snippet, and the matching words are marked (investigate)

Task T984, worker w1d-opus-r (Opus). Ledger row SB-d; review V5. Defaults S1 and S7. State: CLAIMED (Chromium only).

## Findings (investigate)
- **Heading: not reproduced.** At 1440 x 900 with "committee" typed: (a) the Manuscript `.group-heading` count is 1; (b) its rect lies inside `.sidebar-groups`; (c) `.sidebar-groups` `scrollTop` is 0 and the list has no `data-scroll-top`. The run printed `SB-2 heading: count 1, inside true, scrollTop 0, data-scroll-top false`. The pictures at 850 x 600, 862 x 682, 1440 x 900 and 2560 x 1415 all show the heading. None of the three suspects applies. Following the card's default, I changed no product code for the heading and added a hand-test line (the second read's picture may have been taken with the list scrolled by the capture).
- (d) On the untouched tree the result's name was `rgb(108, 108, 116)` (`--muted`), the same as its snippet. Reproduced.
- (e) On the untouched tree no snippet had a mark. Reproduced.
- (f) On the untouched tree a long section name in a result wrapped instead of being cut (`scrollWidth` was not larger than `clientWidth`). Picks, the open section and the marks already held when the same query was typed again.

## What changed
- `src/components/ProjectSidebar.tsx`: a local `markHits(snippet)` renders both `.find-hit-snippet` spans (section/fragment results and footnote results) as text pieces. Each match is a `<span className="search-hit">`. The matches come from `findTextRanges(snippet, query, { caseSensitive: false, wholeWord: false })` (`src/organization/findCore.ts`), the same rule and the same options `findInProject` / `findFootnotesInProject` use. The result buttons, their `aria-label`s and the "Replace in project" row are untouched.
- `src/organization/organization.css`, the `.find-hit` rules only:
  - `.find-hit[aria-label] .row-label:not(.find-hit-snippet)` gets `color: var(--text)` plus `overflow: hidden; white-space: nowrap; text-overflow: ellipsis` (one line with its own end cut, case (f)). No weight, no size, no hover rule.
  - `.find-hit-snippet .search-hit` gets `font-weight: 600; color: var(--text)`, with no background.
  - No margin, padding, gap or height, so `layoutBudget.json` is unchanged.
- `tests/sb-search-list.spec.ts` (new), 4 cases:
  1. `a search keeps the Manuscript heading in view; a result's name is darker than its snippet` -- (a), (b), (c) logged, (d); the Replace row stays muted.
  2. `the typed text is marked in every snippet, sections and footnotes, and nothing else is` -- (e). For each query, in every snippet: each mark is exactly the typed text (case ignored), weight 600, `--text`, transparent background. The rest of the snippet contains no unmarked occurrence, is weight 400 and is `--muted`. "the" is in no mark. Queries: `committee` (the Unicode expansion "İİİ" before the match does not move the mark; long passages clipped with "…" on both sides for both a section and a footnote; marks read `["committee"], ["Committee"], ["committee"]`), `committee met` (phrase: one mark, nothing more), `commit` (partial), `COMMITTEE` (mixed case; the mark keeps the text's own case), `met.` (punctuation). The accessible names `Introduction -- 1 match` and `Main text footnote -- 1 match` are unchanged.
  3. `typing the same query again keeps the picked rows, the open section and the marks; a long name is cut on its own line` -- (f): Conclusion open, Introduction and Main text picked with Shift+Cmd-click, the last letter deleted and typed again. The picked rows, the snippets' HTML and the open section are unchanged. The long name is `nowrap` with an `ellipsis`, is cut, and has the same height as a short name.
  4. `pictures: the search results at four sizes, light and dark, Plain and Color` (SHOTS).

## Card says / code says (Decision 9)
- The card says to render `splitMatches(snippet, query)` (PJ-6) and, in the same step, to "Use findInProject and findFootnotesInProject semantics (case insensitive, wholeWord false)". The two disagree: `splitMatches` trims the query and folds case with `toLowerCase`, while the search does neither (it matches with a `giu` regex on the untrimmed query). So `splitMatches` could mark text the search did not count: a trailing-space query, or "i" inside "İ", which lower-cases to two characters. I used `findTextRanges`, the search's own function, so a mark is exactly what the search counts. The class name `search-hit` and its look (600, `--text`, no fill) match PJ-6's, as the Interfaces line asks. I did not message the coordinator; the reviewer rules.
- "Preserve the actual hit range across clipping": `makeSnippet` never cuts inside the match it was made for and moves its edges to whole words, so the marks are the real hits. Known limit, recorded rather than fixed (`src/organization/replaceAll.ts` is not on this card): `makeSnippet` shows a section's line with every whitespace character and the stand-in for a footnote mark or picture turned into a space. A query typed with a space could therefore be marked across "word[footnote mark]word" in a snippet, where the search itself did not match. The reverse can also happen: a query pasted with a no-break space finds its hit, but the hit may be left unmarked. Both need a typed query containing a space plus one of those rare characters in the text.
- The card's (f) asks for the long name "on one line with its own end cut". That needed `nowrap`/`ellipsis` on the name, beyond step 3's colour line. It is in the same `.find-hit` selector, with no weight, size or hover.

## Fail-first (untouched tree)
Log: `node_modules/.cache/personal-word-beta/v7/SB-2-logs/failfirst-2.log`. The first attempt, `failfirst.log`, failed in the seed because entry ids must be UUIDs; that is fixed.
```
SB-2 heading: count 1, inside true, scrollTop 0, data-scroll-top false
  ✘  1 ... › a search keeps the Manuscript heading in view; a result's name is darker than its snippet
  ✘  2 ... › the typed text is marked in every snippet, sections and footnotes, and nothing else is
  ✘  3 ... › typing the same query again keeps the picked rows, the open section and the marks; a long name is cut on its own line
  ✘  4 ... › pictures: the search results at four sizes, light and dark, Plain and Color
    Error: (d) the result's name is in the text colour
    Expected: "rgb(36, 36, 40)"
    Received: "rgb(108, 108, 116)"
    Error: "committee": a mark in "İİİ The committee met. The report followed on…"
    Expected: > 0
    Received:   0
    Error: the long name is cut
    Expected: true
    Received: false
    Error: expect(locator).toBeVisible() failed   (.find-hit-snippet .search-hit)
  4 failed
```

## Checks (`plancheck.py --checks SB-2`)
1. TSC `npx tsc -b`: exit 0, no output.
2. BUDGET + GUARDS (with hoverEmphasis and designTokens) `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/hoverEmphasis.test.ts src/designTokens.test.ts`: `Test Files 6 passed (6)`, `Tests 55 passed (55)`. No budget number changed.
3. Spec type check (`npx tsc --noEmit ... tests/sb-search-list.spec.ts`): exit 0, no output.
4. E2E `scripts/test-slot.sh "SB-2" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/sb-search-list.spec.ts tests/sidebar-search.spec.ts tests/my-find-project.spec.ts tests/fp-quiet-scroll.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/SB-2'`. Log: `node_modules/.cache/personal-word-beta/v7/SB-2-logs/e2e-3.log`.
   ```
   Running 42 tests using 3 workers
     8 skipped
     34 passed (53.3s)
   test-slot: 19:38:11 slot 2 released (SB-2) status=0
   ```
   - `tests/sb-search-list.spec.ts`: 4 executed (new; titles above), 0 skipped.
   - `tests/sidebar-search.spec.ts`: 7 passed, 8 skipped (`screenshots light/dark plain/color [floating]`). This matches BASELINE (7 / 0 / 8).
   - `tests/my-find-project.spec.ts`: 10 passed (BASELINE 10).
   - `tests/fp-quiet-scroll.spec.ts`: 13 passed (BASELINE 13).
   - The earlier full run (`e2e-1.log`: 33 passed, 8 skipped, 1 failed) failed only in my picture case. Its Color pass reloaded at 850 x 600, where the sidebar starts hidden; it now reloads at 1440 x 900. `e2e-2.log` (the spec alone) shows 4 passed.

## Pictures (SHOTS)
Folder: `node_modules/.cache/personal-word-beta/v7/SB-2/sb-search-list-pictures-th-e4803-ht-and-dark-Plain-and-Color/`. 16 files named `sb2-search-<plain|color>-<light|dark>-<W>x<H>.png` at 2560x1415, 1440x900, 862x682 and 850x600. Each starts from the seeded project (Introduction open) with "committee" typed in "Search project" and the pointer parked at (0, 0). Question: "Can you see at once which words matched, and is each result's name darker than its snippet?"
- Looked at `sb2-search-plain-light-2560x1415.png`: yes. "committee" / "Committee" is semibold in black inside the grey snippets, and Introduction, Main text and Footnote in Main text are in the text colour above their grey snippets. The Manuscript heading shows under the results. The footnote snippet's mark is cut by the snippet's own ellipsis at the sidebar's edge ("commi…").
- Looked at `sb2-search-color-dark-850x600.png`: yes. Same reading in dark, and the heading shows at the smallest window, with the results list scrolling under its fade.
- Not looked at one by one: the other 14 (each is asserted to show a `.search-hit`).

## For the owner / coordinator
- Decide (default taken): marks use the search's own match rule (`findTextRanges`), not `splitMatches`. The reason is in "Card says / code says".
- Known limit, not fixed: in rare cases a snippet mark can disagree with the search, around a footnote mark, a picture or a no-break space (see above). Fixing it means returning the hit ranges from `src/organization/replaceAll.ts`, which is not on this card.

## Hand-test line
- Type a word that appears in several sections into "Search project", in the Mac app, in a project long enough that the sidebar list scrolls. Scroll the list down first, then type. Is the Manuscript heading still visible above its rows? (SB-d, not reproduced in the browser: count 1, inside the list, scrollTop 0.)

## Mac-only check
- In the Mac app (WebKit), the semibold marks and the name colour in light and dark: does the name read darker than its snippet, and is each typed word visibly heavier?

## Document lines
- "A search result's name is in the normal text colour and its snippet is muted; in the snippet the words you typed are semibold in the normal text colour, with no fill, as on the Projects page."
