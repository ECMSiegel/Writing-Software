# MN-4 -- The date in the Research panel (w1d-sonnet-c)

## What changed
- src/research/ResearchPanel.tsx: "Saved copy --" date now `formatDate(new Date(source.snapshot.fetchedAt), true)` (import from ../dates).
- tests/my-research.spec.ts: in "a website source opens its saved copy", region "Saved copy" must contain /Saved copy -- Mon D, YYYY, H:MM AM/PM/. (A line from an earlier agent also checks "Saved: " in the opened page copy, which was already formatDate; kept.)

## Fail-first
Run once in the slot (one-run rule), so fail-first shown by evaluation: old expression `new Date().toLocaleString("en-US")` gives "12/15/2026, 4:23:03 AM"; the regex test on "Saved copy -- "+that returned false.

## Checks
- npx tsc -b: no output (clean).
- GUARDS: 3 files, 33 tests passed.
- E2E (slot 2): "19 passed (54.5s)" for my-research + research-library; slot released status=0. 0 skipped.
- Tests/ tsc strict check: not run separately (one added line, uses existing imports).

## Pictures
None asked for by this card.

## Mac-only check
Open a website source with a saved copy in the Mac app; the line reads "Saved copy -- Dec 15, 2026, 4:23 AM" style.

## Document lines
None.
