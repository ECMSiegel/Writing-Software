# HS-5 -- The panel's Take snapshot button is quiet (T872, w1d-sonnet-e)

## What changed
- src/history/HistoryPanel.tsx: the "Take snapshot" button (Snapshots tab) is wrapped in `<div className="cluster">` and no longer has `className="primary"`; Plus icon and click handler kept.
- NEW tests/p07-hs-panel.spec.ts, 2 cases: "Take snapshot in the Snapshots panel is a plain button at the heading's left edge" (computed background transparent; box left within 1 px of `.panel-title`'s) and "pictures: the Snapshots panel, light and dark, 2560 x 1415".

## Fail-first (E2E, log v7/HS-5-logs/run.log, one slot run)
Built with HistoryPanel.tsx put back to the filled `className="primary"` button for the build only; restored at once: `RESTORED: cmp identical` (copy in scratch vs the file). Run on that build:
```
✘  1 tests/p07-hs-panel.spec.ts:4:1 › Take snapshot in the Snapshots panel is a plain button at the heading's left edge (1.9s)
    Error: expect(received).toContain(expected) // indexOf
    Expected value: "rgb(0, 105, 217)"
    Received array: ["rgba(0, 0, 0, 0)", "transparent"]
  1 failed
  1 passed (9.1s)     (the picture case, which asserts nothing about the fill)
```
(rgb(0, 105, 217) is the old filled blue.)

## Checks
- `npx tsc -b`: no output.
- Spec TSC (strict brief command) on tests/p07-hs-panel.spec.ts: exit 0, no output.
- GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: Test Files 3 passed, Tests 33 passed.
- E2E real build (same slot run; p07-hs-panel, my-history, layout-invariants): `3 failed, 6 skipped, 48 passed (5.4m)`.
  - p07-hs-panel 2/2 pass (new cases: the two titles above).
  - 6 skipped = layout-invariants "T8 screenshots" (comments/fragments/revision light and dark), same as baseline's screenshot-env skips.
  - 3 failed, NOT this card's (they fail at setup, 90 s timeouts, before any Take snapshot step):
    - layout-invariants:597 "MN-18: Capture quote ... at 862 x 682" and "... at 850 x 600": `.group-title` "Research" "element is not visible" (sidebar not showing at a narrow window; the Replace/Capture MN-18 cards and WS narrow-window work are in the shared tree).
    - my-history:108 "a footnote mark in the recovery preview shows its number": times out waiting for the "Snapshots & history" sidebar button (HS-1's case, another card).
  - The hs-panel change cannot reach these steps. Coordinator: they need their owners.

## Pictures seen (v7/HS-5-real/p07-hs-panel-pictures-the--e2c78--light-and-dark-2560-x-1415/)
- 2560 x 1415 light and dark, Snapshots tab: "Take snapshot" with its plus is a plain text button, no fill, in the page's normal text colour, below the line "Milestones you chose to keep."; not full width. Its box starts at the heading's left edge (test: within 1 px); the plus ink sits about 14 px inside the heading's text edge because buttons carry their own padding. Not changed (card asked for the box edge).
- Other sizes not asked for (card: 2560 x 1415 light and dark).

## Mac-only check
Open Snapshots & history in the Mac app: "Take snapshot" is a plain button with a plus, not a blue bar.

## Document lines
- none.

## Known failures not mine (recorded, not fixed)
The three listed above, plus none of the brief's list appeared here.
