# MN-9 notes (w1-sonnet-b, T878)
## What changed (src/actions/menuModel.ts, menuModel.test.ts)
- `item()` doubles "&" in the label once, before the shortcut suffix.
- `TARGET_ONLY` (the six ids) skipped in `buildMenuModel`.
- `EDIT_FIND_BLOCK` (edit.find, findNext, findPrevious, replace, replaceInProject, findInProject): pulled out of Edit and put after the other Edit actions behind `separator.edit.find`.
- A `separator.edit.actions` after Select All when Edit has any action item.
- Tests: 3 new in "The Mac menu's words and doubles (MN-9)" (a "&&", b skipped ids and no repeated label per group, c Find block order with separator before); the "never shows a key both..." test's `base` now doubles "&".
## Fail-first
Before the code: `npm test -- src/actions/menuModel.test.ts` -> 4 failed (the three new tests and the rewritten "never shows a key both" test; a real label holds "&").
## Checks
- TSC `npx tsc -b`: no output.
- UNIT menuModel, registry, targetActions + GUARDS + RATCHET: 7 files, 74 tests passed (menuModel.test.ts 24 tests, was 21).
- CARGO: not run. The card says it is not needed (no Rust change); `plancheck --checks MN-9` still prints a CARGO line (card/checker difference, for the coordinator).
## Not checked
"The six ids are the only ones greyed in the real registry": not examined beyond the new no-repeated-label test passing.
## Mac-only check
Open the Edit menu: Undo..Select All, a line, the actions, a line, then Find..., Find next, Find previous, Find and replace..., Replace in project..., Find in project. File menu has no greyed Copy link/Duplicate/Delete. A label with "&" shows one "&".
## Document lines
none.
