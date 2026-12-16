# TB-1 -- Align and Text colour open without a scrolling box inside More (T929, w1d-sonnet-e)

## What changed
- src/toolbar/groups/align.tsx: when `inMore`, Align's Popover also gets the class `toolbar-popover` (`"dropdown-menu menu" + (inMore ? " toolbar-popover" : "")`) so More's rule `.is-more .toolbar-popover` makes it static (unfolds in the list). role="menu" and name "Align" kept.
- src/editor/editor.css: one rule `.writer .toolbar-popover.is-more .toolbar-popover.dropdown-menu { overflow: visible; }` (no `!important`): no inline height cap, no inner scroll; More is the one list that scrolls.
- src/toolbar/groups/colour.tsx: NOT changed (step 4 only if the Text colour case still failed; it passes: see below).
- NEW tests/tb-more-panels.spec.ts, 5 cases: "Align opens in More with its four rows visible and no scroll box of its own"; "Text colour opens in More with its Clear buttons inside the window"; "850 x 600: the Align row and the focused choice are in More's rectangle together; Escape returns to the row"; "850 x 600: the first and last rows of More are fully in view when focused"; "pictures: More with Align open and with Text colour open, three sizes, light and dark".
- tests/my-toolbar-more.spec.ts: not edited; no line expected the old floating menu (all its cases pass).

## Fail-first (E2E, v7/TB-1-logs/run1.log; one slot run)
Built with align.tsx and editor.css put back to their pre-edit text (my two edits reversed) for the build only; restored at once: `RESTORED: cmp identical (both files)`. tests/tb-more-panels.spec.ts on that build:
```
✘ 1 Align opens in More with its four rows visible and no scroll box of its own
    Expected: "visible"   Received: "auto"       (the old Align menu had overflow-y: auto)
✓ 2 Text colour opens in More ...   ✓ 3 ...Escape returns to the row   ✓ 4 ... first and last rows   ✓ 5 pictures
  1 failed, 4 passed
```
Honest limits: only the Align case fails on the old tree (computed overflow-y). The card said the Text colour case also fails today; it passes on the old build here (the colour panel already unfolds via `panel()`), so step 4 was not done. Cases 3 and 4 (the 850 x 600 cases) pass on the old tree too; the card allows that ("keep them as guards"). The scroll-height check in case 1 (`scrollHeight <= clientHeight`) passes on both builds at 460 x 560.

## Checks
- `npx tsc -b`: no output. Spec TSC (strict brief command) on tests/tb-more-panels.spec.ts: exit 0, no output.
- E2E real build (same run; tb-more-panels, my-toolbar-more, editor-toolbar, popover-bounds): `4 failed, 34 passed (2.2m)`; tb-more-panels 5/5 and my-toolbar-more all pass. The 4 failures are not this card's:
  - editor-toolbar.spec.ts:204 "More lists labelled rows with shortcut hints...", :236 "a Bold row in More toggles bold", :428 "format bar dropdowns held in More draw no border at a narrow width": the brief's known "More formatting rows" failures (the Bold / Editor zoom rows are not in More at those widths).
  - popover-bounds.spec.ts:243 "a long capped Dropdown opens downward ... (900 px)": 90 s timeout at its setup click on the Research group title (the sidebar row is not visible at 900 px; the same symptom as the WS-17 / pv-project-search failures). Not Align.
- Pictures taken in two follow-up runs (v7/TB-1-logs/run2.log, run3.log: tb-more-panels only, `5 passed`) because the first pictures were caught mid-animation and used End, which in More jumps to More's own last row. The picture case now waits for animations to finish and moves to the last Align choice with three Down presses.
- BUDGET: no spacing declaration added (only `overflow: visible`); layoutBudget.json untouched.

## Pictures seen (v7/TB-1-real3/tb-more-panels-pictures-Mo-45173--three-sizes-light-and-dark/)
- 850 x 600 light, Align open and focus on its last choice (Down x3): More shows the "Align" row at its top edge (its label just touches the top edge of More, text readable) and all four choices Align left (checked), Align centre, Align right, Justify below it, in the list, with no inner box scrollbar; More continues below with Insert image ... Headings. Answer: yes, the Align row and the focused choice are both visible; the first and last rows of More are reached by scrolling More.
- 1240 x 840 dark, Align open: Text colour row, Align row and all four choices in one list, no scroll box, whole.
- 850 x 600 dark, Text colour open (earlier run, after animation wait in run2): full panel visible (Text colour and Highlight swatches, both Clear buttons) with Align below; whole.
- Not opened: 862 x 682 and the other light/dark combinations. More is not shown at 2560 x 1415 (the bar fits).

