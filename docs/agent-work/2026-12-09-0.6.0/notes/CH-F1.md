# CH-F1 -- Fixture data, part 1 (F01-F28)

Worker: wk-CH-F1 (haiku, medium). Task T606. Reviewer: rev-e1-b2.

## What changed
- Created `src/research/chicago/fixtures/shape.test.ts` (written first, run before the data).
- Created `src/research/chicago/fixtures/load.ts`: `loadFixtures(group)` (reads `./<group>.json` via `import.meta.glob`), `renderMarked(parts)` (italic parts wrapped in `*`), and the `Fixture` type.
- Created the five data files, 28 entries in total:
  - `names.json`: 4 (F02, F03, F04, F23)
  - `book.json`: 11 (F01, F05-F14)
  - `chapter.json`: 6 (F15-F20)
  - `journal.json`: 4 (F21, F22, F24, F25)
  - `website.json`: 3 (F26, F27, F28)
- No product code touched. No package installed. No browser or cargo run.

## Fail-first (shape test, empty folder)
Command: `npx vitest run src/research/chicago/fixtures/shape.test.ts`
Output (excerpt): `× holds F01 to F28 across the five files` / `AssertionError: missing F01: expected [] to include 'F01'` / `Tests 1 failed | 4 passed (5)`.
Log: `node_modules/.cache/personal-word-beta/v6/CH-F1-logs/fail-first.log`.

The checker's rejection of a blank `from` and of `verified: true` without `confirmedBy` is tested in the same file (two self-checks on `problems()`), so those are checked on every run rather than in a scratch copy.

## Check output
- `npx vitest run src/research/chicago/fixtures/shape.test.ts`: `Tests 5 passed (5)`. Log: `.../CH-F1-logs/pass.log`.
- Count: 28 ids F01-F28 present across the five files (4 + 11 + 6 + 4 + 3). Each file parses as JSON.
- `npx tsc -b` (log `.../CH-F1-logs/tsc.log`): 3 errors, all in `src/app/useCitations.ts` (owned by wk-W0-3, task T580; `PeekNote` import and implicit `any` at line 82). None in a file I hold. No error in `src/research/chicago/fixtures/`.

## Decisions taken (please check in review)
- Mixed confidence pairs in R8 (F02, F04): recorded the lower value (LOW). The `from` line names both.
- F22: the R8 note cells have no locator, so `locator` is "" (the R8 input says "same", which would include loc 41; the expected text does not show it). The expected text is copied as R8 prints it.
- F20 has no numbered rule in R8 (it cites an unnumbered M-rule): `rules: []`, `LOW`.
- `shortTitle`: none of the 28 needs a `source.shortTitle`, because `shortTitle(title)` prints every expected short title in this range. No field set.
- Expanded R8 "..." and "same" cells (F16-F19, F23 full and bibliography) from the named fixture and the row pattern. No text invented. No `null` cell (no case lists a null).
- Cells copied with their R8 punctuation as printed, including two places where R8 has no closing full stop: F10 short `Reyes, *Whose Marsh?*` and F14 bibliography `... Tern Press, n.d.`.
- Non-Chicago-type source fields used: `articleNumber` (F22, a new CH-1 field), `edition`, `website`, `publishedDate`, `accessed`, `url`, `doi`, `journal`, `container`. `suffix` and `organization` on creators as in the card.

## Mac-only check
None. No visible work: nothing to screenshot or hand-test.

## Document lines
None.

## Files not touched
`src/research/chicago/*.ts` (other than the new fixtures folder), `src/research/citations.ts`, `src/app/useCitations.ts`.
