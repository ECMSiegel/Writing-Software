# MY25c (T469): Headings folds into More before Alignment

## Finding: the fold rank already puts Headings first
- `src/toolbar/groups/outline.tsx` (Headings): `overflowRank: 0.1`.
- `src/toolbar/groups/align.tsx` (Alignment, read only): `overflowRank: 0.2`.
- `src/toolbar/registry.test.ts` already pins `overflowOrder()` as `outline, align, colour, view, ...`.
- So the rank order asked for by owner answer 2026-12-02 (25) is already in place. No rank was changed; a lower value would change nothing.

## Why Alignment still folds at 1600 px (inferred from the fit code, confirmed by the failing run)
- `src/Writer.tsx` `fitToolbar` (around lines 1010-1030, shared file, not registered to T469) hides the first k groups of `OVERFLOW_ORDER` and keeps the rest visible. The visible set is always a suffix of that order.
- So Alignment can stay on the bar while Headings folds only if the bar fits with Headings alone folded (k = 1). The run shows it does not: at 1600 px with the sidebar pinned the error context has no Alignment buttons, no Headings button on the bar, and Text colour and Page view still on the bar. The fit therefore needed k = 2.
- Rank cannot fix this. The owner's outcome (Headings folded, Alignment visible at 1600) needs one of: the bar fitting with Headings folded (width, or the Headings or More button widths), or a different fold rule in `fitToolbar` (not a strict suffix). Both are outside the registered paths and the choice is not made by the plan. Asking the coordinator.

## Fail-first output (before any source change)
Run: `scripts/test-slot.sh "T469 MY25c" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/my-toolbar-more.spec.ts --trace off --output node_modules/.cache/personal-word-beta/T469-out'` (slot 2, log `node_modules/.cache/personal-word-beta/T469-fail.log`)

```
  ✓  1 ... Reduce Motion on > clicking three More-menu buttons works
  ✓  2 ... Reduce Motion on > pressing Enter on three More-menu buttons works
  ✓  3 ... Reduce Motion on > a Page setup panel row and a bar dropdown still work
  ✓  4 ... Reduce Motion off > clicking three More-menu buttons works
  ✓  5 ... Reduce Motion off > pressing Enter on three More-menu buttons works
  ✓  6 ... Reduce Motion off > a Page setup panel row and a bar dropdown still work
  ✘  7 ... Headings folds before Alignment (T469) > at 1600 px Alignment stays on the bar and Headings is inside More formatting
  ✓  8 ... Headings folds before Alignment (T469) > where everything fits, Alignment and Headings are both on the bar
  1 failed
  7 passed (37.3s)
Error: expect(locator).toBeVisible() failed
Locator: locator('.format-bar').getByRole('button', { name: 'Align left', exact: true })
Expected: visible
Error: element(s) not found
> 93 |     await expect(bar.getByRole("button", { name: "Align left", exact: true })).toBeVisible();
```

Test 8 (2400 px) passes already. Test 7 fails at its first assertion, so the Headings-in-More check and the screenshots were not reached.

## Changes made
- `tests/my-toolbar-more.spec.ts`: added `import { mkdirSync } from "node:fs"` and `import { join } from "node:path"`; appended describe "Headings folds before Alignment (T469)" with two tests (1600 px with the sidebar pinned via the `folio.workspace.sidebar` init script; 2400 px where everything fits). The 1600 test also saves light and dark screenshots to `node_modules/.cache/personal-word-beta/T469-shots/` (not reached in the failing run). The existing 1280 px tests are unchanged.
- `src/toolbar/groups/outline.tsx`: not changed (rank already correct).

## Plan differences
- The plan (and owner answer 25) assumes Headings currently folds after Alignment. In this code it already folds first (0.1 vs 0.2). The problem is the width fit, not the rank.

## Not done yet
- `npx tsc -b`: started, but the first run was slow under load and was stopped; not re-run.
- Other specs that mention Headings or More formatting (grep list in the brief) not run.
- Screenshots not produced.
- Pending the coordinator's decision on the fit fix.

