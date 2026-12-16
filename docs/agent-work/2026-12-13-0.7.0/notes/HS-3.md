# HS-3 -- Comparison: "No changes" once, one wording for a removed section, its text shown (T867, w1d-sonnet-e)

## What changed
- src/organization/RevisionComparison.tsx (steps 2 to 4):
  - the change counter `<span aria-live>` is drawn only when there are changes ("Change N of M"); both buttons stay, disabled.
  - `<p className="revision-summary">` is drawn only when `diff` exists (so a removed section has no summary line).
  - when the section is missing from the live project, the Snapshot column draws each old block as `<div className="revision-block"><p>{plainText(block)}</p></div>`; the Current column reads "This section was removed."
  - Compare section options use `fragmentLabel(e)`, plus " -- removed" when the live project has no entry with that id. Imports `fragmentLabel` from ./fragmentLabel (HS-2).
- tests/revisions.spec.ts: 3 new cases (titles below). tests/split-view.spec.ts: not edited (its Compare section option "Two" is still the same name).

## New case titles (tests/revisions.spec.ts)
1. "two identical states show 'No changes' exactly once"
2. "a section deleted after the snapshot shows its old text and one 'was removed' wording"
3. "pictures: comparison of an unchanged section, 2560 x 1415, light and dark"

## Fail-first (E2E, one slot run, log v7/HS-3-logs/run.log)
Built with RevisionComparison.tsx put back to the pre-edit copy for the build only; restored at once: `RESTORED: cmp identical`. Run of cases 1 and 2 on that build:
```
✘  1 tests/revisions.spec.ts:152:1 › two identical states show 'No changes' exactly once (7.1s)
    Locator:  locator('.version-pages').getByText(/^No changes\.?$/)
    Expected: 1
    Received: 2
✘  2 tests/revisions.spec.ts:163:1 › a section deleted after the snapshot shows its old text and one 'was removed' wording (1.5m)
    Test timeout of 90000ms exceeded.
    - waiting for getByRole('option', { name: /^Scratch -- removed$/ })
  2 failed
```
Case 1 fails for the right reason (two "No changes"). Case 2 fails first at the option label (the old menu has no " -- removed" row, step 4); it never reaches the empty Snapshot column or the two wordings on the old build, so those assertions are shown to pass on the new build but not shown failing on their own.

## Checks
- `npx tsc -b`: no output. Spec TSC (strict brief command) on tests/revisions.spec.ts: exit 0, no output.
- GUARDS (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): 3 files, 33 tests passed.
- E2E real build (same slot run; revisions, split-view, layout-invariants, fp-version-pages): `7 failed, 6 skipped, 88 passed (6.4m)`.
  - revisions.spec.ts: all 8 cases pass, including the 3 new ones.
  - 6 skipped = layout-invariants "T8 screenshots" (baseline screenshot-env skips).
  - T8 "revision-compare controls sit on one centre line" passes (stop-and-ask about losing the span did not trigger).
  - 7 failed, NOT this card's, all 90 s timeouts at SETUP clicks before any comparison step: fp-version-pages:65, :105, :171 (light, dark) wait for the sidebar button "Snapshots & history" (the same step that fails my-history:108 in HS-5's run); split-view:224 waits for "New section"; layout-invariants:597 (862 x 682, 850 x 600) waits for the Research group title ("element is not visible"). The sidebar rows are not visible in those windows: another card's work in the shared tree (narrow window / tuck). Coordinator: these need their owners. fp-version-pages assertions about the compare screen were therefore NOT reached this run.

## Pictures seen (v7/HS-3-real/..., 2560 x 1415)
- hs3-unchanged-dark.png: compare screen of an unchanged section: one line "No changes." under Previous change / Next change (both greyed); Snapshot and Current columns both read "Same words". Only one "No changes" on the screen. Light version taken the same way (not opened separately).
- hs3-removed-light.png: Compare section reads "Scratch -- removed"; Snapshot column shows "Scratch words that were deleted"; Current column reads "This section was removed."; there is no summary line and no counter text. The test left the section menu open, listing "Opening" and "Scratch -- removed" (checked). Dark removed picture exists, not opened.

## Mac-only check
Take a snapshot, delete a section, open the snapshot, pick the deleted section in Compare section: its old text shows on the left and "This section was removed." on the right.

## Document lines
- "A section deleted and then made again is a new section: in a comparison the old one shows as removed (sections are paired by their identity, not their title)."

## For the coordinator
- The Compare section label for an unchanged-title fragment now reads with its ellipsis (fragmentLabel); split-view.spec's "Two" option is a section, unchanged.
