# FP17b (T562): look and setup Undo notices are reachable inside the Projects-page Settings dialog

## What changed
- `src/settings/SetupBlock.tsx`: new helper `tell(root, notice)`. When the block's root element sits inside `[role="dialog"]` it does not announce and returns false, so the block keeps its own note and Undo; otherwise it calls `announce(window, notice)` as before. `SetupBlock` and `LookFileButtons` each put a ref on their root `<div>` and route all four announces through it: "Setup loaded." + Undo, "Setup put back as it was.", "Deleted the look <name>" + Undo, "Put back the <name> look.". The check runs at action time; a null ref (block gone, Undo pressed in the app's notice) still announces, as the line-105 comment requires. No CSS, no class change, no App.tsx edit.
- `tests/my-setup.spec.ts`: two new tests that open Settings from the Projects page (`.library-display > .library-settings`): delete the seeded custom look "Mine", the Undo inside the dialog's Look file block is visible, clicked normally (no force), and brings back the look list and `look.id`; same for Load a setup (Undo puts settings, shortcuts and looks back). Each also checks the app's `.notice` does not carry the text. One additive line in the FP17 in-project test: `.notice` contains "Deleted the look Mine 2" (in-project still uses the app's notice).

## Fail-first (current code, before the fix; log node_modules/.cache/personal-word-beta/fp/fp17b-fail.log)
```
  ✘  10 tests/my-setup.spec.ts:307:1 › in the Projects-page Settings dialog, Delete this look shows its Undo in the dialog and Undo brings the look back (6.0s)
  ✘  11 tests/my-setup.spec.ts:326:1 › in the Projects-page Settings dialog, Setup loaded shows its Undo in the dialog and Undo puts the setup back (6.0s)
    Error: expect(locator).toBeVisible() failed  -- element(s) not found  -- my-setup.spec.ts:313:74
    Error: expect(locator).toBeVisible() failed  -- element(s) not found  -- my-setup.spec.ts:334:74
  2 failed
  9 passed (31.5s)
```
The 9 passing include the new in-project `.notice` assertion.

## Checks
- E2E slot `tests/my-setup.spec.ts tests/my-appearance.spec.ts` after the fix: 18 passed (40.1s) (log node_modules/.cache/personal-word-beta/fp/fp17b-pass.log).
- UNIT `npm test -- src/looks src/settings`: 10 files, 130 passed.
- TSC `npx tsc -b`: clean (exit 0).

## Screenshots (light and dark, 900 / 1280 / 1600, dialog showing the local Undo)
node_modules/.cache/personal-word-beta/fp/FP17b/my-setup-in-the-Projects-p-004da-d-Undo-brings-the-look-back/fp17b-look-{900,1280,1600}-{light,dark}.png
node_modules/.cache/personal-word-beta/fp/FP17b/my-setup-in-the-Projects-p-c21d1-nd-Undo-puts-the-setup-back/fp17b-setup-{900,1280,1600}-{light,dark}.png
Checked 900 light (look) and 1600 dark (setup): Undo and the note show inside the dialog, square, no fill.
Known, not mine: a native "Choose File / No file chosen" box shows under the buttons in the dialog; that is the FP20 defect (`src/styles.css` ~:1129). In the setup block it pushes Undo onto its own line below that box; once FP20 hides the input, Undo sits beside "Load a setup...".

## For the owner in the real app
Projects page > Settings (gear) > Appearance: choose a custom look, press "Delete this look", then "Undo" inside the dialog; the look comes back chosen. General > Load a setup...: "Setup loaded." with Undo inside the dialog. Inside a project both still use the notice at the bottom right.

## Plan differences
None. (The FP17 card is approved; this repair follows T562's description exactly.)

## Opus review, 2026-12-07 (agent-a989): APPROVED
- Diff (SetupBlock.tsx): `tell()` returns false only when the block's root is inside `[role="dialog"]`; a null root (block gone) still announces, so in-project behaviour and the "block gone, app notice runs Undo" path are unchanged. All four announces go through it. No CSS, no App.tsx edit, labels still from `L` (defs).
- Other callers: SetupBlock and LookFileButtons are only rendered through `src/settings/defs/defaults.ts:103,105`, the same defs in project Settings and the Projects-page dialog; nothing else breaks.
- Undo restores exactly: the dialog tests assert the look list equals `[MINE]` and `look.id` is back to `mine`, and that settings, shortcuts and looks are back after Undo of a setup load. The in-project test now also asserts the app `.notice` carries "Deleted the look Mine 2". Fail-first at :313/:334 is real (fp17b-fail.log); pass log 18/18, slot released status 0.
- Screenshots looked at (look 900 light, 1600 dark; setup 900 dark, 1280 light): note and Undo inside the dialog, square, no fill, legible in both themes. In setup, Undo goes to its own line under the native "Choose File" box. That box is FP20's job, not this task's.