## Opus ruling (Decision 18), 2026-12-02 -- agent-adc4
Measured (scratch spec node_modules/.cache/personal-word-beta/T469-review/measure.spec.mjs, preview build, Chromium, sidebar 270 px pinned, 2 px steps; log measure.log there). Bar room = window width - 318 px; gap 0.
Group widths: Undo 56, zoom 83, style 113, font 133, size 103, marks 121, Text colour 37, Alignment 121, link 37, insert 65, lists 93, indent 65, spacing 37, Page view 37, Headings 37, aids 65, setup 37, right 56; More 37. Whole bar 1296.
- The worker is right: rank is already Headings 0.1 < Alignment 0.2; fitToolbar (src/Writer.tsx:1017-1030) folds a prefix of that order.
- Folding Headings alone never helps: More (37) takes Headings' place (37), so the bar still needs 1296. At 1600 the room is 1282: 14 px short. Headings-folded-with-Alignment-shown happens at NO width; from 1614 px everything fits (no More); 1494-1612 px both Headings and Alignment fold.
- Before Headings (T372) the bar needed 1259: everything fit from 1577 px, so at 1600 nothing was folded and Alignment showed.
- Headings folded + Alignment shown at 1600 is impossible without folding something else too (1296 > 1282). Folding Headings + Text colour (both 37) gives 1259: fits from 1577 px.
Options: (A) rank Text colour before Alignment (src/toolbar/groups/colour.tsx 0.4 -> e.g. 0.15; registry.test.ts pin updated): at 1577-1613 px Alignment and Page view show, Headings and Text colour in More; 1456-1576 px Alignment folds instead of Text colour (reverses answer 9 there); 1440 unchanged. (B) Headings hidden from the toolbar by default (src/settings/defs/toolbar.ts default ["outline"]): bar is exactly pre-T372, all fits from 1577; Headings only via Customise toolbar. (C) Leave as is: true wish unreachable; all shown from 1614 px. (D) fit-rule change in src/Writer.tsx (held by T397): cannot reach the wish either, since the space is not there. None need Writer.tsx except D.
Chromium widths; native WebKit may differ by a few px. The worker's 1600 test asserts an impossible state and must be rewritten after the owner chooses.

## Wave 2 worker pass (agent-442c, 2026-12-02), spec = team/DECISIONS.md "Owner answer 2026-12-02 (26)"
Spec: Text colour (src/toolbar/groups/colour.tsx) folds before Alignment; new order Headings, Text colour, Alignment, Page view, then the older groups. The only source change is colour.tsx overflowRank 0.4 -> 0.15. outline.tsx, Writer.tsx and core.ts are untouched.

### Done
- `src/toolbar/registry.test.ts`: pinned overflow order now outline, colour, align, view, ... The test name now says "colour, align". Vitest output, FAILS before the fix:
  `AssertionError: expected [ 'outline', 'align', 'colour', ...(13) ] to deeply equal [ 'outline', 'colour', 'align', ...(13) ]`
  Tests 1 failed | 3 passed (4), in `src/toolbar/registry.test.ts > toolbar groups > move into More least important first`.
- `tests/my-toolbar-more.spec.ts`: the 1600 px test is rewritten. At 1600x900 with the sidebar pinned it asserts: "Align left" and "Page view" are on `.format-bar`; "Headings" and "Text colour and highlight" are not on the bar and are inside the "More formatting" dialog. Light and dark screenshots are still saved to node_modules/.cache/personal-word-beta/T469-shots/. The 2400 px test and the 1280 px tests are unchanged.

