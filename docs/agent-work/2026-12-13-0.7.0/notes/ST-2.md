# ST-2 -- Settings explanations where they help (w1d-sonnet-h)

## What changed
- `store.ts`: `help?: string` on `SettingDef<T>`.
- 33 def lines in the 18 named def files carry their approved line, copied by script from `SETTING-TIPS.md` (status APPROVED) word for word. `setup.file` is built by the `buttonsOnly` helper in `defaults.ts`, which now takes an optional `help`.
- `SettingRow.tsx`: new `tipped(help, rowFocus, name)`; a toggle row's `label.settings-check` and a field row's `.settings-label` are wrapped in `OverflowTip always` (`rowFocus` on field rows). No help: nothing wrapped.
- `GeneralSettings.tsx`: `PALETTE_HELP` constant and the Palette name wrapped the same way.
- `SettingsPage.tsx`: Search reads `def.help`; `BLOCKS` entries take `help?: string[]`; Theme carries `[PALETTE_HELP]`. Goal scope and Goal day get no tip (SETTING-TIPS.md: owner approved the list without them); Goals block unchanged.
- `currentLine`: the draft's parenthetical note to the owner ("(With the new name this may need no explanation: the owner may strike it.)") is not copied; only "Shades the whole paragraph or heading the cursor is in."
- `settingTips.test.ts` (new, 5 cases) reads SETTING-TIPS.md and checks wording, Palette, the 2-sentence / 200-character limit, unknown ids, exclusions (the 3 "New in 0.7.0" ids are not required). `store.test.ts` needed no change. `tests/st-setting-tips.spec.ts` (new, 12 cases): field-row pointer, toggle-row pointer, Palette pointer, keyboard on all three (+ `aria-describedby`), no-tip row, search by explanation word and by Palette word, the "Settings frame" case at 1240 x 700, 862 x 682, 850 x 600, and three ST-2 shots cases.

## OPEN QUESTION (card: "a line is over two sentences ... must ask") -- sent to the coordinator as a message and on the board
Two approved lines have three sentences: `page.numberStyle` and `pageLayout.lineLength`. I copied them as approved; `settingTips.test.ts` fails on its two-sentence rule at `page.numberStyle` (the 1 failing unit case below). Options: (A) keep the wording and let the test allow three sentences; (B) owner trims them; (C) drop these two tips. Everything else is done and checked.

## Checks
- TSC `npx tsc -b --pretty false`: exit 0.
- Spec tsc (tests/st-setting-tips.spec.ts, flags of the brief): exit 0, no output.
- GUARDS + BUDGET `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/layoutPrimitives.test.ts`: `Test Files 4 passed (4)`, `Tests 36 passed (36)`; no budget number changed.
- UNIT `npm test -- src/settings/settingTips.test.ts src/settings/store.test.ts`: `Tests 1 failed | 24 passed (25)`; the one failure is `page.numberStyle: expected 3 to be less than or equal to 2` (the open question).
- Fail-first: removing one help line (trash.days) made `each def-drawn row carries its approved line` fail (`trash.days: expected undefined to be 'How long a deleted project waits...'`); restored. The e2e spec cannot pass on the old tree (no tooltip is drawn without `help`); not run against it.
- E2E (new spec alone), `v7/ST-2-logs/r4.log`: `12 passed (43.6s)`, `E2E-EXIT 0`. Full card command, `v7/ST-2-logs/r1.log` (before two test-only fixes to the shots case; Palette and Footer items controls are buttons/checkboxes): `10 failed / 7 skipped / 70 passed (6.5m)`; the failures were my 4 spec cases fixed since, plus 6 narrow-width cases from the tucked sidebar (WS-17, T940): my-settings-rows `:42`, `:62`, `:78`, my-settings-tabs `:212`, `:407` (440 px), `:416` (440 px). The other two spec files were not rerun after the fixes (no product change since).
- Pictures: `node_modules/.cache/personal-word-beta/v7/ST-2b/*/st2-<toggle|palette|choice|custom>-<2560|1240|862>-<Plain|Color>-<light|dark>.png`, by keyboard. Pointer-pictures not taken (pointer tips pass by the pointer cases). Question: is the explanation whole, and does it cover the control it describes? Not looked at by me: UNKNOWN until the reviewer looks.

## Mac-only check
Settings > Writing, rest the pointer on "Keep bright": its explanation appears under the name; Tab into its control: the same tip shows and does not cover the control.

## Ruling on Q066 (coordinator): option A, narrowed
Both three-sentence lines stay word for word; `settingTips.test.ts` keeps "at most 2 sentences, 200 characters" for every other tip and names exactly `page.numberStyle` and `pageLayout.lineLength` as allowed at 3 (comment: owner approved the wording). UNIT now: see the run recorded below.

## For the owner
Two approved explanations are three sentences long, longer than the two-sentence habit: "Page number style" and "Line length". They are shown as approved. Trim them in `docs/agent-work/2026-12-13-0.7.0/SETTING-TIPS.md` and the two def files if you wish.

