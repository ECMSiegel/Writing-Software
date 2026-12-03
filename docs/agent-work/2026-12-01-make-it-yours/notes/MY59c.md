# MY59c -- third pane refused by pane width (T496)

Change: src/split.ts MIN_PANE_WIDTH = 420 replaces THIRD_PANE_MIN_WIDTH; thirdPaneFits(split, containerWidth) uses the shares withExtraPane gives.
src/App.tsx refuseThirdPane measures `.split-panes` (getBoundingClientRect().width), notice "A third pane needs at least 420 px for each pane."
Open-time check only. Dividers take net 0 px (7px with -4/-3 margins), so pane width = share x container.

Fail-first: unit tests against a doctored thirdPaneFits (old 1100 rule): 2 failed | 46 passed. Spec against a build with the old window-width check
doctored back in (restored at once): "refused when any pane would be under 420 px" failed (notice not visible); the unpinned 1440 test passed on both.
After: vitest src/split.test.ts 47 passed.

Specs fixed (1800 viewport where they open a third pane): tests/my-third-pane.spec.ts (beforeEach 1800; new refused/boundary 1259 vs 1260 container test;
unpinned-sidebar 1440 allows test; shots at 1800 and 1600), tests/split-view.spec.ts (open beside fragment test), tests/w9-open-beside.spec.ts, tests/readme-gallery.spec.ts G14.
Run 1 (slot 1): my-third-pane, split-view, w9-open-beside, research-pdf, sidebar-context-menu, hover-emphasis, alignment, sidebar-selection, scrollspy: 127 passed, 4 skipped, 1 failed
(sidebar-selection W7 Plain subpixel transform 0.998 vs 1, unrelated; passed alone on rerun, 4/4).
G14: G00+G14 with README_SHOTS=1, 2 passed; docs/evidence/readme/gallery/14-split-*.png rewritten (4 files, 1800 x 1000).
Shots: node_modules/.cache/personal-word-beta/T496-shots/ (refused-1440, three-panes-1800/1600 light/dark).
tsc -b: no errors in my files.
Plan differences: also registered tests/split-view.spec.ts and tests/w9-open-beside.spec.ts (both open a third pane).

## Opus review, 2026-12-03 (agent-8fc4)

REJECT. The split.ts helper, unit tests, divider math (flex 0 0 7px, margins -4/-3 = net 0, checked in src/styles.css:894-896), unequal shares, boundary 1259/1260, unpinned 1440, G14 re-shoot (light+dark, 1800) and the stored-split path (enter/loadSplit untouched) are right. But the measurement in src/App.tsx:812-813 is wrong in two places the spec run never reaches; both confirmed in a browser run (reviewer scratch spec /private/tmp/claude-502/s/448930500206/scratchpad/t496/t496-review.spec.ts, preview build, slot 2):
1. Fails open when .split-panes is not on screen (Settings, Bibliography, Comments, Read: App.tsx ~3128-3166 render instead of the editor area). Run: two panes at 1800, open Comments, window 1000, Cmd+click a third row -> THREE panes of 243 px each, no notice. The old window-width rule refused this. `container === undefined` must not mean "fits".
2. Over-refuses when the Research (or Fragments) aside is open: .research-aside is a flex sibling (styles.css:1901, width asideWidth) that narrows .split-panes, but openPdfBeside/selectEntry then set the destination to manuscript, which closes it. Run: pinned sidebar, 1800 window, two panes, Research -> source -> Open beside on its PDF: container measured 1137 (1530 without the aside) -> refused with the notice, the PDF does not open. The old rule allowed this, so the main way to open a PDF as a third pane regressed.
Fix both by measuring the width the panes will have after the open, sidebar excluded: e.g. main.workspace (workspaceRef, present in every view; at 1800 pinned it should equal the 1530 .split-panes width with no aside; check nothing else that stays open sits beside the panes inside it), or .split-panes width plus the open aside's width with a fallback when .split-panes is absent. Keep thirdPaneFits as it is.
3. Add both cases to tests/my-third-pane.spec.ts (refused from Comments or Read at a narrow window; PDF opened beside from the Research aside at 1800 with the sidebar pinned opens three panes), each shown failing on the current code first.
Rulings: registering tests/split-view.spec.ts and tests/w9-open-beside.spec.ts accepted (their viewport-only changes are fine).
Notes (not blocking): README.md:17 still says "a window at least 1,100 px wide" -> T500. Gallery 14 two-pane PNGs are 2880x1800, three-pane 3600x2000 (different window sizes): T500 to check the README embed. Stored three-pane split at a narrow window is untested (code path fine). The sidebar-selection W7 hover-scale flake (passed 4/4 alone) is unrelated and noted only. In refused-1440.png the notice sits over the right pane's word count (existing notice placement, not this task).

## Repair 1 (agent-57cd, 2026-12-03)

