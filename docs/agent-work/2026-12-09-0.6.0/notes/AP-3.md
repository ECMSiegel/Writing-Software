# AP-3 -- The APA engine formats a whole paper in one call (T662) -- worker b3-ap (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED. Every expected text below is from R1/T1 (library guides), `verified: false` (master Decision 18).

## What changed (all new files under `src/research/apa/`)
- `apaEngine.ts`: `formatApa(input): ApaFormatted`, synchronous, never throws (any exception becomes `failed` with its message and empty maps). The only file that imports `citeproc` and the two data files (`?raw`). Style and locale go through `CSL.parseXml` once per module load (first call) and are reused: two calls give equal results (tested). One `updateItems` with every source in `input.sources`; the reference list is built first, and `registry.getSortedIds()` then orders the items of each cluster. Narrative text is made from the parenthetical (glue a). `inText`: the first mark of a cluster holds the text, later marks `[]`. `inNote`: always the parenthetical. References are filtered to `listIds`; kind `other` shows `manualBibliography` or `[Manual reference entry required: <title>]`; an unpublished interview (type `personal_communication`) has no entry.
- `glue.ts`: the four fixes of Design D6 as pure functions: `orderByList` (b), `dropRetrieved` (c), `narrativeParts` (a), `sortTitleLed` (d, with `titleSortKey`).
- `htmlRuns.ts`: `htmlToRuns(html): CitationPart[]` (the trial's function, typed, trimmed; also reads `font-style:italic` spans and looks through other tags).
- `citeproc.d.ts`: `declare module "citeproc"` (`Engine`, `parseXml`; default export).
- Tests: `apaEngine.test.ts` (27), `glue.test.ts` (35), `htmlRuns.test.ts` (8). With `mapper.test.ts` the folder has 146 tests.

## Decisions I took where the card is silent (reviewer may overrule)
1. The engine lists an unpublished interview in `entry_ids` but prints no entry for it, so ids and entries are zipped after dropping `personal_communication` ids; if the counts still differ the call fails ("The reference list did not match the sources.") rather than pairing wrong.
2. A citation whose `sourceId` is not in `input.sources` is skipped (its mark gets no `inText`/`inNote` entry; the rest is formatted). The raw engine would otherwise fail the whole paper with an unreadable message. AP-5/AP-9/AP-10 decide what a mark with no entry shows.
3. A narrative flag is honoured only for a cluster of exactly one citation (the part's D7 says narrative marks are never in a cluster). In a multi-citation cluster the flag is ignored and the cluster is parenthetical.
4. Glue d decides "this entry starts with a title" by the plain text of the entry starting with the item's title; title-led entries are merged into the creator-led entries by title key with the leading A/An/The skipped. Limit: the merge assumes the engine's creator-led order is alphabetical by the text the entry starts with (true for APA); a leading particle ("de la Cruz") is compared as written.
5. `ApaCite.locatorLabel` (added in AP-2) is passed to `locatorToCsl`; an empty locator is left out of the cluster item.

## Fail-first
- `htmlRuns`, `glue`, `apaEngine` tests were written after a scratch print of real engine output, then run against the finished code (all green). To show they can fail: with `glue.ts` functions replaced by identity (`dropRetrieved` returns its input; `orderByList`, `narrativeParts`, `sortTitleLed` return their input / undefined) `npm test -- src/research/apa/glue.test.ts src/research/apa/apaEngine.test.ts`: `Failed Tests 25`, e.g. `x removes 'Retrieved' directly before a web address`, `x moves the date into brackets after the name`, `FAIL apaEngine.test.ts > fixture 2: narrative of two authors`, `fixture 12 ...`, `fixture 9: a page with no date has no dangling 'Retrieved'`, `an entry that starts with a title sorts without its leading article`. Log: `node_modules/.cache/personal-word-beta/v6/AP-3-logs/failfirst-identity.log`. `glue.ts` restored byte-identical (diff against the saved copy empty).
- First real-engine run also caught three bugs that are now fixed and tested: wrong html/entry pairing when an unpublished interview is in the list (an entry showed another source's text), a narrative title lost its closing quotation mark, and a placeholder entry broke the title-led merge (keys now come from the engine's own text).

## Check output
- `npm test -- src/research/apa src/export/chicagoUnchanged.test.ts`: apa folder 5 files, 146 tests passed (`AP-3-logs/unit2.log` is the apa-only run: `Test Files 5 passed`, `Tests 146 passed`).
- `npx tsc -b`: exit 0, no output (`AP-3-logs/tsc.log`).
- No file outside `src/research/apa/` imports the new files (`grep` empty), so a Chicago project does not load them. The lazy chunk is AP-6's and AP-22's check.

## Chicago output lines (Decision 20)
This card changes no existing file and nothing imports its files, so it changed no Chicago output. `chicagoUnchanged.test.ts` fails 6 cases right now (Word parts of a, b, c, d; documentBlocks and PDF hash of d): these come from other cards' approved Chicago changes (WD/CH/CB), not from this card. Copied for the record: `a: Word parts`, `b: Word parts`, `c: Word parts`, `d: documentBlocks`, `d: Word parts`, `d: PDF hash` (log `AP-3-logs/unit3.log`). Nobody ran it with `-u`.

## Screenshots
None (no visible work).

## Mac-only check
- Whether `citeproc` and `CSL.parseXml` run in the Mac app's WebView (WKWebView) and inside a module worker is not shown by Vitest (Node). AP-6 owns the worker; the speed on the Mac is unknown. Nothing here is wired into the app yet.

## Document lines
- `docs/limitations.md` (APA): "Group-author abbreviations (for example NCPR) are not made: the full name is used every time." "A newspaper page such as B3 prints with 'p.' in front." "A title typed with <i> tags shows in italics." "Titles print as typed: the app does not change them to sentence case." "A reference with no author is sorted by its title without a leading A, An or The; inside one author's same-year entries a leading article can give the letters a and b in a different order from the APA manual." "An APA project formats citations with the style file `apa.csl` (CC BY-SA 3.0) and the engine citeproc-js."