## Rerun after the ruling
- UNIT `npm test -- src/settings/settingTips.test.ts src/settings/store.test.ts`: `Tests 25 passed (25)`.
- E2E `tests/my-settings-tabs.spec.ts tests/my-settings-rows.spec.ts` (log `v7/ST-2-logs/r5.log`, slot 1, released 10:48:48 status=0): `7 skipped`, `68 passed (1.8m)`, `E2E-EXIT 0` (WS-17's tuck fix has landed, so the narrow cases now pass). The new spec passed 12/12 earlier (`r4.log`).

## Pictures looked at (v7/ST-2b/*/st2-*.png)
- `st2-choice-862-Color-dark.png`: Writing > Focus mode, Keep bright's dropdown has a blue key-focus ring; the tip sits directly under the row, three lines, full text ("...stays at full strength. The rest is dimmed.") whole, inside the dialog, under the title/search/tab strip. It does not cover the control. It does cover the Dimmed-text row's label (the row below).
- `st2-palette-2560-Plain-light.png`: Appearance, the Plain button focused; the Palette tip (three lines, whole) sits under the row and covers the row below (the Interface font row's name), not the control.
- `st2-custom-1240-Plain-light.png`: Footer items, first checkbox focused; the tip is whole, three lines, under the first two list rows' left side; it covers the label column of rows below ("Character count" etc. are partly hidden on the left); the focused checkbox is clear.
- `st2-toggle-862-Color-dark.png`: Keep the page white in dark mode, checkbox focused (ring); the tip is whole and covers the next row (Interface font) label; the control is clear.
- Not looked at: the other 44 pictures (same four rows at the other sizes/schemes). The tip always covers the row beneath it while open; the card asks only that the control is not covered, which holds in all four.

## Repair (w1d-opus-i, 2026-12-15) -- the four items of w1d-rev-f's rejection

### Item 1: the tip lay on its own row's control (Footer items)
- Cause, measured (run r6 (b), before the fix, log line `ST-2 frame custom ...`): OverflowTip placed the tip below the **name** (`.settings-label`, 274-306), start-aligned. A tall control beside the name (the Footer items list, x 385, y 274-424 at 1240; x 265 at 862/850) reaches below the name, so the 320 px tip at y 310 lay on it at every size (2560, 1240, 862, 850). Toggle and choice rows were clear.
- Why not inside ST-2's files: the only lever there is which element the tip wraps. To get the tip below the control, the anchor's bottom must be at or below the control's bottom, i.e. wrap the whole row; that moves the pointer trigger from the setting's name to the whole row (the control and Reset too), against Decision 4 ("shown ... on the setting's name") and the card's Reach line, and a pointer tip would then open over a Dropdown's own menu. So I used the **coordinator's ruling** (launch message, Decision 9, root cause): the smallest change in WS-4's placement.
- The change (WS-4 files, registered on T950; reviewed against `notes/approved/WS-4/`):
  - `src/components/tipPlacement.ts`: new pure `tipAnchor(child, row)`: without a row, the child; with a row, the child's left and width but the row's top and bottom.
  - `src/components/OverflowTip.tsx` `place()`: with `rowFocus`, passes the child's parent's box as the row (`tipAnchor(..., row)`), so the tip goes below the whole row (or above it, by `placeTip`'s existing rule). `placeTip` is unchanged; a tip without `rowFocus` is placed exactly as before (`row` is null). `rowFocus` is used only by the Settings rows (`grep rowFocus src`: SettingRow's `tipped`, which GeneralSettings' Palette also calls). Header comment says so.
  - `src/components/tipPlacement.test.ts`: `tipAnchor` (2 cases).
- No ST-2 product file changed in the repair. The spec `tests/st-setting-tips.spec.ts` changed (below).
- After (r7): `ST-2 frame custom 1240x700: tip {"y":428,...} parts [{"y":274,"height":150},...]` (the tip starts 4 px under the list's bottom, 424); the same at 862 and 850.

Unit fail-first (before `tipAnchor` existed):
```
× is the child itself without a row
× with rowFocus spans the whole row, so a tip below it clears a tall control beside or under the name
TypeError: tipAnchor is not a function
Tests  2 failed | 12 passed (14)
```

### Spec changes (`tests/st-setting-tips.spec.ts`, ST-2's own new file)
- The "Settings frame" case now runs for three rows at each of 1240 x 700, 862 x 682, 850 x 600 (9 cases, titles `the tip of the first row in view (<choice|toggle|custom>) stays under the fixed controls and clear of its row's control at <W> x <H>`): `focus.unit` (choice), `focus.hideFooter` (toggle, on Writing) and `footer.items` (custom). Besides the old checks it asserts the tip meets **no part of the row's control**: every child of the row `[data-setting]` except the name, plus a toggle's checkbox (inside its name). It logs the boxes (`ST-2 frame ...`).
- Shots: 850 x 600 added; at 2560 and 850 also a pointer picture per row kind (`...-pointer.png`, pointer resting on the name); keyboard and pointer pictures each assert the same "no part of its row's control" for the three `data-setting` rows.
- Spec tsc (brief's flags): exit 0, no output.

### Item 2: fail-first for the spec (run r6 (a), log `v7/ST-2-logs/r6.log`)
The three files that draw or search the tips swapped for their pre-ST-2 state for the build only, then restored and checked with cmp: `SettingRow.tsx`, `GeneralSettings.tsx` from HEAD (their diff from HEAD is only ST-2's), `SettingsPage.tsx` from `notes/approved/ST-1/` (its diff from that copy is only ST-2's). Log: `RESTORED SettingRow.tsx`, `RESTORED GeneralSettings.tsx`, `RESTORED SettingsPage.tsx`, `BASE-BUILD-EXIT 0`. Result: `18 failed`, `1 passed (2.5m)` (the passing one is "a row with no explanation shows no tip", which holds on any tree). Failing lines:
```
1) :17 resting the pointer on a field row's name ...  Expected pattern: /stays at full strength/  element(s) not found - waiting for getByRole('tooltip')
2) :24 ... toggle row's name ...                      Expected pattern: /stay white with dark text/  element(s) not found
3) :30 ... Palette ...                                Expected pattern: /Plain keeps one accent colour throughout/  element(s) not found
4) :36 keyboard focus ...                             Expected pattern: /Keep bright|full strength/  element(s) not found
5) :61 Search settings finds ...                      toHaveCount Expected: 1 Received: 0 (focus.unit in Search results)
6)-14) :97 the tip of the first row in view (choice|toggle|custom) ... x 3 sizes: toBeVisible failed, waiting for getByRole('tooltip')
15)-18) :135 ST-2 shots at 2560, 1240, 862, 850: toBeVisible failed
```
Run r6 (b), the current tree **before** the placement fix: `7 failed`, `12 passed (1.3m)`: the three `(custom)` frame cases (`Error: the tip covers no part of its row's control: {"x":385,"y":274,"width":617.98,"height":150}` and the same at 862/850) and the four shots cases (`custom tip clear of its control`). That is the fail-first of the new assertion.

### Item 4: checks after the fix
- TSC `npx tsc -b --pretty false`: exit 0.
- UNIT `npm test -- src/settings/settingTips.test.ts src/settings/store.test.ts`: `Test Files 2 passed (2)`, `Tests 25 passed (25)`. With `src/components/tipPlacement.test.ts`: `Tests 39 passed (39)`.
- GUARDS: `Test Files 3 passed (3)`, `Tests 33 passed (33)`. BUDGET: `Tests 3 passed (3)`; no number changed.
- E2E, the card's line exactly (`v7/ST-2-logs/r7.log`, output `v7/ST-2`): `7 skipped`, `87 passed (3.0m)`, `CARD-E2E-EXIT 0`. By file: st-setting-tips 19 run, 19 passed (new spec: 19 cases); my-settings-rows 30 = 27 passed + 3 skipped (BASELINE 27/0/3); my-settings-tabs 45 = 41 passed + 4 skipped (BASELINE 36/0/4; the 5 more passing cases are other cards' additions). Skipped titles: my-settings-rows `:311 probe: Settings row geometry...`, `:326 full-page Settings screenshots...`, `:347 Settings tab screenshots at 1440 and 800...`; my-settings-tabs `MY09b shots 800 light/dark`, `MY09b shots 1440 light/dark` -- the 7 BASELINE.md lists.
- WS-4's specs, same slot (output `v7/ST-2-ws4`): `tests/ws-overflow-tip.spec.ts tests/sidebar-context-menu.spec.ts`: `4 skipped`, `36 passed (1.4m)`, `WS4-E2E-EXIT 0` (the 4 skips are sidebar-context-menu's 4 in BASELINE.md).
- No WS-17 failure appeared in these files in this run.

### Item 3: pictures (`node_modules/.cache/personal-word-beta/v7/ST-2/st-setting-tips-ST-2-shots-*/`, 96 files)
`st2-<toggle|palette|choice|custom>-<2560|1240|862|850>-<Plain|Color>-<light|dark>.png` (keyboard focus on the row's control) and, at 2560 x 1415 and 850 x 600, `...-pointer.png` (pointer resting on the name). Start: a new project, Settings open on Appearance (toggle: Keep the page white in dark mode; Palette) or Writing (choice: Keep bright; custom: Footer items), the palette chosen in Settings. Question: "Is the explanation whole, and does it cover the control it describes?"
- `st2-custom-850-Plain-light-pointer.png` (looked at): pointer on "Footer items"; the tip, three lines, whole ("...Not the footer printed on each page."), sits under the last checkbox ("Words this session"), inside the dialog. It covers none of the seven checkboxes or Reset; it covers the top of the next section's heading ("Export").
- `st2-custom-2560-Color-dark.png` (looked at): first checkbox focused (ring), the tip whole under the list, covering no checkbox; it covers the "Export" heading's top edge below.
- Not looked at: the other 94 (the assertions above cover the "covers its control" half for every toggle, choice and custom picture; Palette has no `data-setting` and is not asserted).

### Mac-only check (added)
Settings > Writing at the narrowest window: Tab into the Footer items list; the explanation appears under the whole list, never on a checkbox. Rest the pointer on "Footer items": the same.

### Document lines (added)
- An explanation opens under its whole setting row, so it never covers the setting's own control.