## Mac-only check
In the Mac app at a narrow window, open More, open Align: its four choices unfold inside More's list (no little scrolling box); Down moves through them; Escape returns to the Align row. WebKit is not covered by this Chromium run (CLAIMED).

## Document lines
- Popover: "Inside More a panel or menu unfolds in the list; More scrolls only when its list is taller than the window". Toolbar: keep "scrolls when taller than the window".

## For the coordinator
- In More, the End key moves to More's own last row even while Align's choices are open (Align's own End handler never runs): looks like TB-2/TB-3 territory, not changed.
- Known failures not mine seen here: editor-toolbar x3 (known), popover-bounds:243 at 900 px (sidebar not visible at setup).

## Repair (w1d-opus-e, 2026-12-15, after the w1d-rev-e rejection)
Kept: align.tsx (`toolbar-popover` class in More) and the editor.css rule (`overflow: visible` on the Align menu in More). colour.tsx unchanged (step 4 not needed, see below).

### Card says / code says (Decision 9), and the fix in `src/components/Popover.tsx` (registered, unowned; TB-2 lists it and waits on TB-1)
- Card says More is capped by the window's room. Code says: Popover writes an inline `max-height` of min(its content height **when it opened**, the room), and measured again only on a window resize or a scroll of its boundary. So when a row unfolds inside More, More cannot grow: with a pinned sidebar at 1480 x 900 (the widest window where Align folds; 3 groups in More) More is 106 px tall, and the old Align menu shows its own scroll box (`scrollHeight 136 > clientHeight 27`); with the card's static menu alone the 138 px menu runs out of the 106 px More. Told the coordinator (Decision 9 message).
- Fix: a `ResizeObserver` on the popup's children re-runs the existing measure when the content changes size, **height only** (the width clamp is left as it is: a full re-measure narrowed More to 220 px and pushed the colour swatches past its right edge, `{"swatch":{"x":672.1,...,"width":52.1},"more":{"x":487,...,"width":220}}` in `repair-run3.log`), and the measure keeps the popup's own `scrollTop` (clearing the cap reset it). Resize and scroll re-measures are unchanged.
- After: the same short More grows to 248 px for Align and 336 px for Text colour (`More after: {"maxHeight":"248px",...}`, `{"maxHeight":"336px",...}`).

### The rejection's items
1. Colour case: no scrolling by the test; the Clear row's bottom edge is measured right after opening (≤ window height, inside More). It passes on the old tree and the current one (`TB-1 colour Clear row {"y":517.5,"height":26}`, window 560): **not reproduced at 460 x 560**, so a new case at the short-More geometry ("Text colour opens in a short More with the whole panel inside More") reproduces it on the old tree (below) and passes now. Step 4 (scrollIntoView in colour.tsx) not needed: the panel is whole once More grows.
2. Align case: now in the short More, with the menu's bounding box and each choice inside More, and the visible check `scrollHeight <= clientHeight` fails on the old tree (`Received: 136`, `Expected: <= 27`).
3. Keyboard case at 850 x 600 now does Text colour first (its row comes before Align in More), Tab through every colour with the row and the focused colour inside More each step, then Align with Down through the four choices, row and choice inside More each step. The last-row case presses Return on More's last row ("Page setup") and asserts its dialog opens or its state changes (R8).
4. Pictures: before each shot the last Align choice is asserted focused, the pointer is moved off, and the Align row is asserted inside More. The click-then-Down path has its own case ("click Align, then Down to Justify") with the row and choice inside More; it passes on both trees, so no align.tsx scroll change.
5. Pasted lines below.

### Fail-first (old align.tsx, editor.css and Popover.tsx swapped in for one build, then put back; `v7/TB-1-logs/repair-run2.log`, "=== FAIL-FIRST", output `v7/TB-1-ff2`)
```
  ✘  1 tests/tb-more-panels.spec.ts:70:1 › Align opens in a short More with its four rows visible, no scroll box of its own, and inside More (1.8s)
  ✘  2 tests/tb-more-panels.spec.ts:83:1 › Text colour opens in a short More with the whole panel inside More (2.2s)
    Error: the Align menu has no scroll of its own
    Expected: <= 27
    Received:    136
    Error: the Text colour panel lies inside More
    Expected: true
    Received: false
  2 failed
  6 passed (24.5s)
restored: cmp identical (3 files)
```
The other six cases pass on the old tree (guards; the colour-at-460, keyboard, click-then-Down and Escape paths were not broken before).

### Checks (pasted)
1. TSC `npx tsc -b`: `tsc 0` (no output). Spec TSC (brief's command) on `tests/tb-more-panels.spec.ts`: exit 0.
2. BUDGET `npm test -- src/layoutPrimitives.test.ts` (with RATCHET, after the last Popover edit): ` Test Files  5 passed (5)` / `      Tests  41 passed (41)` (layoutPrimitives, fileSize, Popover, palette, health). Earlier BUDGET alone (`TB-1-logs/repair-budget.log`): `      Tests  3 passed (3)`.
3. SHOTS: `v7/TB-1-r4/tb-more-panels-pictures-Mo-8148f--three-sizes-light-and-dark/tb1-{align,colour}-{850x600,862x682,1240x840}-{light,dark}.png`. More is not shown at 2560 x 1415 (nothing folds there). Seen: `tb1-align-850x600-light.png`: yes, the Align row and its four choices show together in More, Justify focused (bold), no inner scroll; More's first row (Text colour) is whole, and its last rows continue under the window edge in More's own scroll. `tb1-colour-862x682-dark.png`: the whole Text colour panel, both Clear buttons included, is inside More under its row.
4. E2E (`v7/TB-1-logs/repair-run4.log`, output `v7/TB-1-r4`), the card's four specs:
```
  ✓  23 tests/tb-more-panels.spec.ts:70:1 › Align opens in a short More with its four rows visible, no scroll box of its own, and inside More (2.6s)
  ✓  24 tests/tb-more-panels.spec.ts:83:1 › Text colour opens in a short More with the whole panel inside More (2.4s)
  ✓  25 tests/tb-more-panels.spec.ts:93:1 › Text colour opens in More with its Clear buttons inside the window and inside More (2.3s)
  ✓  27 tests/tb-more-panels.spec.ts:108:1 › 850 x 600: keyboard into Text colour and Align, the parent row and the focused choice are in More's rectangle together (3.3s)
  ✓  28 tests/tb-more-panels.spec.ts:148:1 › 850 x 600: click Align, then Down to Justify: the Align row and the focused choice are in More's rectangle together (2.9s)
  ✓  29 tests/tb-more-panels.spec.ts:164:1 › 850 x 600: Escape from Align returns to its row with More open and More's scroll where it was (2.1s)
  ✓  30 tests/tb-more-panels.spec.ts:179:1 › 850 x 600: the first and last rows of More are fully in view when focused, and the last row's command runs (1.6s)
  ✓  31 tests/tb-more-panels.spec.ts:202:1 › pictures: More with Align open on its last choice and with Text colour open, three sizes, light and dark (7.7s)
  4 failed
  37 passed (2.6m)
```
None skipped. New case titles: the eight above (tb-more-panels is new to this card). **Failures that are not this card's** (the same four the rejection named): `editor-toolbar.spec.ts:204`, `:236`, `:428` and `popover-bounds.spec.ts:243` (900 px); each page snapshot shows "Show sidebar" (tucked, WS-1) and all four are in WS-17's list (`WS-17-logs/full.log`). popover-bounds' 1280 and 1600 px cases of the same test pass with the Popover change, and so does the rest of popover-bounds and my-toolbar-more.

### Also registered on this card: the unowned item from the launch message
`tests/sidebar-context-menu.spec.ts` (T944 done, no live card held it; but it is on WS-17's tuck list, see notes/unowned-failures.md): one wait in `seedResearch` after the alpha.pdf upload, `await expect(alpha.locator(".source-pdf-name")).toHaveText("alpha.pdf");`. Not proven passing: every case in that spec now fails earlier or later on the tucked sidebar (WS-17's); the 5 repeats showed the attach does land (`13 × locator resolved to <span class="source-pdf-name">alpha.pdf</span>`, with my first `toBeVisible` form, which is why it is now `toHaveText`).

### Mac-only check
In the Mac app at about 1480 x 900 with the sidebar pinned, open More (Align folded in it), open Align: the four choices show in More with no small scroll box and More grows to hold them; same for Text colour. In a window where More is capped, Tab through the colours: More's list does not jump back to its top.
