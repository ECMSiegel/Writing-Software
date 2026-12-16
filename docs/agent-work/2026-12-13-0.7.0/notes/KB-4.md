# KB-4 -- Cmd+Shift+L works inside an open menu (worker w1-haiku-a)

## What changed
- `src/components/Dropdown.tsx`, in `handleMenuKey`: the one-character type-ahead branch now returns false when Meta, Ctrl or Alt is held, so the chord goes on to the app. Shift alone still types ahead.
- `tests/kb-menu-chords.spec.ts` (new): three cases, font family menu, editor zoom menu, Bibliography order menu. Each opens the menu from the keyboard (focus the trigger, Enter), presses ControlOrMeta+Shift+L, expects `documentElement.dataset.theme` to change and the highlighted option to stay.

## Specs found
None.

## Fail-first (untouched Dropdown.tsx)
Log: `node_modules/.cache/personal-word-beta/v7/KB-4-logs/fail-first.log`.
- Font family menu: FAIL, theme did not change (timeout waiting for the theme to differ from "").
- Editor zoom menu: FAIL, same.
- Bibliography order menu: FAIL, same.
The failure is at the theme check, so the highlight-moved part is not yet shown on the untouched tree (the theme assertion comes first). Not re-run for that reason.

## Checks
- `npx tsc -b`: five errors, all in `src/editor/citationMark.test.ts` (TS2554), owned by task T831 (FX-10, w1-sonnet-d). None in my files. Noted, not fixed.
- `npx tsc --noEmit ... tests/kb-menu-chords.spec.ts` (test-file check): no output, exit 0.
- GUARDS: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> Tests 33 passed (33).
- E2E: see the count line below.

## Mac-only check
- Open Writing Software, click the font family menu in the formatting bar, press Cmd+Shift+L: the appearance switches and the highlighted font does not move.

## E2E (slot 1, log `v7/KB-4-logs/e2e.log`)
`tests/kb-menu-chords.spec.ts tests/t10-dropdown-label.spec.ts tests/editor-toolbar.spec.ts`: 22 passed, 2 failed, 0 skipped (24 cases).
- kb-menu-chords: 3 of 3 passed (the three new cases).
- t10-dropdown-label: 4 of 4 passed.
- editor-toolbar: 15 passed, 2 FAILED: "More lists labelled rows with shortcut hints and emphasizes the hovered row" (line 204) and "a Bold row in More toggles bold" (line 234). Both fail to find the More dialog's row named "Bold (⌘B)". BASELINE: editor-toolbar 17 passed, 0 failed (the Chromium run that BASELINE records as 17/0/0).
- Why these are not from KB-4: the More formatting dialog is `FormatBar.tsx`'s own markup, not a `Dropdown`, and the only change in this card is in `Dropdown.tsx`'s `handleMenuKey`. The two failures are a missing element, not a key result. Most likely a parallel task's change to the More rows or their labels in the shared tree. Not confirmed: a run with the one-line guard removed was not done (it would need another slot turn). Coordinator: please check the owner of the More-row label change, or run editor-toolbar once on a tree without KB-4.