### Not done (stopped here)
- The e2e fail-first run for the rewritten 1600 test did NOT run. Log: `node_modules/.cache/personal-word-beta/T469-fail-first.log`. The slot-2 build failed before any test ran:
  `src/research/ResearchPanel.tsx (24:9): "FolderSources" is not exported by "src/research/folderSources.ts"`.
  Cause: `src/research/FolderSources.tsx` and `src/research/folderSources.ts` both exist (the names differ only by case). This is another task's in-progress edit, not in T469's paths. A probe build at 20:40 still failed (3m 15s). Coordinator is messaged (msg #1735).
- Step 3 (colour.tsx overflowRank 0.4 -> 0.15) NOT made. It is deliberately left until the failing e2e run is shown.
- `npx tsc -b`: errors only in src/research (FolderSources casing and ResearchPanel.tsx:548 implicit any). None in T469 files.
- Other specs to run after the change (grep list from the brief): accessibility, alignment, assets, editor-toolbar, features, footnotes, hs10-repairs, hs11-font-focus, hs2-spacing, hs3-checkbox, hs8-page-numbers, layout-gallery, layout-invariants, markdown-roundtrip, motion-u6, my-defects-ruler, my-duplicate, my-focus, my-format, my-headings, my-images, my-page-setup, my-pageview-action, my-tables, my-toolbar, my-toolbar-more, my-undo, page-break, pages, performance, ruler, sb-page-header, sb-table-menu-flip, shortcuts, split-view, t251-marker-image, tables-context, w9-prose-menu, w9-side-ruler, writing-aids. This list is from `grep -l "Text colour\|Headings\|More formatting\|Align"`. Not yet run.

### Plan differences
- None new. The earlier worker's finding still holds: Headings already has rank 0.1, before Alignment at 0.2. The Opus ruling above (Options A-D) is the basis of the owner's answer (26).

## Wave 2 worker pass 3 (agent-547f, 2026-12-02), spec = "Owner answer 2026-12-02 (26)"
Fail-first (before the change), log node_modules/.cache/personal-word-beta/T469-ff.log, slot 1, 8 tests, 7 passed, 1 failed:
```
  ✘  7 tests/my-toolbar-more.spec.ts:89:3 › Headings folds before Alignment (T469) › at 1600 px Alignment and Page view stay on the bar and Headings and Text colour are inside More formatting (7.1s)
  Error: expect(locator).toBeVisible() failed
  Locator: locator('.format-bar').getByRole('button', { name: 'Align left', exact: true })
  Error: element(s) not found
  > 93 |     await expect(bar.getByRole("button", { name: "Align left", exact: true })).toBeVisible();
  7 passed (41.7s)
```
Change: src/toolbar/groups/colour.tsx overflowRank 0.4 -> 0.15 (only change).

## Wave 2 pass 4 (agent-5697, 2026-12-02): finished
State found: colour.tsx overflowRank already 0.15; registry.test.ts pins outline, colour, align, view; my-toolbar-more 1600 test present; fail-first already recorded above (T469-ff.log). Last worker had no final run.
- `npx vitest run src/toolbar`: 2 files, 7 tests passed.
- Slot run (log T469-final.log, out T469-out4): my-toolbar-more.spec.ts + my-headings.spec.ts: 17 passed, 1 failed.
- Earlier wider run after the change (T469-pass.log, 330 passed, 9 failed). Not caused by T469 (baseline T469-base.log fails layout-invariants:218 and markdown-roundtrip:322 without it; performance.spec:175 passes alone, T469-perf.log, 1 passed).
- Caused by the new fold order (stale expectations, NOT edited, other tasks' specs):
  - tests/my-headings.spec.ts:130-140 (width 1600, sidebar pinned): expects only Alignment buttons may fold; now "Text colour and highlight" folds (and Headings). Needs updating to the owner answer (26) order.
  - tests/my-format.spec.ts:56, :88, :126 (width 1600, test.use line 6): clicks "Text colour and highlight" on the bar; it is now inside More formatting. Failing tests: lines 52 (light, dark), 82 (light, dark), 122. Needs to open More formatting first (or run at a wider width).
- Screenshots (light and dark, 1600 and 1500 px): node_modules/.cache/personal-word-beta/T469-shots/toolbar-{1600,1500}-{light,dark}.png. Looked at: Alignment, Page view and the More button on the bar; Headings and Text colour not on the bar.
- `npx tsc -b`: no output (clean).
Registered paths: colour.tsx, registry.test.ts, tests/my-toolbar-more.spec.ts, this notes file: uncommitted edits; outline.tsx: clean.

## Opus review, 2026-12-02 (agent-2af2): APPROVED
Spec: DECISIONS "Owner answer 2026-12-02 (26)". `git diff 61b1c1f -- src/toolbar`: T469's only source change is colour.tsx overflowRank 0.4 -> 0.15 (the aids.tsx hunk in that diff is T404 MY53's ProsePanel, not this task). outline.tsx, core.ts, Writer.tsx untouched. registry.test.ts pins outline, colour, align, view, then the older groups unchanged: matches (26). Fail-first shown (registry vitest output above; e2e T469-ff.log, Align left missing at 1600).
Checks: `npx tsc -b` clean; `npx vitest run src/toolbar` 7 passed; slot run (log node_modules/.cache/personal-word-beta/T469-T474-review.log) my-toolbar-more, my-headings, my-format, writing-aids, editor-toolbar: 56 passed. The 1440 and 1280 px expectations (my-headings loop, my-toolbar-more) are not edited and pass.
Screenshots looked at (all four): 1600 light/dark: Alignment and Page view on the bar, More holds Text colour and Headings. 1500 light/dark: Alignment also in More, Page view still on the bar: Headings, Text colour, Alignment folded, as the decided order says.
Notes (not blocking): (1) tests/my-toolbar-more.spec.ts:74-75 comment still cites answer (25) and "Headings folds into More formatting before Alignment"; the describe title "Headings folds before Alignment (T469)" is also stale; should cite (26) "Headings and Text colour fold before Alignment". (2) The same test writes screenshots on every run, not only under MY_SHOTS, and the 1600 light shot catches the More menu mid-close. Tidy both in a later tests-only pass.
