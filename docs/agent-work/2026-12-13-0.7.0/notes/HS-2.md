# HS-2 -- Fragment titles read as a start, no repeat; search and Tags fields are underlines

Task: T844 | Worker: agent-c321 | State: HANDED OFF (non-browser implementation and checks complete; E2E and screenshots outstanding).

## What changed

- Added `src/organization/fragmentLabel.ts` with display-only `fragmentLabel` and `fragmentRest`. It collapses text whitespace, adds a real ellipsis when an automatic fragment title is a shorter prefix of its text, and avoids repeating a full-text title. Renamed titles and sections remain their saved title, with their text as preview.
- Added five unit cases in `src/organization/fragmentLabel.test.ts` for automatic title/rest, normalized full-title equality, renamed title, section title, and line-break collapsing.
- `src/organization/FragmentLibrary.tsx` now uses the display label and only draws a closed preview when non-empty; the chevron keeps its accessible label on the saved title.
- `src/organization/fragments.css` updates only the existing scoped search/tag input values to the Research underline style; no new spacing declaration was added.
- Added browser cases in `tests/fragments-panel.spec.ts` for the three-word no-preview case, renamed vs automatic titles, and long project title wrapping/list stability. Existing shared FX-6 tests in that file were preserved.

## Fail-first

- `npm test -- src/organization/fragmentLabel.test.ts` before implementation -> failed suite: cannot find module `./fragmentLabel` (0 tests), as expected.
- The browser fail-first for the three-word case was not run. This seat previously received EPERM binding ports 1420/1421; the outside-agent instruction requires handing off once without retrying browser checks.

## Checks

- `npm test -- src/organization/fragmentLabel.test.ts` -> 5 passed.
- `npx tsc -b --pretty false` -> exit 0, no output.
- `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/fragments-panel.spec.ts` -> exit 0, no output.
- `npm test -- src/layoutPrimitives.test.ts` -> 3 passed (BUDGET).
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> 33 passed (GUARDS).
- `npm test -- src/fileSize.test.ts` -> 2 passed (RATCHET).
- Browser acceptance not run due the one-time port failure rule. Exact command: `scripts/test-slot.sh "HS-2" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/fragments-panel.spec.ts tests/layout-invariants.spec.ts tests/hover-emphasis.spec.ts tests/fp-quiet-scroll.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/HS-2'`.

## Pictures and Mac-only check

- No screenshots produced. Required set: 2560x1415 first, then 850x600, light and dark, with an automatic title, a renamed "Spring" title and a fragment under a 120-character project title. Confirm each row displays its title once and the long project title wraps inside the panel.
- In the Mac app, confirm the same fragment cases and search/Tags underline appearance. Chromium and source checks do not establish WebKit rendering.

## Interface checklist

- Checked all 15 lines in `docs/design-system.md` "Before you touch the interface" against this change. The CSS edit only changes values in the existing scoped input rule; no new spacing property, hover/focus rule, fill, motion, icon, control, or layout primitive was added. Accessibility label remains on the chevron; screenshots and WebKit review remain outstanding.

## Document lines

- "A fragment's saved title is its first seven words; the library shows it with an ellipsis and the rest of the line under it."

