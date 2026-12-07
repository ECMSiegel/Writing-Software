# FP3A -- Prose check issues are flat rows (T542)
Changed: src/editor/editor.css (260 px cap and select border removed; dismiss button padding 0 var(--space-2), selector `.prose-issues .prose-issue-dismiss` so it beats `.format-bar button`), src/components/prose-issues.css (1 px --line under every row but the last), src/components/ProseIssues.tsx (list `gap-1` -> `gap-0`), tests/w9-prose-menu.spec.ts (new FP3A case + 6 screenshot cases).
Fail-first: new case failed with select border widths 1/1/1 expected 0 (log node_modules/.cache/personal-word-beta/fp/FP3A-1.log). Passes after (FP3A-10.log: 11 passed).
Row measure: 5 rows = 28 px each + 1 px lines (<= 145 px), before the dismiss button padding made rows 33 px.
Screenshots: node_modules/.cache/personal-word-beta/fp/FP3A/*/prose-rows-{light,dark}-{900,1280,1600}.png
Owner should look at: Prose check panel with several issues: flat rows, thin line between, "Dismiss once" still at the right.
## Plan differences
- Plan says: "five rows fit in less height than three cards took". Code says: with the sidebar row pitch (28 px, same card) five rows (~144 px) cannot be shorter than three old cards (~100 px). Chose the pitch; test asserts <= 5*28+5. tests/w9-prose-menu.spec.ts:127.
- tests/layout-invariants.spec.ts:263 (coordinator) expects the list to have class gap-1 and :304 row gaps of 4 px; now gap-0 and 0. Coordinator to update.
- tests/my-prose.spec.ts:35 times out (page stays on Settings after clicking the sidebar entry); unrelated to CSS, not touched; check against BASELINE.
- src/layoutPrimitives.test.ts (a) currently fails only for library.css, fragments.css, research.css, settings-dialog.css (other tasks); prose-issues.css and editor.css counts unchanged.

## Opus review, 2026-12-07 (agent-eb6d, R3-C) -- REJECTED
Checked: diff of the four registered files; TSC clean; BUDGET fails only on library.css, fragments.css, research.css, settings-dialog.css (other tasks; editor.css and prose-issues.css counts unchanged); E2E w9-prose-menu 11/11 pass; my-prose 2/3 (case :35 times out on Settings -> sidebar entry, before any prose UI; same for writing-aids.spec.ts:101; not this task). Own screenshots (rest, hover, Tab focus; light and dark; 900, 1280, 1600) in node_modules/.cache/personal-word-beta/fp/T542-review-scratch-out/: rows are flat, 1 px line between rows only, rule name muted, "Dismiss once" at the right, focus ring inside the button. Good.

Required change:
1. src/editor/editor.css:44-46 -- removing `max-height: 260px` leaves the list unbounded. The toolbar popover is `overflow: visible` (editor.css:256), so Popover.tsx:221-227 never clamps its height. Measured with 79 issues at 1600 x 900 and 1440 x 900: popover bottom 2947 px in a 900 px window; at 1280 x 800, 5348 px; the page does not scroll, so issues past about the 22nd cannot be reached (rule 8, "menus stay inside the window"). The card's "uses the height its panel gives it" means the list fills the room the window leaves and scrolls quietly, not that it grows forever. Fix: bound the list the way the same panel's Views region already is (src/components/prose-issues.css:37-40), e.g. `.prose-check-panel .prose-issues { max-block-size: max(10rem, calc(100dvh - 20rem)); overflow-y: auto; }` (max-block-size is not counted by BUDGET), and add a browser case in tests/w9-prose-menu.spec.ts: 40+ issues at 1440 x 900, the popover's bottom <= window height and the list's scrollHeight > clientHeight. This also makes tests/fp-quiet-scroll.spec.ts:154 pass again as it stands.

Rulings on the plan differences:
- "Five rows in less height than three cards": accepted. The card's own row pitch (a sidebar row, 28 px) makes it impossible; the pitch wins. The test's <= 5*28+5 bound stands.
- tests/layout-invariants.spec.ts:263 (gap-1) and :304 (4 px gaps): coordinator to change to gap-0 and 0 px gaps.
- my-prose.spec.ts:35: not this task (see above).
Notes (not blocking): the worker's own SHOTS do not show the rows (1600 taken mid-reveal; 900 and 1280 cut off inside More). Retake after the reveal with the last row scrolled into view.

## Repair 1 (agent-b1a8, Opus, 2026-12-07)
Changed:
- src/components/prose-issues.css: new rule `.prose-check-panel .prose-issues { max-block-size: max(10rem, calc(100dvh - 24rem)); overflow-y: auto; }` beside the Views region's rule (which keeps its 20rem). max-block-size is not counted by BUDGET.
- tests/w9-prose-menu.spec.ts: new case "FP3A: 40 issues stay inside the window; the list scrolls" (1440 x 900: outermost popover bottom <= innerHeight, list scrollHeight > clientHeight, last row's Dismiss reachable) and 4 long-list shot cases (light/dark x 900/1600) that check the same and take a top and an end shot. The five-row case's `maxHeight === "none"` became "not 260px, and five rows do not scroll".
Why 24rem, not the review's 20rem: with 20rem the popover bottom was 907.5 in a 900 px window at 1440 and 1600 (root font is 13 px, so 20rem = 260 px; the Checks tab has a 36 px status line above the list that Views does not). Probe: popover top 113.5, list top 254.5, list max 640 px. 24rem gives a 588 px list and a bottom near 855.
Fail-first (FP3A-repair-1.log, before the CSS change):
  tests/w9-prose-menu.spec.ts:177:1 FP3A: 40 issues stay inside the window; the list scrolls
  Error: popover bottom inside the window -- Expected: <= 900, Received: 1426.5
Checks:
- E2E (FP3A-repair-4.log): w9-prose-menu + fp-quiet-scroll: 29 passed (fp-quiet-scroll.spec.ts:154 passes unchanged). layout-invariants -g "T3": 14 passed.
- TSC `npx tsc -b`: exit 0.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: fails only on src/organization/fragments.css (another task); prose-issues.css and editor.css counts unchanged.
- Earlier 3-worker run (FP3A-repair-2.log) also had fp-quiet-scroll.spec.ts:103 (Settings dialog) fail; it passed in run 4. Not this task's files.
Screenshots: node_modules/.cache/personal-word-beta/fp/FP3A-repair/w9-prose-menu-FP3A-shot-long-issue-list-*/prose-long-{light,dark}-{900,1600}-{top,end}.png (40 issues; end shots show the last row).
Owner should look at: Prose check with a long document (40+ issues): the list stops above the bottom of the window and scrolls quietly; at a narrow window (Prose check inside More) the More menu scrolls to the last issue.
### Plan differences
- Review says: 1440 x 900 case, "popover bottom <= window height". Code says: at 900 px wide Prose check opens inside the More popover (`.toolbar-popover.is-more`, overflow auto, max-height 650 px, bottom 763.5), starting at y 557.5, so its own panel bottom is past 900 for any list taller than ~190 px; it was already (~971 px) with the old 260 px cap. The test therefore measures the outermost popover (More at 900; the Prose check popover itself at 1440/1600), which stays inside the window and scrolls the panel. tests/w9-prose-menu.spec.ts:166-179.
- Follow-up (not this task): at 900 wide the Prose check panel is taller than More's 650 px box, so it is a scroller inside a scroller, and rows there wrap to three lines (excerpt / "Repeated" / "word: the"). Owner of the More overflow menu (src/components/Popover.tsx, editor.css `.is-more`) may want the nested panel bounded by More's height.

## Opus re-review, 2026-12-07 (agent-eb6d, R3-C) -- APPROVED
Repair 1 fixes the required change: the list is bounded (max-block-size max(10rem, 100dvh - 24rem)) and scrolls; 24rem instead of 20rem accepted (the Checks tab has a status line the Views region lacks; measured). Re-run: w9-prose-menu + fp-quiet-scroll prose cases 17/17 (fp-quiet-scroll.spec.ts:154 passes unchanged, so T569 needs no prose change). Own probe: 79 issues at 1600 x 900 and 1440 x 900, popover bottom 855.5, list 588 px of 2680 scrolls. At 1280 x 800 and 900 wide Prose check sits inside More: the inner panel runs past the window but More (capped, scrolling) reaches the last row (own shot prose-long-dark-900-end.png). Plan difference (test measures the outermost popover) accepted. Follow-up, not this task: inside More the Prose check panel is a scroller in a scroller with three-line rows; whoever owns the More menu may bound nested panels by More's height. Status: CLAIMED; owner should look at Prose check with 40+ issues in the real app.
