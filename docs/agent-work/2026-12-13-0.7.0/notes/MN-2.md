# MN-2 notes (w1-sonnet-b, T863)
## What changed
- New `src/dates.ts` (`formatDate(date, withTime?)`) and `src/dates.test.ts` (3 cases: day, time with 12:05 AM, invalid date).
- `formatDate` used in outline.ts (as `formatDay`, exact branch), Trash.tsx (date only), HistoryPanel, VersionPages, TimeSlider (both uses), BackupBlock ("Last backup:"), PageCopyView ("Saved:"), all with time except Trash.
- `tests/my-research.spec.ts`: the saved-copy test asserts the "Saved:" line matches the card's regex.
- Specs found: `tests/fp-version-pages.spec.ts` "two versions with the same name each show their own date" relied on seconds in the date (failed first run: both rows "Dec 14, 2026, 2:08 PM"). Registered on T863; the 1.1 s wait became `page.clock.setFixedTime(now + 2 h)` before the second snapshot. Card says: no such spec; code says: spec needs seconds.
## Fail-first
`npm test -- src/dates.test.ts`: "Test Files 1 failed ... no tests" (module missing). E2E first run: fp-version-pages:125 failed with `Expected: not "Dec 14, 2026, 2:08 PM"` (the spec above).
## Checks
- TSC `npx tsc -b`: no output, exit 0.
- Tests tsc for tests/fp-version-pages.spec.ts, tests/my-research.spec.ts: no output.
- UNIT dates, outline, chicago/text: 3 files passed, 33 tests passed.
- GUARDS + RATCHET (4 files): 35 passed.
- E2E 7 specs: 37 passed, 1 failed (the spec above, 1.4m), log v7/MN-2-logs/e2e.log. After fix, fp-version-pages alone: 9 passed (e2e2.log). 0 skipped.
## Remaining toLocale* on dates (step 7)
- src/app/paneWriter.tsx:190, src/app/EditorArea.tsx:104 ("Kept from" removedAt): MN-3.
- src/app/HealthPopover.tsx:13 `when`: MN-3.
- src/research/ResearchPanel.tsx:581 "Saved copy -- <fetchedAt>": no card named here; coordinator to assign (RS/MN-4?).
- SettingsPage.tsx:305 goalDay is a string/number counts: ST-10; others (words, characters, goals) are number counts, not dates.
## Mac-only check
None beyond reading a date in History, Trash, Storage and a saved page copy (en-US wording is fixed, so system region cannot change it).
## Document lines
"Dates read Dec 12, 2026; with a time, Dec 12, 2026, 7:19 PM; never seconds."
