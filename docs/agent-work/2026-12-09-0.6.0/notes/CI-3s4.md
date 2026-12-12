# CI-3s4 -- A menu's own focus landing late (T795, fu3-s4)

Verdict: two tests fixed (test races, one frame at real speed), one not a member. No product code changed
(coordinator's ruling: the product stays as it is). CLAIMED, not VERIFIED.

## Sorting
| Test | Verdict | Reason |
|---|---|---|
| `tests/fp-export-popover.spec.ts:88` | fixed | race on the Export popover's own focus |
| `tests/t10-dropdown-label.spec.ts:63` | fixed | the same race; under it the test's keys ran a PDF export |
| `tests/my-appearance.spec.ts:197` (the card's :212 is the `.focus()` line inside it) | not a member | the context menu's focus is synchronous; untouched |

## Cause, in plain words
When the Export popover opens, it moves focus to its first row ("Word (.docx)") on the NEXT animation frame
(`src/export/ExportMenu.tsx:101-105`, `requestAnimationFrame(() => items()[0]?.focus())`). Until then focus stays on
the Export button, which sits outside the popover's `onKeyDown` (ExportMenu.tsx:165-201, passed to `Popover`).
- fp-export-popover:88 pressed Escape right after `toBeVisible`. If the frame had not run yet, Escape went to the
  Export button, the popover's handler never saw it, and the popover stayed open. Runner-style message: `toHaveCount`
  expected 0, received 1, at line 93.
- t10-dropdown-label:63 clicked Export, then at once `.focus()`ed Line spacing and pressed Enter (the dropdown opens and
  focuses its list synchronously, `src/components/Dropdown.tsx:79-81`). When the late frame ran after that, during the
  test's 400 ms wait, it pulled focus to "Word (.docx)". ArrowDown then moved to "PDF" and Enter ran a PDF export,
  which closes the popover. Seen in the doctored run's page snapshot
  (`v6/CI-3r-out-s4-before/t10-dropdown-label-keyboar-91dc5-eturns-focus-to-the-trigger-repeat3/error-context.md`):
  the Export menu is gone and the status says "PDF exported.". So the failure at line 75 is "element(s) not found",
  not just "not focused".

## What changed (tests only)
- `tests/fp-export-popover.spec.ts` ("Escape and a click outside close it"): after the popover is visible, wait until
  its first row has focus (`getByRole("menuitem").first()` `toBeFocused`), then press Escape. One line and a comment.
- `tests/t10-dropdown-label.spec.ts` ("keyboard choice still closes the list..."): after clicking Export, the same wait
  for the popover's own focus before `typeface.focus()`. One line and a comment.
No blind waits added, no timeouts raised, nothing skipped. The two `waitForTimeout(400)`/`(700)` already in the t10
test are not mine and were left as they were (noted for whoever sweeps blind waits).

## my-appearance:197 -- not a member (by code, plus a doctored run)
- `ContextMenu` focuses itself in a layout effect, in the same commit as the right-click
  (`src/components/ContextMenu.tsx`, the `[x, y]` layout effect ending `el.focus({ preventScroll: true })`). Its only
  rAF sets `shown` for the fade (ContextMenu.tsx:173; CSS `context-menu.css:22-25` changes opacity and transform
  only, so focus and keys work before it).
- The "Custom colour" button's `onFocus` sets the highlight (ContextMenu.tsx:300); Enter goes to the menu's
  `onKeyDown` -> `choose`, which checks `document.activeElement` synchronously (ContextMenu.tsx:206).
- Between the loop's two headers, `closeMenu` (`src/components/ProjectSidebar.tsx:600-607`) restores focus to the row
  synchronously; the custom colour input is opened synchronously (`ProjectSidebar.tsx:248-256`). `src/App.tsx:259`
  (CI-3c's list) is the undo-refocus path, not reached here.
- Doctored `raf:150`, the original test, `--repeat-each 5`: **5 of 5 passed** (`before-raf.log`). A plain frame delay
  cannot prove absence on its own (CI-3c: focus and key can both land inside the delay), so the ruling rests on the code
  above: nothing moves focus later than the test's `.focus()`.

## Fail-first (doctored, before the fix)
`run.sh raf:150 s4-before tests/fp-export-popover.spec.ts:88 tests/t10-dropdown-label.spec.ts:63
tests/my-appearance.spec.ts:197 --workers 1 --repeat-each 5` (`v6/CI-3s4-logs/before-raf.log`; CI=1, retries 0,
trace retain-on-failure):
```
Running 15 tests using 1 worker
  10 failed
    tests/fp-export-popover.spec.ts:88:1 › Escape and a click outside close it   (x5)
    tests/t10-dropdown-label.spec.ts:63:1 › keyboard choice still closes the list and returns focus to the trigger   (x5)
  5 passed (1.7m)          <- my-appearance:197, 5 of 5
```
fp-export: `expect(locator).toHaveCount(expected) failed ... getByRole('menu', { name: 'Export' }) Expected: 0
Received: 1` at line 93. t10: `expect(locator).toBeFocused() failed ... Line spacing ... Error: element(s) not
found` at line 75. (CI-3r's alone-runs also failed both 2 of 2 under raf:150.)

## Checks (after the fix)
- Doctored: `run.sh raf:150 s4-after tests/fp-export-popover.spec.ts:88 tests/t10-dropdown-label.spec.ts:63
  --workers 1 --repeat-each 5` (`after-raf.log`): **10 passed (26.8s)**, exit 0.
- Undoctored as GitHub, both touched files whole: `run.sh off s4-off tests/fp-export-popover.spec.ts
  tests/t10-dropdown-label.spec.ts --workers 1 --repeat-each 5` (`after-off.log`): **105 passed (3.4m)** (21 tests x 5),
  exit 0. This covers "undoctored x5" and "each touched file once whole".
- `tsc` does not cover `tests/`; the Playwright runs above are what show the specs compile.
- No temporary hook was used (the run.sh injection is outside the tree's source). `my-appearance.spec.ts` untouched.
- Logs: `node_modules/.cache/personal-word-beta/v6/CI-3s4-logs/`. (run.sh prints `head=37086b5`: the git HEAD; the
  runs use the working tree with these edits.)

## For the coordinator (hardening list, not made)
Focusing the Export popover's first row in a layout effect on open instead of on the next frame would close the
window. What a key in that frame does at real speed (one frame, not reachable by a person): Escape is ignored; and
a person who moved focus into the popover within that frame would have it pulled to "Word (.docx)", so a following
Enter could run an export.

## Mac-only check
None for the product (no product change). Hand-test (already true): in the Mac app, click Export and press Escape:
the popover closes. Click Export, move focus to Line spacing with Tab or Shift-Tab, Enter, Down, Enter: the list closes and focus is on Line spacing.

## Document lines
None.