## Take-over (w1d-opus-b, Opus, 2026-12-15)
### Progress
- 09:37 Claimed and started T844. Compared the registered files with `git diff`: `FragmentLibrary.tsx` (label + preview only when `fragmentRest` is not empty), `fragments.css` (the one scoped input rule's values changed to the Research underline, no declaration added), `fragmentLabel.ts`/`.test.ts` new, `tests/fragments-panel.spec.ts` (FX-6's cases from T827 plus this card's three cases). The product code matches the card; I left it as it is.
- The two cases that time out, read from FX-7's run (`v7/FX-7-logs/slot-run4.log`):
  - "inline edits in the panel are saved to the fragment (needs App wiring)" (an older case, not this card's) waits 90 s for a button named exactly "Original fragment words." when it reopens the fragment. After the inline edit the text runs on past the saved title, so the library now reads "Original fragment words.…" (this card's intended label). Test fixed: the reopen uses the regexp `/^Original fragment words\.…$/` (the card: "keep openFragment regexps"). No product change.
  - "a long project title wraps in fragment details without moving the list" (this card's case) waited for `.research-panel`, which the Fragment library is not inside: its panel is `<aside class="research-aside fragment-aside">` (`src/app/FragmentAside.tsx`). Rewritten to the card's step 5a(ii): at 850 x 600, project title of 120 characters (`LONG_TITLE`), panel `.fragment-aside`, the open row's `.fragment-meta` holds the whole title and wraps (taller than 1.5 lines), its right edge inside the panel, the panel's `scrollWidth <= clientWidth`, the title button unchanged; closing the row leaves the panel's `scrollTop` and the order of titles as before.
- SHOTS case added: "HS-2 shots: fragment titles at <w> x <h>, closed and the renamed one open, light and dark" for 2560 x 1415 and 850 x 600 (pictures `hs2-<w>-closed-<scheme>.png`, `hs2-<w>-spring-open-<scheme>.png`).
- Spec tsc on `tests/fragments-panel.spec.ts`: exit 0, no output.
- Next: fail-first of the three-word case against `FragmentLibrary.tsx` as in HEAD (before step 3), then the card's E2E, in one slot run after FX-16's.
- 10:00 `twoParagraphs` (FX-6's helper in the same file) now focuses the editor instead of clicking it before typing, with a comment why (card 2 of my launch list, FX-6 (b); the cause and the evidence are in notes/FX-16.md once the diagnosis in this slot run has printed). Spec tsc on `tests/fragments-panel.spec.ts` and `tests/fx16-diag-triple.spec.ts`: exit 0, no output.
- Off-slot checks (logs `v7/HS-2-logs/`): TSC `npx tsc -b` exit 0; BUDGET `Test Files 1 passed (1)` / `Tests 3 passed (3)`; GUARDS `Test Files 3 passed (3)` / `Tests 33 passed (33)`; UNIT `npm test -- src/organization/fragmentLabel.test.ts` `Test Files 1 passed (1)` / `Tests 5 passed (5)`.
- Slot run queued (log `v7/HS-2-logs/r1.log`, script `scratchpad/hs2-slot.sh`): the three-word case against HEAD's `FragmentLibrary.tsx` (copied in, the take-over's copy put back by a trap, `cmp` checked), then the FX-6 (b) diagnosis, then the card's E2E.
- 10:15 Slot run r1 (log `v7/HS-2-logs/r1.log`, slot 2, 05:02 to 05:11, read to the end).
  - FAIL-FIRST (the three-word case with `FragmentLibrary.tsx` as in HEAD, i.e. before step 3; copy back confirmed `RESTORED` and `cmp` same): `✘ a three-word fragment has a title and no duplicate preview` -- `Error: expect(locator).toHaveCount(expected) failed`, `locator('.fragment-item').first().locator('.fragment-preview')`, at `expect(item.locator(".fragment-preview")).toHaveCount(0)`; `1 failed`, `FAILFIRST-EXIT 1`.
  - E2E (card): `8 failed` / `10 skipped` / `70 passed (6.8m)`, `E2E-EXIT 1`.
    - Mine, fixed in the spec since: "a long project title wraps..." and "HS-2 shots ... 850 x 600" timed out at 850 x 600 because the sidebar is tucked there (the page showed "Show sidebar"), so the Fragments heading and the sidebar row could not be clicked: new helper `showSidebar` (the pattern of `tests/ws-fit.spec.ts`: show it from its edge when `.sidebar-shell.is-overlay`), called from `openFragments` and before the rename right-click. "inline edits..." still timed out: the fragment's item text is the label plus the rest under it ("Original fragment words.…" + "Edited inline."), so `hasText: /^...…$/` matched nothing; the pattern is now anchored at the start only (`/^Original fragment words\.…/`). Spec tsc exit 0.
    - Not HS-2's (told w1d-opus-a, T939 WS-1, by msg): `tests/fp-quiet-scroll.spec.ts:226` (after Research opens, "Settings" never clickable), `:251` shots light and dark (Research / Fragments headings at 1100 wide), `tests/layout-invariants.spec.ts:597` MN-18 at 862 x 682 and 850 x 600 (the Research heading never visible). Each error page shows a tucked sidebar ("Show sidebar"); the base had fp-quiet-scroll 13/0/0 and layout-invariants 0 failed; the sidebar fit files (`src/app/useFloatLayout.ts`, `src/components/ProjectSidebar.tsx`) are T939's and changed in the tree.
  - Pictures looked at (2560 x 1415): `hs2-2560-closed-light.png` -- yes, each row shows its title once: "Spring" with its whole first line under it, "The second automatic title starts here and..." with only "continues afterward." under it, "A longer fragment gamma1 gamma2 gamma3 gamma4..." with the rest cut by the line's own ellipsis. `hs2-2560-spring-open-dark.png` -- yes, the 120-character project name wraps over three lines inside the panel ("... Long namex -- Not yet placed -- 9 words"), the title "Spring" above it unchanged, nothing past the panel's right edge. 850 x 600: not made in this run (the case timed out); next run.
- Slot run r2 queued (log `v7/HS-2-logs/r2.log`): FX-6 x5, then the card's E2E.
- 10:40 Slot run r2 (log `v7/HS-2-logs/r2.log`, 05:17 to 05:25): FX-6 x5 `10 passed (24.8s)`; E2E (card, output `v7/HS-2-r2`): `6 failed` / `10 skipped` / `72 passed (6.1m)`. Five are the T939 sidebar ones above, again. The sixth was mine: "a long project title wraps..." read `lineHeight` as `NaN` (the meta line's computed `line-height` is "normal"); the measure now falls back to 1.2 em (`parseFloat(lineHeight) || parseFloat(fontSize) * 1.2`); it had measured the meta box at 75 px. Spec tsc exit 0.
- Pictures looked at (850 x 600, `v7/HS-2-r2/fragments-panel-HS-2-shots-4ee7e-*/`): `hs2-850-closed-dark.png` -- yes, one title per row ("Spring", "The second automatic title starts here and..." over two lines, "A longer fragment gamma1 gamma2 gamma3 gamma4..."), each with only its rest under it on one cut line. `hs2-850-spring-open-light.png` -- yes, the 120-character project name wraps over four lines inside the panel, nothing past its right edge, "Spring" unchanged above it. (The sidebar is shown over the page at this width because the test opens it from its edge, as a writer would.)
- 10:45 Slot run r3 (log `v7/HS-2-logs/r3.log`, 05:30 to 05:34): `tests/fragments-panel.spec.ts` alone (output `v7/HS-2-r3`): `Running 18 tests using 1 worker`, `4 skipped`, `14 passed (36.4s)`, `FRAG-EXIT 0`. The 4 skipped are BASELINE's own four for this file ("FP39 screenshots › six fragments closed, one open: docked light / docked dark / floating light / floating dark"; only the line number moved, 202 -> 409).

## Checks (w1d-opus-b, final)
- plancheck `--checks HS-2` commands, each run:
  1. TSC `npx tsc -b`: exit 0.
  2. BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files 1 passed (1)` / `Tests 3 passed (3)`.
  3. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 3 passed (3)` / `Tests 33 passed (33)`.
  4. SHOTS: 2560 x 1415 and 850 x 600, closed and Spring open, light and dark (8 files, `v7/HS-2-r2/fragments-panel-HS-2-shots-*/hs2-*.png`); four opened and answered above.
  5. UNIT `npm test -- src/organization/fragmentLabel.test.ts`: `Test Files 1 passed (1)` / `Tests 5 passed (5)`.
  6. E2E (the card's four files): fragments-panel `14 passed`, `4 skipped` (BASELINE's four), 0 failed (r3); hover-emphasis all passed (r2); layout-invariants and fp-quiet-scroll each have only the T939 sidebar failures listed above (r2: `6 failed`, of which 5 are those and the sixth is the fragments-panel case fixed and passed in r3). So the card's E2E is NOT all green in this tree, for causes outside HS-2's files (evidence above; told the coordinator and w1d-opus-a).
- Spec tsc on `tests/fragments-panel.spec.ts`: exit 0, no output.
- New case titles: "a long project title wraps in fragment details without moving the list" (rewritten); "HS-2 shots: fragment titles at 2560 x 1415, closed and the renamed one open, light and dark"; "HS-2 shots: fragment titles at 850 x 600, closed and the renamed one open, light and dark". Changed for HS-2's label: "inline edits in the panel are saved to the fragment (needs App wiring)" (reopen pattern). FX-6's helper `twoParagraphs` (focus, not click): see notes/FX-16.md.
- Mac-only check: the wrapped project name and underline fields in the Mac web view are not seen by these runs (CLAIMED, Chromium only).
