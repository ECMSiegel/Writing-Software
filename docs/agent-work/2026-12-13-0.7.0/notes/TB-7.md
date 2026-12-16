# TB-7 -- Prose check rows are not cramped and their reasons line up

Status: in review (CLAIMED, not VERIFIED). Takeover by w1d-opus-o (Opus) on 2026-12-15 of agent-cab3's unfinished edits; everything below was re-read, partly rewritten and run by w1d-opus-o. The earlier notes (agent-cab3, w1d-sonnet-n run1) are summarised under "History".

## What changed
- `src/editor/editor.css` (TB-7 lines only; the other hunks in this file belong to other cards)
  - `.prose-check-panel`: `min-width` 260 px -> 360 px on the bar (step 3, TB-D4). It is a content-box `min-width` (the panel's own padding is outside it; the drawn panel is about 384 px wide, about 100 px wider than before); `max-width: min(420px, 80vw)` is unchanged. Inside More, `.writer .toolbar-popover.is-more .prose-check-panel { min-width: 0 }` still wins, as the card says.
  - Step 2: the column layout (`flex-direction: column; align-items: stretch; --gap: 0px`) moved from the More-only rule into the existing base rule `.prose-issues .prose-issue-select`, so every issue stacks its reason under a full-width excerpt on the bar as in More. The More-only rule and its `span:first-child { max-width: none }` override are deleted (design-system checklist line 2: delete, never override), and so is the base excerpt's now-dead `max-width: 50%`; the comments say what the rules do now.
- `src/components/prose-issues.css`: `.prose-check-panel .prose-issue-select` dropped from the `align-items: baseline` rule (the row keeps it). Reason: the More-only column rule used to beat that rule on specificity; moved to `.prose-issues .prose-issue-select` it ties, and prose-issues.css loads later (`src/main.tsx` imports it after `App`), so `baseline` would silently have replaced `stretch` inside the stacked button. Keeping it would have been an override fight; removing it leaves one owner. Nothing a person sees changes: the left edges are the same either way; only the excerpt span's box width differs.
- `src/components/ProseIssues.tsx` (step 1a's R6: "close and reopen the panel and the list's `scrollTop` and the text are as before"): `Popover` unmounts a closed panel, so on reopen the list always started at the top (shown failing below). `ProsePanel` now keeps each editor's list position in an in-memory `WeakMap<Editor, number>` (nothing saved, Decision 17) and passes it to `ProseIssues` as two optional props (`scrollTop`, `onScroll`); `ProseIssues` puts the list back once its rows are drawn (one `useLayoutEffect`, once per mount). The list's ref now also keeps the element (`listRef` wraps the existing `scrollFadeRef`). Switching Views -> Checks comes back to the same place too. The status wording "Analysing prose…" is untouched (coordinator ruling Q075).
- `src/layoutBudget.json`: not touched by TB-7 (its diff is another card's `overflow-tip.css` entry). BUDGET passes with no number raised.
- `tests/tb-prose-rows.spec.ts` (new; agent-cab3's draft rewritten): 8 cases, listed below.
- Specs found (registered on T934 before editing, Decision 3):
  - `tests/w9-prose-menu.spec.ts` -- FP3A "five issues are flat rows ... short": ceiling moved, see "Card says / code says" 1.
  - `tests/layout-invariants.spec.ts` -- "T3: prose issue rows contain their text": its precondition "some message is at least three lines" relied on the 50% message column; it now counts the drawn lines of the excerpt and the message together (a clamped excerpt's hidden lines excluded). Shown failing on the TB-7 tree first: run2, `message line counts 1,1,1,1,1,1,1,1,1`, `Expected: >= 3, Received: 1` at `layout-invariants.spec.ts:287`.
  - `tests/hs3-checkbox.spec.ts` names `.prose-check-panel` for its checkbox squareness only; unaffected, not edited.

## New cases (tests/tb-prose-rows.spec.ts)
1. `TB-7: on the bar at 1280 x 800, reasons share one left edge and a short reason keeps its row to two lines` (step 1; hides the sidebar, which otherwise folds Prose check into More at 1280, and asserts the panel is not in More and is 360 px).
2. `TB-7: at 850 x 600 in More, the long reason is whole and the list scrolls inside a panel that stays put; there and back` (step 1a: six issues, one reason of 85 characters; every row drawn whole; the list overflows and scrolls while the panel's rect does not move; the last row's control is reachable; close and reopen keeps the list's `scrollTop` and text (R6); "Dismiss once" on the last row removes it (R8)).
3-8. `TB-7 shot {light,dark} {2560x1415,850x600,862x682}: reasons at one x, whole, above the footer` (SHOTS; also assert one left edge, rows whole, and the footer rule described in "Card says / code says" 2).

## Card says / code says (Decision 9; coordinator told by msg)
1. FP3A vs TB-D4. Card step 4 says "rewrite specs that assert the two-column layout (grep `prose-issue-select`)", but the Files line lists `tests/w9-prose-menu.spec.ts` as read only. FP3A's ceiling `5 * 28 + 4 + 1` (one-line rows) cannot hold once the reason sits under the excerpt (run1: 194 px). TB-D4 is the card's default and the stacked layout is what the card asks for, so the ceiling moves: each excerpt and each reason must be one line (`[1, 1]` per row) and the list at most `5 * (28 + one reason line) + 4 + 1`. Run1 showed the old FP3A failing on the TB-7 tree (`info.height` 194 > 145); it passes with the new bound.
2. Footer at the narrow windows. Step 1a: "the panel's bottom edge is at least one control height above the footer's top edge". Inside More the panel can end no lower than More, and More's bound is the window less 8 px (TB-2, approved), which lies over the pane footer: measured footer gap -23.5 px at 850 x 600 before More scrolls and +13.5 px after (control height 32 px). It is the same on the untouched tree (fail-first run below) and TB-7's layout neither causes nor fixes it; the fix is More's cap (`Popover`'s inline `max-height`, Menus chain / TB-2's area), not a token in TB-7's files. Stop-and-ask condition met ("the fix needs a number that is not a token"); default TB-D4 taken. The spec asserts the full control-height gap on the bar (2560, and the 1280 case is on the bar) and, inside More, only TB-2's bound (drawn bottom <= window - 8), with the measured gap written as a test annotation. Question sent to the coordinator with options.
3. R8 wording: the card says "its Replace or Ignore control"; the rows have one control, "Dismiss once". The spec uses that.
4. Step 1a: "one issue whose message is over 80 characters so it wraps to three lines". The checker's messages are short prefixes; the only way past 80 characters is one long word, which in More's ~110 px reason column wraps to 9 lines (not 3). The spec asserts at least three lines and that the row is drawn whole.

## Fail-first
Untouched tree = TB-7's prose rules put back to HEAD by hand (`editor.css` prose block spliced from `git show HEAD:...`, `prose-issues.css` from HEAD), other cards' hunks left in place, then restored by hand and checked identical (`diff` of my saved copy: no output).
`scripts/test-slot.sh "TB-7 fail-first" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/tb-prose-rows.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/TB-7-ff'` -- log `node_modules/.cache/personal-word-beta/v7/TB-7-logs/fail-first2.log`:
```
  ✘  1 ... TB-7: on the bar at 1280 x 800, reasons share one left edge ...
    -   "minWidth": "360px",
    +   "minWidth": "260px",          (inMore: false -- it opened on the bar)
  ✘  3 ... TB-7 shot light 2560x1415 ...
    Error: message left edges 1946.28125, 1980.484375, 2002.5625
    Expected: <= 1
    Received:    56.28125
  (dark 2560 the same)
  ✘  2, 4, 5, 7, 8 (850 and 862, in More): footer gap -23.5 / 13.5 < 32 -- the footer difference above, not TB-7's
  8 failed
test-slot: 17:57:52 slot 1 released (TB-7 fail-first) status=1
```
The bar cases fail on exactly what TB-7 changes (width, one left edge). In More the reasons were already stacked before TB-7, so the narrow cases are guards, not fail-first.

R6 fail-first (the `ProseIssues.tsx` change): with `ProsePanel` not passing `scrollTop`/`onScroll` (edited out by hand, then put back from a saved copy, `grep` confirmed), `scripts/test-slot.sh "TB-7 fail-first R6" -- bash -c '... npm run test:e2e -- tests/tb-prose-rows.spec.ts -g "850 x 600 in More" --trace off --output node_modules/.cache/personal-word-beta/v7/TB-7-ff2'` (log `TB-7-logs/fail-first-r6.log`):
```
  ✘  1 tests/tb-prose-rows.spec.ts:81:1 › TB-7: at 850 x 600 in More, ... there and back (8.3s)
    Expected: 185
    Received: 0
    > 137 |   await expect.poll(() => reopened.locator(".prose-issues").evaluate((el: HTMLElement) => el.scrollTop)).toBe(scrollTop);
  1 failed
test-slot: 18:14:58 slot 2 released (TB-7 fail-first R6) status=1
```

## Checks (Decision 18; `plancheck.py --checks TB-7`)
- TSC `npx tsc -b`: exit 0, no output (log `TB-7-logs/tsc3.log`, after the `ProseIssues.tsx` change).
- RATCHET `npm test -- src/fileSize.test.ts` (after the `ProseIssues.tsx` change): `Test Files 1 passed (1)`, `Tests 2 passed (2)`.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files 1 passed (1)`, `Tests 3 passed (3)` (log `TB-7-logs/budget2.log`). No number raised.
- Also run: `npm test -- src/designTokens.test.ts src/motion.test.ts src/fileSize.test.ts`: `Test Files 3 passed (3)`, `Tests 31 passed (31)`.
- Test type check (brief): `npx tsc --noEmit ... tests/tb-prose-rows.spec.ts` exit 0. With `tests/w9-prose-menu.spec.ts tests/layout-invariants.spec.ts` added it reports only errors already on HEAD, none in lines TB-7 wrote: `w9-prose-menu.spec.ts(68,37)`, `(70,53)` TS7006, `(179,35)` TS6133 (the same three at 68/70/167 in `git show HEAD:` of the file), `layout-invariants.spec.ts(139,11)` TS7034 and `(142,55)` TS7005 (`inks`, untouched), `tests/layout-helpers.ts(14,72)` TS2367 (known base error).
- E2E (card files + E2E(found) = `tests/layout-invariants.spec.ts`):
  `scripts/test-slot.sh "TB-7" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/tb-prose-rows.spec.ts tests/my-prose.spec.ts tests/w9-prose-menu.spec.ts tests/my-toolbar-more.spec.ts tests/layout-invariants.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/TB-7'`
  - run2 (`TB-7-logs/run2.log`): 80 passed, 2 failed, 8 skipped -- the layout-invariants T3 precondition (fixed above) and the 850 case's `toBeInViewport` on the last row while More had not scrolled to the list (spec fixed: scroll the last row's control into view, as a person would, before the check).
  - run3 (`TB-7-logs/run3.log`): 81 passed, 1 failed, 8 skipped -- the 850 case timed out reopening Prose check: clicking its row in More closes More too, so the spec now reopens through More (as a person would).
  - run4, the final tree (`TB-7-logs/run4.log`), exit 0:
    ```
      8 skipped
      82 passed (2.2m)
    test-slot: 18:20:27 slot 1 released (TB-7) status=0
    ```
    | File | Passed | Failed | Skipped | BASELINE.md skips |
    |---|---|---|---|---|
    | tests/tb-prose-rows.spec.ts (new, 8 cases listed above) | 8 | 0 | 0 | new |
    | tests/my-prose.spec.ts | 3 | 0 | 2 | 2 (the two "Settings > Writing prose rules screenshot at 1280 px" cases) |
    | tests/w9-prose-menu.spec.ts | 16 | 0 | 0 | 0 |
    | tests/my-toolbar-more.spec.ts | 8 | 0 | 0 | 0 |
    | tests/layout-invariants.spec.ts (found) | 47 | 0 | 6 | 6 (47 passed against BASELINE's 39: other cards have added cases since) |

## Pictures (SHOTS, Decision 8; saved with `testInfo.outputPath` under `node_modules/.cache/personal-word-beta/v7/TB-7/tb-prose-rows-TB-7-shot-*/`)
Start: a new project, its section holding three repeated-word issues of different lengths (the, mountain, a 70-letter word; reasons of 18, 23 and 85 characters), plus at the narrow sizes three short ones (a, to, in). Action: open Prose check (on the bar at 2560; in More at 850 and 862), Checks tab, scroll the list to its last issue. Light and dark.
- `prose-rows-{light,dark}-wide.png` 2560 x 1415, on the bar. Every reason starts at one x? Yes (x 1920). Wrapped reason whole? Yes, two lines. Panel above the footer? Yes, far above.
- `prose-rows-{light,dark}-smallest-more.png` 850 x 600, in More. One x: yes. Long reason whole: yes (9 lines of the long word). Above the footer: the panel ends inside More, but More itself runs over the footer line (see "Card says / code says" 2).
- `prose-rows-{light,dark}-more.png` 862 x 682, in More: as at 850.
Not taken: 1240 x 840 (the card names 2560, 850 and 862 only); Color palette, hover, focus and Reduce Motion states (no colour, hover or motion rule changed).

## Mac-only check
CLAIMED. In the Mac app at about 1280 wide with the sidebar hidden (or any width where Prose check is on the bar), open Prose check on a section with a few repeated words: every reason starts at the same place under its excerpt and a short reason keeps its row to two lines. At the smallest window (850 x 600) open it from More with one very long repeated word: the long reason is whole and the list scrolls. Chromium results do not establish WebKit rendering.

## Document lines
For `docs/design-system.md`, Prose check (wherever its row layout is described): "Each issue row shows the excerpt on its own line and the reason under it, on the bar and in More, so every reason starts at the same x. On the bar the panel's content is at least 360 px wide (More: the list's width)."

## For the coordinator
- Q (sent by msg): More runs over the pane footer at 850 x 600 and 862 x 682, so a panel opened in More cannot end one control height above the footer. Options: (a) accept as recorded; (b) a Menus-chain card so More's cap stops one control height above the pane footer; (c) TB-7 adds a CSS cap on `.is-more` (needs `!important` over Popover's inline max-height; not recommended). Default taken: TB-D4 and (a) until ruled.
- FP3A's ceiling moved in `tests/w9-prose-menu.spec.ts` (a read-only file on the card, but step 4 orders the rewrite); reason above.

## For the owner
- The Prose check panel on the bar is now about 100 px wider (card step 3: 360 px). Reasons no longer sit beside their excerpt; each row is two lines.

## History
- agent-cab3 (Codex) wrote the first CSS change and spec draft but could not run a browser (port EPERM).
- w1d-sonnet-n ran the acceptance command on that draft (run1, `TB-7-logs/run1.log`): 28 passed, 6 failed, 2 skipped. Its five tb-prose-rows failures were spec faults (the 1280 case opened in More; exactly 3 lines expected where 9 are drawn; list overflow expected with three issues at 862 x 682); the sixth was FP3A (above).
