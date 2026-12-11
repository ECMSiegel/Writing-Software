# AP-5 notes (T664, worker b4-ap5) -- CLAIMED, not verified

## What changed
- `src/research/citationStyle.ts`: `markKind` now follows D1: under APA a record with a `sourceId` and empty (trimmed) text is "inline"; everything else, and every mark under Chicago, is "note".
- `src/research/noteForms.ts`: `resolveCitationContext` takes a new branch `apaCitationContext` when the style is APA (after the Chicago line `const ordered = firstOccurrences(...)`): in-text marks get no entry, notes are numbered from 1, form always "full", locator as stored. The Chicago path below it is not edited.
- New `src/research/apa/input.ts`: `apaInput(project, settings)` and `apaInputStats` (a walk counter for the test). Section walks are cached in a `WeakMap` keyed on the entry's `content` object. A walk makes "groups" of marks with only spaces between; `apaInput` then splits a group into clusters by kind: a note mark or a narrative mark ends a cluster, a narrative mark is a cluster of one. `listIds` = cited sources (scope "cited", default) or all sources (scope "all"); `sources` = list sources plus cited sources, in the project's order. `noteCites` = first occurrence of each text+source note. `ApaCite.locatorLabel` is filled from `Footnote.locatorLabel` (key left out when empty, so keys stay stable).
- New `src/research/apa/punctuation.ts`: `swapForCitation`, `insertBeforePunctuation` per D7.
- Tests: `citationContextApa.test.ts` (4), `apa/input.test.ts` (13), `apa/punctuation.test.ts`, `citationStyle.test.ts` (2 added).

## Decisions where the card is silent
1. `swapForCitation` returns `{ before, after }`: print `before`, the citation, then `after`. `before` ends in one space (an empty `before` stays empty; "anything else" leaves a trailing `(` alone, per D7). Trailing spaces after a moved mark are dropped.
2. In a block quote the text is unchanged except one added space if it does not end in a space.
3. `insertBeforePunctuation` is 1 only when the text ends exactly in `.` `,` `;` `:`; `said. ` (with a space) is 0.
4. A text+source note appearing in the text twice gives one `noteCites` entry; a mark whose footnote record is missing breaks a cluster and gives nothing.
5. The walk treats any non-space inline node (text, image, hard break) between two marks as a break.

## Fail-first
Before steps 2-5 the four test files failed: `Test Files 4 failed (4)`, `Tests 3 failed | 8 passed` (the other tests failed to import their missing modules). Log: `node_modules/.cache/personal-word-beta/v6/AP-5-logs/failfirst.log` (tail). Example: `FAIL citationStyle.test.ts > under APA a source note with no text is an in-text mark... expected 'note' to be 'inline'`; `citationContextApa`: `expected ... locator "12"` failure.

## Check output
- `npx tsc -b`: no output (`AP-5-logs/tsc.log` empty).
- `npm test` on the card's UNIT list (`AP-5-logs/unit.log`): `Test Files 1 failed | 7 passed`, `Tests 6 failed | 85 passed`. Everything passes except `chicagoUnchanged.test.ts`.

## Chicago output lines (Decision 20)
Chicago path of `resolveCitationContext` untouched; `markKind` returns "note" for Chicago as before; nothing imports the new files. `chicagoUnchanged.test.ts` fails the same 6 cases as at the start of the batch (a/b/c Word parts, d documentBlocks, d Word parts, d PDF hash), copied: none comes from this card. The Chicago deep-equality case is in `citationContextApa.test.ts` (compares a no-style project and an explicit "chicago" with today's context) and `citationContext.test.ts` still passes.

## Screenshots
None (no visible work).

## Mac-only check
None: pure functions, no editor or app behaviour yet.

## Document lines
- `docs/limitations.md` (APA): "In an exported APA paper, a citation directly after a period or comma is moved before it, except inside a block quote; a citation after a question mark or exclamation mark keeps the mark where it is."
