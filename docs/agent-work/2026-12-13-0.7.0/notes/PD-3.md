# PD-3 -- No PDF control is cut at a narrow pane

Worker: w1d-opus-f (Opus; the card names Sonnet medium). Board task T947. Ledger row PD-c. Status: CLAIMED (Chromium only).

## Progress
- Claimed after PD-2 (T946) was approved. Registered files compared before editing: `src/research/pdf/pdf.css` = `notes/approved/PD-2/...`, `src/research/pdf/PdfToolbar.tsx` = `notes/approved/PD-1/...` (PD-2 did not change it); `tests/pd-narrow.spec.ts` did not exist. No earlier PD-3 work.
- New spec written (step 1); `pdf.css` step 3 written; step 4 (ellipsis and `aria-label`s) not written: it is conditional ("if a single button is still wider than the pane"), and no button is cut at the narrowest pane in Chromium (every button reports `cut: false` in (b) and (c)). The Mac's text is a little wider: if a cut shows there, step 4 is the follow-up.
- Slot run 1 (`node_modules/.cache/personal-word-beta/v7/PD-3-logs/run.log`): phase 1 = the approved `pdf.css` with the new spec; phase 2 = this card's `pdf.css`, the card's four specs and `tests/pd-toolbar.spec.ts` (PD-1's spec on the same bar, read only, run because the rule changes every group of the bar). Phase 1 was void: all three cases timed out on the Projects page (`waiting for getByRole('button', { name: 'Start new project' })`), so the built page never came up (the shared tree was being edited by other agents during that build; cause not proven). Phase 2 passed the card's specs; `pd-toolbar.spec.ts:39` failed (3 rows at 584 px).
- Slot run 2 (`.../PD-3-logs/run2.log`, a second run because run 1's fail-first was void, and to measure the 584 px failure on both trees): phase 1 = approved `pdf.css`, phase 2 = this card's, each with `pd-narrow` (a) to (c), a diagnostic case (d) at 584 px, and `pd-toolbar.spec.ts:39` (phase 2 with `--repeat-each 2`). Case (d) was then removed from the spec (it only measured; its finding is below); the spec is otherwise byte-identical to what both runs ran (`diff` with the run-2 copy shows only the removed case).
- Pictures looked at. Sent to review.

## What changed
- `src/research/pdf/pdf.css`: above PD-1's `.pdf-toolbar .pdf-find` rule, `.pdf-toolbar .cluster { flex: 0 1 auto; min-width: 0; max-width: 100%; flex-wrap: wrap; }` with a comment. A group still wraps whole onto the next line first (a wrapping flex line breaks on each item's full width); only a group wider than the whole bar shrinks to the bar and wraps inside itself. `.pdf-find` keeps `flex: 1 1 auto` (same specificity, later rule). No counted property; `pdf.css` stays 0 in the budget.
- `src/research/pdf/PdfToolbar.tsx`: not changed.
- New `tests/pd-narrow.spec.ts` (title list below).

New cases (5; a sixth, diagnostic (d), ran in run 2 and was removed):
1. `(a) at an 862 x 682 window, every PDF control is inside the bar`
2. `(b) at a 295 px PDF pane (window 1180 x 800), every PDF control is inside the bar`
3. `(c) at the pane's smallest share, every PDF control is inside the bar`
4. `PD-3 screenshots, light: 862 x 682, the 295 px pane, 1240 x 840 and 2560 x 1415`
5. `PD-3 screenshots, dark: ...`

Each case logs its measurements to the run log (`console.log`, also as annotations). Each of (a) to (c) sets up at 1440 x 900 (the sidebar is out there; it tucks once the Research aside opens, WS-1), opens the PDF beside the text, goes to the size, finds a phrase so the count "1 of 1" shows, logs the pane's width and every control's right edge, then checks: the bar inside the pane; every button, input and status span (`pdf-page-count`, `pdf-zoom-percent`, `pdf-find-status`, `pdf-notice`) at or inside the bar's right edge; each button either not cut (`scrollWidth <= clientWidth`) or cut with `text-overflow: ellipsis` and named by its whole label; Remove highlight present.

## Fail-first (run 2, phase 1: approved `pdf.css`)
```
Running 5 tests using 2 workers
  ✘  2 tests/pd-toolbar.spec.ts:39:1 › PDF toolbar wraps as two rows with one left edge at a 584px pane (3.9s)
(a) 862x682: pane: 431px wide; window 862x682
  ✓  1 tests/pd-narrow.spec.ts:119:1 › (a) at an 862 x 682 window, every PDF control is inside the bar (5.1s)
(b) pane after the drag: 295px
(b) 295px: pane: 295px wide; window 1180x800
  ✘  3 tests/pd-narrow.spec.ts:124:1 › (b) at a 295 px PDF pane (window 1180 x 800), every PDF control is inside the bar (3.1s)
(c) smallest share: pane: 295px wide; window 1180x800
  ✘  4 tests/pd-narrow.spec.ts:133:1 › (c) at the pane's smallest share, every PDF control is inside the bar (3.8s)
  ✘  5 tests/pd-narrow.spec.ts:141:1 › (d) at a 584 px pane the bar keeps PD-1's two rows of whole groups (3.0s)
  1) tests/pd-narrow.spec.ts:124:1 › (b) at a 295 px PDF pane (window 1180 x 800), every PDF control is inside the bar
    Error: (b) 295px: button "Remove highlight" right edge 1206.734375 against the bar's 1180
    Expected: <= 1180.5
    Received:    1206.734375
    Error: (b) 295px: span.pdf-notice "" right edge 1214.734375 against the bar's 1180
  2) tests/pd-narrow.spec.ts:133:1 › (c) at the pane's smallest share, every PDF control is inside the bar
    Error: (c) smallest share: button "Remove highlight" right edge 1206.734375 against the bar's 1180
    Error: (c) smallest share: span.pdf-notice "" right edge 1214.734375 against the bar's 1180
  4 failed
  1 passed (24.9s)
phase 1 exit 1
```
So the card's failure is reproduced in Chromium at the 295 px pane and at the pane's smallest share (which also measures 295 px at 1180 x 800 with the Research panel open): Remove highlight ends 26.7 px past the bar. At 862 x 682 (a 431 px pane) it is not reproduced: every control already fits; (a) stays as a guard.

## Checks (Decision 18; `plancheck.py --checks PD-3`)
1. TSC `npx tsc -b`: no output, exit 0.
2. BUDGET `npm test -- src/layoutPrimitives.test.ts`:
```
 Test Files  1 passed (1)
      Tests  3 passed (3)
```
3. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`:
```
 Test Files  3 passed (3)
      Tests  33 passed (33)
```
4. Spec type check (brief's full tsc command) on `tests/pd-narrow.spec.ts`: no output, exit 0.
5. E2E (run 1, phase 2; the card's four specs and `pd-toolbar`):
```
Running 39 tests using 3 workers
  ✓   2 tests/pd-narrow.spec.ts:113:1 › (a) at an 862 x 682 window, every PDF control is inside the bar (4.2s)
  ✓   4 tests/pd-narrow.spec.ts:118:1 › (b) at a 295 px PDF pane (window 1180 x 800), every PDF control is inside the bar (4.5s)
  ✓   7 tests/pd-narrow.spec.ts:127:1 › (c) at the pane's smallest share, every PDF control is inside the bar (5.1s)
  ✓  10 tests/pd-narrow.spec.ts:134:3 › PD-3 screenshots, light: 862 x 682, the 295 px pane, 1240 x 840 and 2560 x 1415 (12.7s)
  ✓  15 tests/pd-narrow.spec.ts:134:3 › PD-3 screenshots, dark: 862 x 682, the 295 px pane, 1240 x 840 and 2560 x 1415 (9.9s)
  1 failed
  38 passed (1.5m)
phase 2 exit 1
```
By file: `pd-narrow` 5 passed (new); `pv-viewer` 10 passed, `pv-find` 11 passed, `pv-highlights` 9 passed (each = BASELINE.md, 0 skipped); `pd-toolbar` 3 passed, 1 failed (`:39`, below).
Run 2, phase 2 (this card's `pdf.css`, each case twice): (a), (b), (c) 6 passed; (d) and `pd-toolbar.spec.ts:39` failed both times with 3 rows.

### Failures that are not this card's
- `tests/pd-toolbar.spec.ts:39` "PDF toolbar wraps as two rows with one left edge at a 584px pane": `Error: (c) row count ... Expected: <= 2 Received: 3`. It fails the same way on the approved `pdf.css` (run 2, phase 1), and the group boxes at the 584 px pane are identical on both trees (diagnostic (d), logged in both phases):
```
(d) pane: 583.203125px
(d) groups: [{"name":"cluster gap-2","x":881,"top":144,"width":89,"height":34,"centre":161},{"name":"cluster gap-2","x":978,"top":149,"width":124,"height":24,"centre":161},{"name":"cluster gap-2 pdf-find","x":881,"top":186,"width":535,"height":34,"centre":203},{"name":"cluster gap-2","x":881,"top":228,"width":306,"height":18,"centre":237}]
```
  Page box and zoom share row 1; the find group (box, Previous, Next, the count) no longer fits beside them and takes row 2 alone; the actions take row 3. Inferred cause: PD-2's fixed 9-character count (PD-D5) widened the find group after PD-1's run measured two rows; not this card's rule (no group wraps inside itself at 584 px, and nothing moved). For the coordinator: PD-1's 584 px two-row promise (PD-D1) is broken on the approved tree.

## Pictures (run 1, `node_modules/.cache/personal-word-beta/v7/PD-3/pd-narrow-PD-3-screenshots-*/`)
Start: a project with a one-page PDF open beside the text (Research panel open, so the sidebar is tucked), "narrow pane words" found (1 of 1). Questions: at 862 x 682 and the 295 px pane, "Is every PDF control whole, or cut with … and still named?"; at 1240 x 840 and 2560 x 1415, "Has anything changed at the wide sizes?"
- `pd3-pane295-1180x800-light.png` (looked at): page box, of 1, zoom icons, 50% on row 1; find box, Previous, Next on row 2 with "1 of 1" under it; Capture quote and Highlight on one line and Remove highlight (dimmed) under them. Every control whole and inside the bar; no ellipsis needed. The find and action groups wrap inside themselves.
- `pd3-862x682-dark.png` (looked at): a 431 px pane: row 1 page and zoom, row 2 find with "1 of 1", row 3 the three action buttons, all whole.
- `pd3-2560x1415-light.png` (looked at): a 470 px pane (Research panel open): the same three rows of whole groups as at 862; nothing wraps inside a group.
- `pd3-1240x840-dark.png` (looked at): a 240 px pane: the page box alone on row 1, zoom on row 2, the find group wraps inside itself (box and Previous, then Next and "1 of 1"), then Capture quote and Highlight, then Remove highlight. Everything whole and inside the bar. Before this card, at this width Remove highlight would run past the bar (inferred from the 295 px measurement; not run at 240 px on the approved tree). Note for the reviewer: at this width Previous and Next sit on different lines; the card allows a group to wrap (PD-D8), but it reads less well.
- Not opened: `pd3-862x682-light`, `pd3-pane295-1180x800-dark`, `pd3-1240x840-light`, `pd3-2560x1415-dark` (same layouts, other scheme).

## Mac-only check
- Hand-test line 3: open a PDF beside the text and drag the divider until the PDF pane is about 295 px wide, then as far as it goes: every PDF control (page box, zoom buttons, find box, Previous, Next, the count, Capture quote, Highlight, Remove highlight) is inside the bar, whole; groups move to new lines rather than off the edge.

## Document lines
- none (no visible behaviour named in the guide changes; the bar wraps at a narrow pane as it already does at a wide one).
