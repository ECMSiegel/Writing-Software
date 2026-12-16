# KB-6 -- Focus comes back to the row with its ring after its menu or peek closes

Task: T986 | Acceptance and notes: w1d-opus-u (takeover, 2026-12-15) | Code: earlier seats (w1b-codex-b and others, who could not open a local port) | State: CLAIMED.

## What changed
- `src/components/ProjectSidebar.tsx`: `closeMenu` puts focus back on the row with `focusByKey(...)` instead of `.focus()` (+ the import).
- `src/components/ProjectLibrary.tsx`: `closeMenu` and the Peek `onClose` use `focusByKey(..., { preventScroll: true })` instead of `.focus({ preventScroll: true })` (+ the import).
- Checked against the approved copies: `diff notes/approved/SB-3/src/components/ProjectSidebar.tsx src/components/ProjectSidebar.tsx` and `diff notes/approved/MN-23/src/components/ProjectLibrary.tsx src/components/ProjectLibrary.tsx` show exactly the import and those three lines, nothing else.
- `tests/kb-menu-return.spec.ts` (new). Changes made in this takeover: the three recorder checks are `expect.soft`, so the fail-first run shows all three paths; the picture case now saves through `testInfo.outputPath(...)` (it wrote to a fixed folder before, against Decision 5) and adds 850 x 600 (Decision 8).
- Stop-and-ask check: focus goes back to the row that opened the menu or Peek today too. The untouched-tree run below shows `toBeFocused()` on the row passing, and the recorder shows the one call targeting that row. So the row is the opener, and no question was needed.

New case titles (new spec, 2 cases):
- `Research source row, Projects row menu, and Projects Peek restore focus with focusVisible: true`
- `KB-6 screenshots at 2560 x 1415, 1240 x 840, 862 x 682 and 850 x 600, light and dark, Plain and Color`

## Fail-first
How: I held both product files, copied the approved pre-KB-6 copies (SB-3, MN-23) over them, ran the spec, then copied my saved current copies back. The re-diff afterwards showed only the KB-6 lines again.

Step 1 (`:focus-visible` on the row): **not reproduced in Chromium**. On the untouched tree, the `toBeFocused()` and `:focus-visible` checks pass on all three paths, because Chromium draws the ring after any key. Step 2 (the recorder) fails on all three paths. Log: `node_modules/.cache/personal-word-beta/v7/KB-6-logs/failfirst2.log`:
```
  ✘  1 tests/kb-menu-return.spec.ts:30:1 › Research source row, Projects row menu, and Projects Peek restore focus with focusVisible: true (6.9s)
  ✓  2 tests/kb-menu-return.spec.ts:96:1 › KB-6 screenshots at 2560 x 1415, 1240 x 840, 862 x 682 and 850 x 600, light and dark, Plain and Color (13.6s)
    Error: sidebar restoring focus call must pass focusVisible: true (got [{"target":"button.entry-main.row Analytical Engine","focusVisible":false}])
    Error: Projects menu restoring focus call must pass focusVisible: true (got [{"target":"button.outline-open.emph-row.row-label KB-6 Project","focusVisible":false}])
    Error: Peek restoring focus call must pass focusVisible: true
    Call Log:
    - Timeout 5000ms exceeded while waiting on the predicate
  1 failed
    tests/kb-menu-return.spec.ts:30:1 › Research source row, Projects row menu, and Projects Peek restore focus with focusVisible: true 
  1 passed (23.4s)
test-slot: 22:40:45 slot 1 released (KB-6 fail-first 2) status=1
```
(`failfirst.log`, the first run with hard expects, stopped at the sidebar check: `got [{"target":"button.entry-main.row Analytical Engine","focusVisible":false}]`.)

