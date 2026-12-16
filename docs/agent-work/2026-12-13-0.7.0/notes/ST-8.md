# ST-8 -- Writing tab: Footer after Toolbar, opacity as a percent, Template file width, no faint Reset

Worker: w1d-opus-p. Status: CLAIMED (Chromium checks; not seen in WebKit or the Mac app).

## What changed

Compared with the approved state of the same wave (`notes/approved/ST-2/src/settings/defs/footer.ts`, `notes/approved/ST-7/src/settings/settings-page.css`, `notes/approved/MN-15/tests/my-focus.spec.ts`); each diff against those copies is only the lines below.

- `src/settings/defs/footer.ts`: `order: 15` on `footerItems` (step 2). `allSettings()` sorts by `order`; the Writing tab draws its groups in the order of their first row and draws "This document" last. Order 15 puts Footer after Toolbar (first row order 10) and before Templates (order 50). Setting id, default and stored value unchanged.
- `src/components/controls/RangeField.tsx`: the value beside the slider reads `${Math.round(current * 100)}%` when `max <= 1` (step 3). The input's value and the stored number stay 0.35. The only range setting today is `focus.dim` (0.1 to 0.6), so only it changes.
- `src/settings/settings-page.css` (step 4): new `.settings-buttons > .dropdown { max-width: 300px; }` (the Template to save dropdown was 496 px at 1240 x 840, since `.project-settings .settings-field .dropdown { width: 100% }` filled the whole block); deleted the rule `.settings-row:is(:hover, :focus-within) .settings-reset:disabled, .settings-field:is(:hover, :focus-within) .settings-reset:disabled { opacity: var(--disabled-opacity) }` (default 13). A disabled Reset now stays at the `.settings-row/.settings-field .settings-reset { opacity: 0 }` rule, which outranks the page-wide `button:disabled { opacity: var(--disabled-opacity) }` (0,2,0 against 0,1,1). An enabled Reset still shows on hover and focus.
- `tests/my-focus.spec.ts` (step 5): the row-text assertions `toContainText("0.35")` -> `"35%"` and `toContainText("0.4")` -> `"40%"`. Every `toHaveValue("0.35")` and the editor opacity check `toBe("0.35")` kept.
- `tests/st-writing-tab.spec.ts` (new, step 1): 4 checks and 4 picture cases (titles below).
- `src/settings/SetupBlock.tsx`, `tests/my-settings-tabs.spec.ts`, `tests/my-footer-order.spec.ts`: no change needed. my-settings-tabs reads Reset opacity only at rest (0) and on an enabled Reset (1); nothing read the faint disabled value. my-footer-order finds the Footer rows by label and `data-footer-item`, not by position.

## Card says / code says (Decision 9)

- Card step 5 names only the `toContainText("0.35")` assertion. The same test also reads `toContainText("0.4")` after ArrowRight, which with the percent reads "40%". Changed it too (same kind of row-text check; `toHaveValue("0.4")` kept). Path: `tests/my-focus.spec.ts`, test "Dimmed text opacity is a slider: ...".
- The Writing tab's groups before the change: `Footer | Export | Focus mode | Prose check | Reading | Toolbar | Templates | This document` (Footer was first, not just "before Toolbar"). After: Footer moves from first to right after Toolbar.

## Specs found

None beyond the Files line.

## Fail-first

New spec on the tree before any ST-8 product change:

```
scripts/test-slot.sh "ST-8 fail-first w1d-opus-p" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/st-writing-tab.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/ST-8-ff'
log: node_modules/.cache/personal-word-beta/v7/ST-8-logs/failfirst.log

  ✘  1 tests/st-writing-tab.spec.ts:15:1 › ST-8: the Footer group comes right after Toolbar
  ✘  2 tests/st-writing-tab.spec.ts:23:1 › ST-8: Dimmed text opacity reads as a percent; the slider keeps its stored number
  ✘  3 tests/st-writing-tab.spec.ts:30:1 › ST-8: the Template to save dropdown is at most 300 px wide
  ✘  4 tests/st-writing-tab.spec.ts:38:1 › ST-8: a row at its default shows no Reset on hover or keyboard focus
  ✓  5-8 the four picture cases
  1) Error: Footer | Export | Focus mode | Prose check | Reading | Toolbar | Templates | This document
     Expected: "Footer"   Received: "Templates"
  2) Expected: "35%"   Received: "0.35"
  3) Expected: <= 300   Received: 496
  4) Error: hovered   Expected: "0"   Received: "0.6"
  4 failed
  4 passed (33.7s)
test-slot: 18:13:48 slot 2 released (ST-8 fail-first w1d-opus-p) status=1
```

## Checks (`plancheck.py --checks ST-8`)

1. TSC `npx tsc -b`: exit 1, one error, not in a file of this card: `src/components/ProseIssues.tsx(77,7): error TS6133: 'listScroll' is declared but its value is never read.` That file is owned by w1d-opus-o (T934, TB-7, in progress). Re-run at 18:21 after T934 went to review, with every ST-8 product edit in place: exit 0, no output (log `v7/ST-8-logs/tsc2.log`).
   Spec type check (brief rule 35) on `tests/st-writing-tab.spec.ts tests/my-focus.spec.ts`: exit 0, no output.
2. BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files 1 passed (1)`, `Tests 3 passed (3)`. `max-width` is not a counted declaration; one rule deleted; no number raised.
3. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 3 passed (3)`, `Tests 33 passed (33)`.
4. SHOTS: see Pictures.
5. E2E, the card's exact command. First run (log `v7/ST-8-logs/e2e.log`): 66 passed, 16 skipped, 0 failed. Then the picture case got two more pictures; run again after that last edit (log `v7/ST-8-logs/e2e2.log`):
   ```
   Running 82 tests using 3 workers
     16 skipped
     66 passed (2.1m)
   test-slot: 18:25:34 slot 1 released (ST-8 w1d-opus-p) status=0
   ```

   | File | Passed | Failed | Skipped |
   |---|---|---|---|
   | tests/st-writing-tab.spec.ts | 8 | 0 | 0 |
   | tests/my-settings-tabs.spec.ts | 41 | 0 | 4 |
   | tests/my-footer-order.spec.ts | 4 | 0 | 0 |
   | tests/my-focus.spec.ts | 13 | 0 | 12 |

   Skips = BASELINE.md (my-focus 12: `screenshots light/dark`, `toolbar kept screenshots light/dark`, `sidebar screenshots light/dark`, `focus slider screenshots 1440/900 light/dark`, `focus slider keyboard-focused screenshot light/dark`; my-settings-tabs 4: `MY09b shots 800/1440 light/dark`; all need MY_SHOTS). Passed counts above BASELINE (my-focus 8, my-settings-tabs 36) come from MN-15's and ST-1's approved additions.
6. UNIT `npm test -- src/settings/tabs.test.ts src/settings/store.test.ts`: `Test Files 2 passed (2)`, `Tests 24 passed (24)`. No unit test pins the group order (Stop-and-ask condition not met).

New cases (8): `ST-8: the Footer group comes right after Toolbar`; `ST-8: Dimmed text opacity reads as a percent; the slider keeps its stored number`; `ST-8: the Template to save dropdown is at most 300 px wide`; `ST-8: a row at its default shows no Reset on hover or keyboard focus`; `ST-8 shots: Writing screens 1 to 3 at 2560 x 1415, light` / `dark`; `... at 1240 x 840, light` / `dark`.

## Pictures

Folder: `node_modules/.cache/personal-word-beta/v7/ST-8/st-writing-tab-ST-8-shots--*/`. Each case: window 1240 x 840, project created, Settings > Writing, then the window set to the size and the scheme set, pointer moved off the dialog. Pictures in order: `st8-writing-{1,2,3}-<w>-<scheme>.png` (panel scrolled by 0, 1 and 2 panel heights), `st8-writing-footer-<w>-<scheme>.png` (Footer heading scrolled to the middle), `st8-writing-template-<w>-<scheme>.png` (Template to save scrolled to the middle); 2560 x 1415 first, then 1240 x 840, light and dark (20 pictures). Question for the reviewer: is Footer right after Toolbar, does the opacity read 35%, is the Template to save dropdown as wide as the other dropdowns and no wider, and is there no faint Reset on rows at rest?

Looked at by w1d-opus-p:
- `st8-writing-1-1240-light.png`: Export, Focus mode (Dimmed text opacity "35%" beside the slider), then Prose check; no Reset showing on any row.
- `st8-writing-2-1240-light.png`, `st8-writing-3-1240-light.png`: Prose check, Reading, then Toolbar's list.
- `st8-writing-footer-1240-dark.png`: the end of Toolbar's list, then the Footer heading with Footer items right under it.
- `st8-writing-template-2560-light.png`: Footer's list, then Templates; the Template file dropdown runs x 1045 to 1345 (300 px, the same column as the other dropdowns), Save template... and Load a template... stacked under it.

## Mac-only check

CLAIMED, not seen in WebKit or the Mac app. In the Mac app, Settings > Writing: the Footer group (Footer items) comes right after Toolbar and before Templates; "Dimmed text opacity" shows 35% beside its slider and moving the slider by one step shows 40%; the Template to save dropdown is as wide as the other dropdowns (300 px), not the whole row; pointing at or tabbing into a row that is at its default shows no Reset at all (a row changed from its default still shows Reset on hover and focus).

## Document lines

- `docs/user-guide.md`, the Focus mode line ("**Dimmed text opacity** (a slider from 0.1 to 0.6 in steps of 0.05, default 0.35, with the value shown beside it ...)"): becomes "a slider from 10% to 60% in steps of 5%, default 35%, with the percent shown beside it". The guide gives no order of the Writing tab's groups, so the Footer move needs no line.

## For the owner

- Nothing to decide. The help text of `focus.dim` ("A lower number is fainter...") still reads well with a percent.
