# ST-6 -- General tab: the two Reset buttons and the update line

Status: CLAIMED (browser checks pass in Chromium; not seen in the Mac app). Taken over by w1d-opus-p on 2026-12-15 from agent-cab3, who wrote the product change and the spec but could not run a browser (port 1421 EPERM in its sandbox). Its earlier notes are summarised under "History" below.

## What changed

- `src/settings/SettingsPage.tsx` (`bespoke("general")`): the existing `settings-actions cluster gap-2` with both Reset buttons now sits inside one `.settings-field row gap-3`, behind an empty `<span className="settings-label" aria-hidden="true" />` (card step 2, default 3: no new words). `resetNote` and its Undo stay under the row. Button names (`RESET_LABELS.all`, `RESET_LABELS.everything`) and the dialog are unchanged. Checked against the approved ST-3 copy (`notes/approved/ST-3/src/settings/SettingsPage.tsx`): this hunk is the only difference.
- `src/updates/UpdateBlock.tsx`: "Not checked yet" (`p.settings-status[role=status]`) moved into the version row's cluster after the buttons, only while there is no result (card step 3, default 4). The cluster changed from `span` to `div` because a `p` inside a `span` is invalid HTML; it keeps its classes. The other result lines ("up to date", error, newer) stay under the row as before.
- `tests/st-general-tab.spec.ts` (new). Reviewed as if wrong; changes by w1d-opus-p:
  - **The failure w1d-sonnet-n saw was a spec fault, not a product fault.** `settings.locator(".settings-section").filter({ has: settings.getByRole("heading", ...) })`: Playwright queries the `has` locator *inside* each matched section, and this one started from the Settings dialog, so it looked for a dialog inside the section and matched nothing (0 buttons). Now `has: page.getByRole("heading", { name: "Reset" })` (relative), and the buttons are found by role and name, not by `.settings-actions button` position.
  - Split into two tests so fail-first shows each fact failing on its own: (1) the first Reset button's left edge equals Check for updates' left edge (within 1 px), and both Reset buttons share one line; (2) "Not checked yet" is a status inside the `.settings-field` row that holds Check for updates, to the right of that button, on its line (centres within 2 px), and at 850 x 600 it still ends inside the Updates section (the cluster is `flex: none` and does not wrap, so the longer line could overrun a narrow form).
  - The picture cases now also take a second picture with the tab panel scrolled to its end: at rest the Reset row sits under the panel's bottom edge at both 2560 x 1415 and 1240 x 840 and cannot be judged.
  - The dialog guard (step 5) was kept as written; it passed both before and after the product change, as a guard should.
- `tests/my-settings-reset.spec.ts`, `tests/my-settings-tabs.spec.ts`, `tests/my-updates.spec.ts`: no change needed (step 4). They find the Reset buttons by role and name; `my-updates.spec.ts:93` reads "Not checked yet" inside the Updates region, which still holds it. The working-tree diff of `my-settings-tabs.spec.ts` is ST-1's and WS-17's (matches their approved copies), not this card's.

## Specs found

None edited besides the new spec.

## Fail-first

Both product hunks put back by hand to the pre-ST-6 form (SettingsPage.tsx then identical to the approved ST-3 copy; UpdateBlock.tsx identical to HEAD), the fixed spec run, then the hunks restored by hand.

```
scripts/test-slot.sh "ST-6 fail-first w1d-opus-p" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/st-general-tab.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/ST-6-ff'
log: node_modules/.cache/personal-word-beta/v7/ST-6-logs/failfirst-p.log

Running 7 tests using 1 worker
  ✘  1 tests/st-general-tab.spec.ts:15:1 › ST-6: General reset buttons share the Updates controls column, on one line (2.0s)
  ✘  2 tests/st-general-tab.spec.ts:28:1 › ST-6: Not checked yet sits in the Updates version row, after its buttons (6.5s)
  ✓  3 tests/st-general-tab.spec.ts:39:1 › ST-6: Reset everything confirmation remains whole and inside the window (2.5s)
  ✓  4-7 the four picture cases
  1) Error: first Reset aligns with the Updates controls column
    Expected: <= 1
    Received:    192          (180 px label column + 12 px gap: the buttons started at the form's left edge)
  2) Error: expect(locator).toBeVisible() failed ... .locator('.settings-field').filter({ has: getByRole('button', { name: 'Check for updates' }) }).getByRole('status').filter({ hasText: 'Not checked yet' })
    Error: element(s) not found
  2 failed
  5 passed (22.3s)
test-slot: 17:51:57 slot 1 released (ST-6 fail-first w1d-opus-p) status=1
```

(That run was before the 850 x 600 line and the scrolled pictures were added; the first test fails before reaching them either way.)

## Checks (`plancheck.py --checks ST-6`)

1. TSC `npx tsc -b`: exit 0, no output (log `v7/ST-6-logs/tsc-p.log`).
   Spec type check (brief rule 35) on `tests/st-general-tab.spec.ts`: exit 0, no output, after the last edit.
2. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 3 passed (3)`, `Tests 33 passed (33)`.
3. BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files 1 passed (1)`, `Tests 3 passed (3)`. No CSS touched; no number raised.
4. SHOTS: see Pictures.
5. E2E, the card's exact command. Run A (spec before the 850 line and scrolled pictures), log `v7/ST-6-logs/e2e-p.log`:
   ```
   Running 70 tests using 3 workers
   6 skipped
   64 passed (1.6m)
   test-slot: 17:55:14 slot 2 released (ST-6 w1d-opus-p) status=0
   ```
   Run B (final spec, after the last edit to any file), log `v7/ST-6-logs/e2e-p2.log`:
   ```
   Running 70 tests using 3 workers
     6 skipped
     64 passed (1.7m)
   test-slot: 18:01:30 slot 2 released (ST-6 w1d-opus-p) status=0
   ```

   | File (run B) | Passed | Failed | Skipped |
   |---|---|---|---|
   | tests/st-general-tab.spec.ts | 7 | 0 | 0 |
   | tests/my-settings-reset.spec.ts | 10 | 0 | 1 |
   | tests/my-settings-tabs.spec.ts | 41 | 0 | 4 |
   | tests/my-updates.spec.ts | 6 | 0 | 1 |

   my-settings-tabs is 41 against BASELINE's 36 because ST-1 added 5 cases (not this card).

   Skipped titles (= BASELINE.md: my-settings-reset 1, my-settings-tabs 4, my-updates 1): `my-settings-reset.spec.ts:190 General tab screenshots, light and dark`; `my-settings-tabs.spec.ts:470 MY09b shots 800 light / 800 dark / 1440 light / 1440 dark`; `my-updates.spec.ts:191 FP42 shots: What's new at 900, 1280 and 1600` (all need MY_SHOTS=1).
   New cases (7, in the new spec): `ST-6: General reset buttons share the Updates controls column, on one line`; `ST-6: Not checked yet sits in the Updates version row, after its buttons`; `ST-6: Reset everything confirmation remains whole and inside the window`; `ST-6 shot: General at 2560 x 1415, light`, `... dark`, `ST-6 shot: General at 1240 x 840, light`, `... dark`.

## Pictures

Folder: `node_modules/.cache/personal-word-beta/v7/ST-6/st-general-tab-ST-6-shot-General-at-<w>-x-<h>-<scheme>/`. Each case: window opened at 1240 x 840, project created, Settings > General, then the window set to the size and the colour scheme set. Question for the reviewer: does the first Reset button start in the same column as Check for updates, are both Reset buttons on one line, and does "Not checked yet" sit on the Check for updates line after What's new?

| Picture | Size, scheme, state | What it shows (looked at by w1d-opus-p) |
|---|---|---|
| `st6-general-2560-light.png`, `st6-general-2560-dark.png` | 2560 x 1415, at rest | Updates row: "Writing Software 0.6.0", Check for updates, What's new, then "Not checked yet" on the same line. The Reset heading shows; its buttons sit under the panel's bottom fade. |
| `st6-general-2560-light-end.png` (looked at), `st6-general-2560-dark-end.png` | 2560 x 1415, panel scrolled to its end | "Reset all settings" starts at the same x as "Check for updates" (x 1045); both Reset buttons on one line; nothing cut. |
| `st6-general-1240-light.png` (looked at), `st6-general-1240-dark.png` | 1240 x 840, at rest | As at 2560; "Not checked yet" after What's new on the button line. |
| `st6-general-1240-light-end.png`, `st6-general-1240-dark-end.png` (looked at) | 1240 x 840, scrolled to its end | "Reset all settings" at x 385, the same column as "Check for updates"; both Reset buttons on one line. |

Before-pictures of the same scenes on the pre-ST-6 tree (at rest only): `node_modules/.cache/personal-word-beta/v7/ST-6-ff/st-general-tab-ST-6-shot-General-at-*/st6-general-*.png`.

## Mac-only check

CLAIMED, not seen in WebKit or the Mac app. In the Mac app: Settings > General, scroll to the end. The first Reset button starts in the same column as Check for updates; both Reset buttons are on one line; "Not checked yet" sits after What's new on the Check for updates line. Click Check for updates: "Not checked yet" goes and the result line appears under the row. Open "Reset everything to defaults" with the window small (about 850 x 600) and large: the whole sentence, Cancel and Reset everything are inside the dialog and the window, and Reset everything still has its destructive look.

## Document lines

None: layout only, no words changed.

## For the owner

- At rest, the Settings dialog does not show the Reset row at 1240 x 840 or even at 2560 x 1415 (the dialog keeps its height and the General tab scrolls; the Reset buttons sit under the bottom fade). Not this card's scope (no rule changed); noted in case a later card wants General to fit.

## History (agent-cab3, before the takeover)

agent-cab3 wrote the two product hunks and the first spec, ran TSC, spec tsc, GUARDS, BUDGET (all clean), and could not run a browser (preview server `listen EPERM 127.0.0.1:1421`). w1d-sonnet-n then ran the card's E2E for it (log `v7/ST-6-logs/run1.log`): 62 passed, 1 failed, 6 skipped; the one failure was the `has:` locator fault described above.
