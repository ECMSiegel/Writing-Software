# Native fixes after FP44 (2026-12-07)

The owner, in chat on 2026-12-07: "Do the session, fix all six", plus the screenshot showing two "Default" looks. Their answer to the look question: "Rename + I delete it". So the app renames a clashing custom look on read, and the coordinator deletes the stray one in the screen session, with the owner's yes.

- **Who:** the coordinator (agent-f2e0) does the work; an Opus reviewer checks it.
- **Order:** each fix starts with a test that fails before the change, where practical (fail-first). Then one rebuild, then one screen session that re-checks these seven fixes and does the three checks FP44 left undone.

## Fixes
1. **Export Font size can be typed** (NATIVE FAIL 1). File: `src/export/ExportMenu.tsx:189-199`.
   - The field keeps its own draft text.
   - A typed value is applied as soon as it is a whole number from 8 to 36. On blur or Enter, the value is clamped and applied (empty means no change).
   - The field follows outside changes to the size.
   - Test: `tests/fp-export-popover.spec.ts`: type "13" and the field and the setting read 13.
2. **The floating sidebar starts under the Find bar** (FAIL 2). File: `src/components/floating.ts` (`documentEdges`, `useMarginFit`).
   - The top is the lower of the format bar's bottom and the open `.find-bar`'s bottom.
   - The ResizeObserver also watches `.writer-scroll`, which changes height when the Find bar opens or closes.
   - Test: `src/components/floating.test.ts`: with a find bar below the format bar, `top` is the find bar's bottom.
3. **Escape clears Projects-page picks when focus is on the page body** (FAIL 3; macOS WebKit does not focus on click). File: `src/components/ProjectLibrary.tsx:911-916`.
   - The `<main>` key handler becomes a document listener, active while picks exist and no menu is open.
   - It acts only when focus is on the body or inside the library, and the event is not already handled.
   - Test: `tests/my-multiselect-projects.spec.ts`: pick two, blur so focus is on the body, press Escape, and the picks clear.
4. **Closing the command palette keeps the editor's scroll** (FAIL 4). File: `src/components/CommandPalette.tsx` (`restoreFocus`): `el.focus({ preventScroll: true })`.
   - Test: a unit test that the opener is focused with `preventScroll`.
   - WebKit's scroll on focus cannot be reproduced in Chromium, so the real check is the screen session.
5. **"Delete now" asks first** (FAIL 5). File: `src/library/Trash.tsx`.
   - The first press turns that row into a question: the name cell reads "Send “<title>” to the Mac's Trash?", and the buttons become "Cancel" (focused) and "Delete".
   - Escape or Cancel goes back without closing the dialog. Only "Delete" acts.
   - Column widths are unchanged.
   - Test: `tests/my-trash-open.spec.ts` or the spec that drives Delete now.
6. **The Shortcuts filter is one control tall** (FAIL 6). File: `src/settings/ShortcutsSettings.tsx`: the input reuses the Settings search box's class `settings-search`, so it is 30 px tall and 260 px wide, with no new CSS.
   - Test: `tests/shortcuts.spec.ts` or `tests/my-keys.spec.ts`: the filter's height equals the Settings search box's height.
