# AP-2 -- Every source kind becomes engine input (the mapper) (T661) -- worker b3-ap (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- New `src/research/apa/types.ts`: `ApaCite`, `ApaInput`, `ApaFormatted`, `CslItem` (plus `CslName`, `CslDate`), `apaInputKey` (= `JSON.stringify(input)`), as in the part's Interfaces.
- New `src/research/apa/mapper.ts`: `sourceToCsl(source)` and `locatorToCsl(locator, label?)`. Behaviour exactly as the card's list: all 11 kinds (newspaper/magazine by `periodicalKind`, unpublished interview -> `personal_communication`, podcast `medium` -> `broadcast`, `other` -> `document`); creators by role to name arrays, `literal`/`organization` -> `{literal}`, `suffix` -> `suffix` + `comma-suffix`; legacy `authors[]` only when there is no `author` creator (last word family, Jr./Sr./II/III/IV peeled to a suffix); `publishedDate` else `year` (year, year-month, full date, other text as `{literal}`, empty none); `originalDate`, `eventDate`; container and publisher dropped when equal to a single group author; en-dash pages; DOI stripped of `doi:`, doi.org and dx.doi.org prefixes with case kept; edition digits only; `articleNumber`/`reportNumber`/`episode` -> `number` with hyphens escaped; `season` -> `collection-number`; `genre`, `medium`, `archive`, `archiveLocation` (CSL `archive_location`), `eventPlace`, `event`, `shortTitle`, `section`, `status`; `accessed` only when `changesOverTime`.
- New `src/research/apa/mapper.test.ts` (73 cases).
- The mapper reads CH-1's names exactly as CH-1 spelled them (`articleNumber, reportNumber, genre, medium, archive, archiveLocation, unpublished, eventPlace, eventDate, section, periodicalKind, status, originalDate, season, episode, changesOverTime, creators[].organization`); every one exists in `src/research/types.ts`, so no test is skipped. `creators[].abbreviation` is read by nobody (Design D6). `duration` is not mapped (the card does not list it).

## Differences between card and code / things to know
- Card says `ApaCite = { sourceId, locator, narrative }`. I added one optional field, `locatorLabel?: string`, so `Footnote.locatorLabel` (CH-1) has a place to travel to AP-3 and `locatorToCsl(locator, label?)` can use it (the plan says to read `locatorLabel` if present). An input without it behaves exactly as the card says. AP-5 (input builder) fills it from the footnote; AP-3 passes it as `locatorToCsl(cite.locator, cite.locatorLabel)`.
- `locatorToCsl("")` returns `{ locator: "", label: "" }` (the card is silent): AP-3 should leave the locator out when it is empty.
- Added roles `producer` and `composer` to the name mapping (the card lists six roles; the source form offers these two and `apa.csl` reads both), so they are not silently dropped. Remove them from `NAME_ROLES` in `mapper.ts` if the reviewer rules it out of scope.
- The trial mapper `research/trial-sources/...` named in the card is at `docs/agent-work/2026-12-09-0.6.0/research/trial-sources/citeproc/scripts/mapper.mjs` (no top-level `research/` folder).
- The card's "the engine accepts the item" is AP-3's check; this card does not load `citeproc`.

## Fail-first
- Test written first; with `mapper.ts` moved aside: `npm test -- src/research/apa/mapper.test.ts` -> `Test Files 1 failed (1)`, `Tests no tests` (import of `./mapper` cannot resolve). Log: `node_modules/.cache/personal-word-beta/v6/AP-2-logs/failfirst.log`. Mapper moved back; test file unchanged.

## Check output
- `npm test -- src/research/apa/mapper.test.ts`: `Test Files 1 passed (1)`, `Tests 73 passed (73)` (log `AP-2-logs/unit.log`).
- `npx tsc -b`: exit 0, empty log (`AP-2-logs/tsc.log`).
- Chicago snapshot (Decision 20): not touched; this card changes no existing file and nothing imports the new files yet.

## Chicago output lines
None.

## Screenshots
None (no visible work).

## Mac-only check
None needed: pure functions, nothing wired into the app.

## Document lines
- `docs/limitations.md`: nothing for this card. (Later, from the mapper: "A title typed with `<i>` tags shows in italics under APA"; a source with only `authors[]` text reads the last word as the family name, so particles ("van der Meer") and group names typed as text are wrong; write them in the creators list.)