Change, src/App.tsx refuseThirdPane only (thirdPaneFits and src/split.ts unchanged): the container is now
`(.research-aside right edge, else workspace right edge) - main.workspace left edge`, falling back to window.innerWidth
if the workspace is not mounted. `container === undefined` no longer means "fits".
- Defect 1: main.workspace (workspaceRef) is mounted in every project view, so Comments, Settings, Bibliography and Read
  are measured too (the sidebar is a sibling outside it).
- Defect 2: the Research and Fragment library asides (both class `research-aside`) and their resizer are flex siblings
  AFTER main.workspace, so counting up to the aside's right edge adds aside + resizer back.
Which asides really close on open (checked, not assumed): only two callers reach refuseThirdPane: openPdfBeside
(setDestination("manuscript")) and selectEntry(id, true) (setDestination "manuscript" or "fragment-editor"). Both asides
render only while destination is "fragments" or "research" (App.tsx `{destination === "fragments" && <aside ...>}`,
`{destination === "research" && !showCard && <aside ...>}`), so every accepted open closes either aside. goToFootnote
("Research stays open") uses openEntry, never beside; FragmentLibrary onOpen uses openEntry too. The citation card is
absolute-positioned and shows only with no split, so it never sits beside panes. Inside main.workspace nothing sits beside
the panes (.workspace column; .editor-area and .split-panes have no padding): the boundary test still gives 1259 refused /
1260 allowed, so the workspace measure equals .split-panes with no aside.

Tests added to tests/my-third-pane.spec.ts:
- "from Comments at a 1000 px window a third pane is refused; the two panes stay"
- "at 1800 px with the sidebar pinned, a PDF opened beside from the Research aside makes a third pane"
Fail-first on the unrepaired code (node_modules/.cache/personal-word-beta/T496-repair-failfirst.log): 2 failed
(Comments: notice not found; PDF: `.split-pane` expected 3, received 2).
After: slot run of my-third-pane, split-view, w9-open-beside, research-pdf: 41 passed, 4 skipped (shots, MY_SHOTS unset),
0 failed (log node_modules/.cache/personal-word-beta/T496-repair-run.log). Measured: container 1530 before, 1137 with the
Research aside open, 1530 after; panes 510, 510, 510.
vitest src/split.test.ts: 47 passed. npx tsc -b: no errors (exit 0).
No visible change beyond the refusal now applying in these two cases, so no new screenshots.

## Opus review of Repair 1, 2026-12-03

APPROVE. Repair diff vs wave4b-base: only refuseThirdPane (src/App.tsx:807-820) and the two new tests in tests/my-third-pane.spec.ts. Checked:
1. main.workspace excludes the sidebar in every mode. Pinned: workspace starts at the sidebar's right edge. Floating: with two panes or more, documentEdges returns null when ctx.split (src/components/floating.ts:114), so the sidebar docks. Browser check at 1440: the shell was `is-pinned` with position relative, workspace 270-1440 = 1170 = .split-panes, third pane refused; at 1800 three panes of 510. Unpinned/overlay: the shell is absolute, so the workspace is the whole window, which is right because after the open the panes span the window too (Comments at 1440: ws 0-1440, three panes allowed). Read: ws 270-1800 = 1530; refused at 1000, opens at 1800 (scratch case D). Comments: refused at 1000 (the worker's spec plus scratch A: notice shown, nothing opened).
2. Asides: the Research and Fragment asides plus their resizer are counted through the .research-aside right edge. The citation card needs `!split` (App.tsx:2533), so it never shows with two panes. The Versions aside (`aside.versions`, 290 px, a flex sibling after the research aside) stays open after a beside-open, so it is rightly left out, both alone and together with the research aside.
3. The window.innerWidth fallback can't be reached: both callers (sidebar onOpenBeside at App.tsx:2983 and the Research panel's onOpenPdf at App.tsx:3687) render in the same fragment as main.workspace.
4. Confirmed that every accepted open closes the aside. openPdfBeside sets destination "manuscript"; selectEntry(id, true) sets "manuscript" or "fragment-editor". The asides render only for "fragments" or "research". The worker's PDF test asserts .research-aside count 0 after the open.
5. Scratch spec /private/tmp/claude-502/s/448930500206/scratchpad/t496/r1/t496-r1.spec.ts (slot 2), all on the repaired build. B: before 1530, with the aside 1137, after 1530, 3 panes, no notice. C, D and E pass. A refused correctly; its old `count 2` assertion was a scratch flaw (Comments renders no .split-pane). tests/my-third-pane.spec.ts: 11 passed, 4 skipped (shots). The fail-first log shows both new tests failing on the unrepaired code. vitest src/split.test.ts: 47 passed. npx tsc -b: exit 0.
Notes (not blocking): during the 16 px research-aside entrance slide (src/research/asideMotion.ts, about 200 ms) the measure can over-count by up to 16 px. The README.md:17 "1,100 px" line and the gallery 14 sizes stay with T500, as the first review said.
