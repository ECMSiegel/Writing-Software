# HS-1 notes (w1-sonnet-b, T864)
## What changed
- `src/history/VersionPages.tsx`: `numberNotes` exported; the inline computation moved out of `VersionContent` into exported `inlineFor(version, apa)`; unused `research` const removed.
- `src/history/TimeSlider.tsx`: private `SavedStatePreview({ version })` (APA input via `useMemo`, `useApaFormatted`, `numbers={numberNotes(version)}`, `inline={inlineFor(...)}`) replaces the inline sections block. Wording, classes and aria-label unchanged.
- `src/history/versionCitations.test.ts`: case "numberNotes counts every mark with no style, and only the free note under APA".
- `tests/my-history.spec.ts`: new test "a footnote mark in the recovery preview shows its number, not a question mark".
## Fail-first
- Unit: `TypeError: numberNotes is not a function`.
- E2E (HS-1-logs/ff.log, untouched src): `Expected: "1"  Received: "?"` at my-history.spec.ts:130.
## Checks
- TSC: no output. Tests tsc my-history.spec.ts: no output.
- UNIT src/history (timeSlider, versionCitations ...) + GUARDS + RATCHET: 6 files, 47 passed.
- E2E my-history + fp-version-pages (e2e.log): 11 passed, 0 skipped. New case title above.
## Mac-only check
A footnote number in the recovery preview, light and dark.
## Document lines
none.
## Progress
Done; in review.