7. **No two looks show the same name** (the owner's screenshot). File: `src/looks/looks.ts`.
   - `customLooks()` gives a custom look whose name is already used (any case) by a built-in look or an earlier custom one the name "<name> 2", "<name> 3" and so on, on read only. Nothing stored is rewritten.
   - `loadLookFile` uses the same helper.
   - Test: `src/looks/looks.test.ts`: a stored custom look named "Default" reads as "Default 2".

## Checks
- `npx tsc -b`.
- The unit tests touched.
- The touched specs through `scripts/test-slot.sh`.
- BUDGET (`src/layoutPrimitives.test.ts`): numbers only go down.
- An Opus review.
- `touch src-tauri/src/lib.rs && npm run tauri build`.

## Screen session (owner's go given 2026-12-07)
- Re-check the seven fixes in the rebuilt app.
- Do the three checks FP44 left undone:
  - the import half of 3.1;
  - lines 74 and 75 (3.12);
  - the Read-view note peek at two more zoom levels.
- Delete the stray look: choose "Default 2", then "Delete this look". The owner said yes.
- Same safeguards as FP44:
  - take a new backup first;
  - work only in HANDTEST projects;
  - restore every setting.
- Results go into NATIVE.md, in a new section.

## Record (2026-12-07)
- **Fail-first:** the five new browser tests failed on the old code (`node_modules/.cache/personal-word-beta/nf/failfirst.log`), and so did the unit tests for fixes 2 and 7. After the fixes, the touched specs passed: 129 passed, 5 skipped (`nf/after.log`).
- **Opus review: CHANGES NEEDED, then repaired.**
  1. A double-click on Delete now no longer confirms (`e.detail > 1`), with a spec line for it.
  2. Cancel and Delete are described by the row's question (`aria-describedby`).
  3. The ExportMenu doc comment is back above its function.
  4. Setup files export and compare the looks as stored (`storedCustomLooks`), so an old setup file does not add a copy. This has a unit test.
- **After the repair:**
  - `npx tsc -b` clean;
  - `npm test` 2707 passed;
  - touched specs 45 passed (`nf/repair.log`).
- **Build:** `touch src-tauri/src/lib.rs && npm run tauri build`, exit 0 (`nf/tauri-build2.log`). It produced `src-tauri/target/release/bundle/macos/Writing Software.app`, version 0.5.0.
- **Not addressed:** the export Font size also changes the editor's text size. That is one document setting, apparently by design. It is not in this plan, so it is left for the owner.
- **Screen session (second build):**
  - the seven fixes PASS, except that Escape after a double-click on Delete now closed the whole dialog (WebKit left the focus on the page body);
  - repaired with a capture-phase window Escape listener in `src/library/Trash.tsx`;
  - its spec is shown to fail with the repair taken out (`nf/trash-old.log`) and to pass with it (`nf/trash-new.log`, 10 passed);
  - `npm test` was not re-run right after the repair (`nf/unit2.log` predates it). It was run afterwards, with no further code change: `npx tsc -b` exit 0 (`nf/tsc4.log`), and `npm test` 2707 passed, 1 skipped (`nf/unit3.log`);
  - rebuilt (`nf/tauri-build3.log`, exit 0, 21:56).
- **Third build, in the real app:** a double-click only asks; Escape cancels the question and keeps the dialog open; a second Escape closes it (FP44b 30, 31).
- **Undone checks:** 3.1, 3.12 lines 74 and 75, and the Read-view peek at Read Size 14, 18 and 24 all PASS.
- **Results:** NATIVE.md, section "Native fixes session".
- **Owner data:** unchanged. Three navigation values were copied back from the backup; see NATIVE.md.

## Owner touches and final checks (2026-12-07, late)
- **Owner touches:** the small grey logo in dialogs, the italic "ECMS" credit on the Projects page, and a "What's new" button in Settings > Updates. The owner confirmed all three in the 22:39 app. Then, at the owner's word, What's new lists its points flush left with a dash, and "Full change log" became "Find all the changes here", with "here" as the link (checked in Chromium only).
- **README:** rewritten, and its pictures and the gallery re-made (`README_SHOTS=1`, 22 passed, `ui3/readme.log`).
- **`npx tsc -b`:** exit 0 (`ui3/tsc5.log`).
- **`npm test`:** 2705 passed, 2 failed, 1 skipped (`ui3/unit5.log`). Both failures were timing limits, run while the browser suite was also running: `languageViews.test.ts` (50,000 words in under a second) and `endnoteImport.test.ts` (scaling). Run alone, both files passed, 32 of 32 (`ui3/unit-rerun.log`).
- **Full browser suite:** 1301 passed, 9 failed, 200 skipped (`ui3/full2.log`). Its build was made before the What's new restyle, so the two `my-updates.spec.ts` failures compared the old code with the new tests. Run alone on the final code, all nine passed except `notice.spec.ts` at 1024x700 (dark) (`ui3/rerun9.log`, 14 passed). That test types 60 lines while a 6-second toast must stay up. Run three times each, it passed 6 of 6 on tonight's code and 6 of 6 with `floating.ts` put back to HEAD, at the same speed (`ui3/notice-A.log`, `notice-B.log`). So the failure is a timing race when the machine is busy, not a regression.
