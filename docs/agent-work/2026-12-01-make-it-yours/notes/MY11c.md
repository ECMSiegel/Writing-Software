# MY11c (T432): spec updates for delete-at-once with Undo

Tests only. No src/ or src-tauri/ edits.

## Baseline (before edits), slot 1, log node_modules/.cache/personal-word-beta/T432-baseline.log
`tests/split-view.spec.ts tests/of1-text-notes.spec.ts tests/my-setup.spec.ts`
- 35 passed, 4 failed (5.0m)
- FAIL tests/of1-text-notes.spec.ts:91 "Delete in a section that is not open: confirm, cancel, snapshot, renumber, reload" (dialog "in “Two”" expected, old dialog)
- FAIL tests/of1-text-notes.spec.ts:133 "Delete while the section is open in the editor removes the marker..." (dialog expected)
- FAIL tests/split-view.spec.ts:321 "split safety: deleting a pane's entry closes the split..." (dialog button "Delete section" waited, 90 s timeout)
- FAIL tests/split-view.spec.ts:388 "open beside: the row button shows on hover..." (same dialog click at :440, 90 s timeout)
- tests/my-setup.spec.ts: all passed in this run (the :195 race is intermittent, per the audit)

## Edits
1. tests/split-view.spec.ts: the dialog "Delete section" clicks (old :333 and :440) replaced with `toHaveCount(0)` on the dialog plus the `.notice` Undo visible check (pattern from tests/housekeeping.spec.ts:32-33). Rest of both tests unchanged.
2. tests/of1-text-notes.spec.ts, test at :91: cancel steps replaced by "delete at once, no dialog", then notice Undo, then rows 2, stored length 2 (poll), marker count 2 in section Two, back to One with Research > Notes, then delete again. Snapshot, renumber and reload checks kept.
   Test at :133: dialog steps replaced by dialog count 0 and notice Undo visible. The " More." check after delete kept.
3. tests/my-setup.spec.ts: `chooseFile` reads at about :148 (typing.smart), :185 (notices), :195 (typing.smart) wrapped in `expect.poll`. All other assertions unchanged.

## After-edit runs
- Slot 2, three specs (log T432-after.log): 38 passed, 1 failed. The failure was of1:91 only, a strict-mode locator in the snapshot check: the undo-then-delete flow makes two "Before deleting a footnote" snapshots. Fixed by `.first()` on that one locator (comment added). Split-view and my-setup all passed in this run.
- Slot 2, my-setup with --repeat-each 4 (log T432-repeat.log): 32 passed (1.1m), status 0.
- Slot 2, of1 alone after the locator fix (log T432-of1.log): 4 passed (24.3s), status 0.