## Checks (Decision 18; `plancheck.py --checks KB-6`)
1. TSC, `npx tsc -b`:
```
tsc exit 0
```
2. GUARDS, `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`:
```
 Test Files  3 passed (3)
      Tests  33 passed (33)
   Start at  22:43:02
   Duration  887ms (transform 53ms, setup 0ms, import 122ms, tests 1.09s, environment 1ms)
```
3. Test-file tsc (brief rule), `npx tsc --noEmit --skipLibCheck ... tests/kb-menu-return.spec.ts`:
```
exit 0
```
4. E2E, the exact command, output `v7/KB-6`. Log: `node_modules/.cache/personal-word-beta/v7/KB-6-logs/accept.log`:
```
Running 36 tests using 3 workers
  ✓   1 tests/kb-menu-return.spec.ts:30:1 › Research source row, Projects row menu, and Projects Peek restore focus with focusVisible: true (3.2s)
  ✓   5 tests/kb-menu-return.spec.ts:96:1 › KB-6 screenshots at 2560 x 1415, 1240 x 840, 862 x 682 and 850 x 600, light and dark, Plain and Color (14.2s)
  ✓   2 tests/my-projects-extras.spec.ts:37:1 › Projects page connects text search, find, peek and Trash (3.8s)
  ✓   6 tests/my-projects-extras.spec.ts:112:1 › The storage note carries an italic ECMS credit at the right of the same line (1.0s)
  -  27 tests/sidebar-context-menu.spec.ts:680:5 › screenshots light plain: menu on a section and a group heading; floating without dividers
  -  28 tests/sidebar-context-menu.spec.ts:680:5 › screenshots light color: menu on a section and a group heading; floating without dividers
  -  29 tests/sidebar-context-menu.spec.ts:680:5 › screenshots dark plain: menu on a section and a group heading; floating without dividers
  -  30 tests/sidebar-context-menu.spec.ts:680:5 › screenshots dark color: menu on a section and a group heading; floating without dividers

  4 skipped
  32 passed (59.3s)
test-slot: 22:44:05 slot 2 released (KB-6) status=0
```
Per file:
- kb-menu-return: 2 passed (new spec, 2 new cases).
- my-projects-extras: 2 passed (BASELINE 2/0/0).
- sidebar-context-menu: 28 passed, 4 skipped. The 4 skipped are exactly BASELINE's 4 ("screenshots light plain / light color / dark plain / dark color: menu on a section and a group heading; floating without dividers"). There are more passing cases than BASELINE's 18 because MN-14 and MN-22 added cases (MN-22 swatch tip and pictures, MN-14 pictures, the custom header menu).

## Pictures (SHOTS)
Folder: `node_modules/.cache/personal-word-beta/v7/KB-6/kb-menu-return-KB-6-screen-8266d-ht-and-dark-Plain-and-Color/`, 32 pictures:
- `sidebar-<W>x<H>-<light|dark>-<plain|color>.png`
  - Sizes: 2560x1415, 1240x840, 862x682 and 850x600.
  - Start: the project "KB-6 Shots Project" with the research source "Analytical Engine". The look is set (palette and theme) and the page reloaded.
  - Action: right-click the "Analytical Engine" row in the sidebar, then Escape.
  - Question: which row has the keyboard ring right after the menu closed, and is the ring whole?
- `projects-<W>x<H>-<light|dark>-<plain|color>.png`
  - Sizes and looks: the same.
  - Start: the Projects page.
  - Action: right-click the project row, then Escape.
  - Question: the same.

Looked at:
- `sidebar-2560x1415-light-plain`: the ring is round "Analytical Engine" in Research, whole.
- `projects-2560x1415-light-plain`: the ring is round the "KB-6 Shots Project" row, whole, across Name to Added.
- `sidebar-850x600-dark-color`: the ring is on "Analytical Engine", whole; the Color tints are on the headings.
- `projects-850x600-dark-color`: the ring is on the project row, whole.

Not looked at: the other 28.

Known: a "Recovered pending edits from the local journal." notice shows at the bottom right of the 2560 pictures. It comes from the test reloading the page to switch looks, not from this card.

## Mac-only check
- Built app: right-click a Research source row, press Escape. Then do the same on a Projects row. Then select a Projects row, press Space (Peek) and Escape. Each time the row that opened it has the blue keyboard ring. This matters on the Mac because WebKit draws no ring after a plain script `focus()`. Chromium shows a ring either way, so the browser run cannot prove it; the recorder case is the closest test that can fail.

## Document lines
- After a row's menu or Peek closes with Escape, keyboard focus returns to that row with its focus ring showing (sidebar rows and Projects rows).

## History of this card (earlier seats)
Earlier seats (w1b-codex-b, agent-c321, agent-af27, agent-4ffe, agent-bc0d) wrote the code and the first spec. None of them could run browsers: binding 127.0.0.1:1420/1421 gave `listen EPERM`. Their logs: `node_modules/.cache/personal-word-beta/KB-6-logs/browser.log` and `v7/KB-6-logs/acceptance.log`.
