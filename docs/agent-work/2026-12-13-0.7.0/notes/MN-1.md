# MN-1 -- Keyboard focus in menus: no ring, bold row, tick for the chosen row

Worker: w1d-opus-a (Opus), board task T862. Earlier seats (w1-opus-a, agent-c321) changed no file; their static findings (in the board handoffs) agree with the code as read here.

## Progress
- Step 1/1a: `tests/mn-menu-focus.spec.ts` written (13 behaviour tests + 4 picture tests). Tests-only TSC: clean (output below).
- Step 2: fail-first run on the untouched tree (HEAD c6fe4457; `git status --short` of dropdown.css, popover.css, peek.css, align.tsx empty): 13 of 13 failed, each for the reason expected (below).
- Steps 3-7 done after the fail-first build had finished (edits listed under "What changed").
- Step 8/9: acceptance E2E run 1 (all 15 specs, pictures included): 147 passed, 4 failed, 8 skipped (the baseline's). The 4 failures were dealt with (below); the three specs involved were re-run in one more slot run.

## What changed
- `src/components/dropdown.css`: the shared ring rule is split; `.dropdown-button:focus-visible` keeps its ring (the trigger), `.dropdown-menu:focus-visible` is dropped from it (step 3). `.dropdown-option.is-current { font-weight: 600 }` deleted (step 5); the class stays (Dropdown.tsx still reads `.dropdown-option.is-current .row-label` for placement).
- `src/components/popover.css`: `.menu [data-popover-item]:focus-visible { outline-offset: -2px }` and its comment replaced by `.popover [data-popover-item]:focus-visible { outline: none; }` and `.popover:focus-visible { outline: none; }` (step 4). `button:focus-visible` in `styles.css` untouched.
- `src/toolbar/groups/align.tsx`: each row starts with `<span className="dropdown-check" aria-hidden="true">{checked && <Check size={16} />}</span>`; `Check` imported from `lucide-react` (step 6). Markup only.
- `src/library/peek.css` (step 7, registered with `files add`): `.project-peek-popover:focus { outline: 2px solid var(--accent); border-radius: 0; }` deleted (the L014 ring; `border-radius: 0` is already on `.project-peek-popover`). The peek is a `Popover` (`role="dialog"`), so `.popover:focus-visible` now covers it.
- Step 7 sweep of `src/components/*.css` and `src/library/*.css`: other outlines found are not on a menu or a menu row and stay: `context-menu.css` (the marked colour swatch), `checkbox-list-row.css` (Settings list rows), `library.css` (search field and its magnifier), `drop-target.css` (drop line), `tabs.css`, `prose-issues.css` (issue buttons inside a panel, pinned by `w9-prose-menu.spec.ts`), `scrollspy.css` (rail lines), `outline.css` `.outline-sort` (the column header's sort button, a trigger).
- `src/components/context-menu.css`: no ring rule found; not edited.

## Fail-first (step 2)
Command: `scripts/test-slot.sh "MN-1-failfirst" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/mn-menu-focus.spec.ts -g "menus draw no ring" --trace off --output node_modules/.cache/personal-word-beta/v7/MN-1-failfirst'` (log `v7/MN-1-logs/failfirst.log`).
```
Error: create menu: the keyboard row "Chicago" draws no ring
Error: Sort: the menu box (Sort projects) draws no ring
Error: Sort: the chosen row "Edited" has the weight of an unchosen row
Error: Projects row menu: the menu box (Alpha actions) draws no ring
Error: section row menu: the menu box (Opening actions) draws no ring
Error: header menu: the menu box (Manuscript actions) draws no ring
Error: Font family: the menu box (Font family) draws no ring
Error: Font family: the chosen row "System" has the weight of an unchosen row
Error: Paragraph style: the menu box (Paragraph style) draws no ring
Error: Paragraph style: the chosen row "Normal text⌥⌘0" has the weight of an unchosen row
Error: Editor zoom: the menu box (Editor zoom) draws no ring
Error: Editor zoom: the chosen row "100%" has the weight of an unchosen row
Error: Align: the keyboard row "Align center" draws no ring
Error: Align: the chosen row "Align left" has the weight of an unchosen row
Error: Align: the chosen row "Align left" shows a tick
Error: Bibliography order: the menu box (Bibliography order) draws no ring
Error: Bibliography order: the chosen row "Alphabetical by author" has the weight of an unchosen row
Error: Read display: the menu box (Font) draws no ring
Error: Read display: the chosen row "Interface font" has the weight of an unchosen row
Error: Export: the keyboard row "PDF" draws no ring
Error: table menu: the keyboard row "Delete row" draws no ring
  13 failed
test-slot: 02:06:22 slot 2 released (MN-1-failfirst) status=1
```
Reading: Dropdown and ContextMenu menus (Sort, the three row menus, font, style, zoom, Bibliography order, Read display) failed on the box ring; the Popover-row menus (create, Align, Export, table) on the row ring; every chosen row failed on weight (600 against 400); Align also on the missing tick. No case failed on "the keyboard row is bold" (the shared rule already reaches every keyboard row). The table case's selection assertions (two `.selectedCell` kept through the right-click, one not under the menu, kept after Down + Escape, editor focused) already pass: only its row ring failed. So "the table menu closes with the selection intact" held on the untouched tree too.

## Specs found (registered with `files add` before editing)
- `tests/popover-bounds.spec.ts` and `tests/fixtures/popover-baseline-rects.json`: "toolbar popovers keep their recorded untouched-tree placement" failed with `Paragraph style width changed ... Expected: <= 1, Received: 4.03125`. Cause: the Paragraph style menu is as wide as its widest row, the chosen "Normal text", which was semibold (step 5 makes it regular). Fixture width 158.03125 -> 154 and one comment line in the spec (as FP24 did). This is not a ring assertion, so it is outside step 8's "rewrite only a ring assertion": it is the direct consequence of step 5. Card says / code says written here for the reviewer.

## Spec rewrites (step 8)
- `tests/my-format.spec.ts` "inside More at 900/1280 px the Align menu's names line up with the More rows' names" failed (`Expected: <= 1, Received: 29`): step 6's tick column moves the row names 29 px right. Not a ring assertion either: the direct consequence of step 6. Rewritten to the same grid rule one column over: "inside More at 900/1280 px the Align menu's tick column lines up with the More rows' icons" (the tick column's left edge within 1 px of the More row's icon). The picture `MN1-align--1240x840--plain--light.png` shows the tick under the More icons. The card's step 6 places the tick before the icon, so the names cannot also line up; if the owner wants the names aligned instead, the tick would have to go after the label (an owner choice, not taken).
- `tests/mn-menu-focus.spec.ts` (mine) "the Align menu" failed in run 1 with `no keyboard row in Align`: a race in the test (Align moves focus into the menu on the next animation frame; Down was pressed while focus was still on the trigger; it passed in the fail-first run). Fixed in the test by waiting until focus is inside the menu before Down (same wait added in the picture loop). No product change.
- No ring assertion existed in `hover-emphasis`, `motion`, `my-menu-scroll`, `of6-recent-fonts`, `my-toolbar-more`: they pass unchanged and are not edited.

## Checks
- TSC (`npx tsc -b`): exit 0, no output (re-run 02:22 EST; an earlier run showed one error in `src/export/typst/data.ts`, another task's file, since settled).
- Tests-only TSC (the brief's command) on `tests/mn-menu-focus.spec.ts tests/my-format.spec.ts tests/popover-bounds.spec.ts`: exit 0, no output.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Tests  3 passed (3)`.
- GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Tests  33 passed (33)`.
- Extra: `npm test -- src/hoverEmphasis.test.ts`: `Tests  7 passed (7)`.

## For the coordinator
- Card says / code says (L014): the SHOTS line names the Projects peek (L014) among the menus with a ring, and ledger MN-i lists it. The ring is `src/library/peek.css` `.project-peek-popover:focus { outline: 2px solid var(--accent) }`, a file not on the card's Files line. Step 7 covers `src/library/*.css`; no other card writes `peek.css` (PJ-? reads it only). I registered it (`files add`) and remove that rule under step 7.
- Card says "the fourteen pictures' menus" but lists sixteen ledger pictures (L006, L007, L008, L009, L010, L014, L015, L027, L028, L044, L045, L055, L029, L039, L092, L094). The pictures test covers all sixteen plus Align and Export (step 1's menus with no ledger picture).
- Visible consequence of step 6 for the owner: inside More, the Align menu's names no longer line up with the More rows' names (29 px right); its tick column lines up with the More icons instead (`tests/my-format.spec.ts` rewritten to that). Putting the tick after the label would keep the names aligned; the card says before the icon, so that is what landed.
- `Dropdown`'s `plain` prop (no tick column) has no caller today (grep); after step 5 a `plain` dropdown would show no chosen cue at all. Nothing to change now; a later card that uses `plain` must not.

## Pictures (SHOTS)
Taken by the four "pictures: every menu at W x H" tests of `tests/mn-menu-focus.spec.ts` through `testInfo.outputPath`, in the run's output folder (`node_modules/.cache/personal-word-beta/v7/MN-1/mn-menu-focus-pictures-*/`, from the final run below: 288 files counted). 18 menus x 4 sizes (2560 x 1415 first, then 1240 x 840, 862 x 682, 850 x 600) x Plain and Color x light and dark = 288 files, named `<menu>--<W>x<H>--<palette>--<scheme>.png`. Run 1 reported none missing (the test fails if any menu could not be opened).
- Start: each menu closed on its own page (Projects page with Alpha, Beta, folder Mid and the project "Menu pictures"; the project's text with a 3 x 3 table, a custom header "Part two" and one source; its Bibliography page; Read with Page view off). Action: open the menu with the keyboard (Enter on its trigger, Shift+F10 on a row or header, Space for the peek; the table menu by right-click after a two-cell drag, then a key press), then Down once.
- Menus: L006 create, L007 Sort, L008 column chooser, L009 project row, L010 folder row, L014 peek, L015 Move to folder, L027 section row, L028 custom header, L029 source row, L039 table, L044 font, L045 paragraph style, L055 zoom, L092 Bibliography order, L094 Read display font, plus Align and Export (step 1's menus with no ledger picture).
- Questions for the reviewer: which row is the keyboard row (bold, no ring); which row is the chosen one (a tick, regular weight); in the table menu, which cells are still selected?
- Looked at by me (1240 x 840, Plain, light): create -- "Chicago" bold, no ring; Sort -- "Added" bold, ticks on Edited / Newest first / On top / Exact dates at regular weight; column chooser -- "Words" bold, no box ring; Move to folder -- "Mid" bold; peek -- no ring; source row -- Down skips the two disabled Move rows to "Delete source", whose faux bold in the danger colour is faint to the eye; settled by computed style in the new case "a source row menu" (keyboard row is "Delete source", `text-shadow` not `none`, no ring); table -- "Delete row" bold, the two selected cells still tinted beside the menu; Align (inside More) -- tick on "Align left", "Align center" bold; Read display -- tick on "Interface font", "System sans" bold; Export -- "PDF" bold.

## Mac-only check
1. Projects page: Tab to "Sort projects", press Return, then Down. Expect no accent ring round the menu; the row under the keys is bold; the chosen sort shows a tick and is not bold.
2. In a project, put the caret in text, open Align (on the bar or in More) with Return, press Down. Expect no ring on the row; the next row is bold; "Align left" (or the paragraph's alignment) has a tick. WebKit decides `:focus-visible` for a row focused by script itself; if the row shows no bold there, that is the KB-1 kind of fault, not this card's CSS. CLAIMED.
3. Right-click a cell of a two-cell selection in a table, press Down, then Escape. Expect the two cells still selected and the caret back in the text.
4. Projects page: focus a project row's name, press Space (peek). Expect no accent ring round the peek.

## Document lines
- `docs/design-system.md`, Popover: "Menus draw no ring; the keyboard row is bold by the shared rule; a chosen row is a tick." (replaces "is shown by weight 600 alone" with the faux bold of the shared rule, and removes "hovered rows go semibold the same way").
- `docs/design-system.md`, States, Selected: a chosen row in a menu is a tick (`.dropdown-check`) at regular weight, never `font-weight`.

## E2E (acceptance)
Run 1, the card's exact command (`scripts/test-slot.sh "MN-1" -- bash -c '... npm run test:e2e -- tests/mn-menu-focus.spec.ts tests/editor-toolbar.spec.ts tests/ob-sort-menu.spec.ts tests/sidebar-context-menu.spec.ts tests/hover-emphasis.spec.ts tests/popover-bounds.spec.ts tests/motion.spec.ts tests/w9-fonts.spec.ts tests/fp-export-popover.spec.ts tests/my-menu-scroll.spec.ts tests/of6-recent-fonts.spec.ts tests/my-format.spec.ts tests/my-toolbar-more.spec.ts tests/w9-prose-menu.spec.ts tests/fp-context-menu-top.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/MN-1'`, log `v7/MN-1-logs/acceptance.log`):
```
  ✘   55 tests/mn-menu-focus.spec.ts:198:3 › ... › the Align menu (3.0s)
  ✘   68 tests/my-format.spec.ts:192:3 › inside More at 900 px the Align menu's names line up with the More rows' names (2.8s)
  ✘   69 tests/my-format.spec.ts:192:3 › inside More at 1280 px the Align menu's names line up with the More rows' names (2.4s)
  ✘  110 tests/popover-bounds.spec.ts:166:1 › toolbar popovers keep their recorded untouched-tree placement (6.8s)
  4 failed
  8 skipped
  147 passed (4.8m)
test-slot: 02:19:49 slot 2 released (MN-1) status=1
```
Per file (passed | failed | skipped; BASELINE.md in brackets): editor-toolbar 17|0|0 [17|0|0]; fp-context-menu-top 3|0|0 [3]; fp-export-popover 17|0|0 [17]; hover-emphasis 4|0|0 [4]; mn-menu-focus 16|1|0 [new]; motion 7|0|0 [7]; my-format 14|2|0 [16]; my-menu-scroll 1|0|0 [1]; my-toolbar-more 8|0|0 [8]; ob-sort-menu 8|0|4 [8|0|4]; of6-recent-fonts 9|0|0 [9]; popover-bounds 7|1|0 [8]; sidebar-context-menu 19|0|4 [18|0|4; one case added since by another card]; w9-fonts 1|0|0 [1]; w9-prose-menu 16|0|0 [16]. The 8 skips are exactly BASELINE.md's (ob-sort-menu 4, sidebar-context-menu 4: their picture cases).

Run 2 after the test fixes, the three specs that failed (no product file changed between the runs; log `v7/MN-1-logs/rerun.log`): `scripts/test-slot.sh "MN-1-rerun" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/mn-menu-focus.spec.ts tests/my-format.spec.ts tests/popover-bounds.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/MN-1-rerun'`
```
  ✓  39 tests/mn-menu-focus.spec.ts:380:3 › pictures: every menu at 1240 x 840, light and dark, Plain and Color (38.6s)
  ✓  40 tests/mn-menu-focus.spec.ts:380:3 › pictures: every menu at 862 x 682, light and dark, Plain and Color (38.1s)
  ✓  41 tests/mn-menu-focus.spec.ts:380:3 › pictures: every menu at 850 x 600, light and dark, Plain and Color (37.1s)

  41 passed (3.3m)
test-slot: 02:32:20 slot 2 released (MN-1-rerun) status=0
```
41 = mn-menu-focus 17 + my-format 16 + popover-bounds 8, none skipped.

New cases in `tests/mn-menu-focus.spec.ts` (17): "the create menu (Projects page)", "the Sort menu (Projects page)", "a Projects row menu", "a section row menu", "a header menu", "the Font family menu", "the Paragraph style menu", "the Editor zoom menu", "the Align menu", "the Bibliography order menu", "the Read display menu", "the Export popover", "the table menu keeps the selected cells, and Down then Escape gives them back to the editor" (all under "menus draw no ring; the keyboard row is bold; a chosen row is a tick"), and "pictures: every menu at 2560 x 1415 / 1240 x 840 / 862 x 682 / 850 x 600, light and dark, Plain and Color".

Stop-and-ask conditions: none met. Every keyboard row stays bold after step 4 (the `rowShadow` assertion passes for all 13 menus); `tests/editor-toolbar.spec.ts` "format bar zoom, paragraph style and font dropdowns draw no border or fill" (the trigger keeps its solid ring) passes; no line of `docs/design-system.md` other than "Popover" forbids this (States says text controls on `[data-highlighted]` take the same emphasis as hover, which is what remains).
WEBKIT: not named on this card; not run.

### Final run (the card's exact command, after adding two cases and a sturdier focus wait)
Added before this run: "a source row menu (its Down lands on the danger row)" (settles the danger row's bold by computed style) and "the Projects peek draws no ring" (the peek, L014, had only a picture before). The wait before Down now requires focus inside the newest open popover and not on a trigger (inside More the Align trigger itself sits in a popover). The peek case has no fail-first run: its "before" is the 0.6.0 picture L014 (`../2026-12-09-0.6.0/library/shots/projects--peek--open--light.png`, accent ring) and the deleted `peek.css` rule. Tests-only TSC on the three edited specs: exit 0, no output.
Log `v7/MN-1-logs/final.log`, slot 2 from 02:39:49:
```
  8 skipped
  153 passed (3.5m)
test-slot: 02:43:47 slot 2 released (MN-1) status=0
```
Per file (passed|failed|skipped): editor-toolbar 17|0|0; fp-context-menu-top 3|0|0; fp-export-popover 17|0|0; hover-emphasis 4|0|0; mn-menu-focus 19|0|0 (new: 15 behaviour cases + 4 picture cases); motion 7|0|0; my-format 16|0|0; my-menu-scroll 1|0|0; my-toolbar-more 8|0|0; ob-sort-menu 8|0|4; of6-recent-fonts 9|0|0; popover-bounds 8|0|0; sidebar-context-menu 19|0|4; w9-fonts 1|0|0; w9-prose-menu 16|0|0. Skips = BASELINE.md's 8 (ob-sort-menu 4, sidebar-context-menu 4). This run supersedes runs 1 and 2 above as the acceptance evidence.
