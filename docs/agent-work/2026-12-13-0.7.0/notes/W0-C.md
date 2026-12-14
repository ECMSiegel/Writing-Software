# W0-C notes -- the combined scenes' before-pictures (worker w0-sonnet-b, T799)

## What changed
Created `tests/w07-scenes.spec.ts` (one case, 50 pictures, 50 manifest entries), `baseline/scenes/` (50 PNG + `manifest.json`, copied with `cp`), and the section "Combined scenes" in `BASELINE.md` (nothing else in it changed). No product code: `git status --short src/` printed nothing before and after. Logs: `node_modules/.cache/personal-word-beta/v7/W0-C-logs/` (evidence, all after the last spec edit: `repair-runG.log`, `repair-runH.log`, `repair-skipped.log`, `repair-tsc-tests.log`, folders `runG/`, `runH/`; the older files in that folder pre-date the repair and are not evidence, except `runF/`, the first control that the repair compares against).

## Form
Copied from `tests/w07-baseline.spec.ts`: `ready`, `setupOf` (only id-free saved widths and shares), `observationsOf` (focus described with its field name), every picture in its own browser context, reduced motion, one case that loops, `manifest.json` through `testInfo.outputPath`. Added: every wait is bounded (`page.setDefaultTimeout(20_000)` per picture), because `waitForFunction` has no limit of its own (my first run hung in the table scene for 45 minutes until I stopped it; w0-rev-a saw the same). Also a `Missing` error: the only way an entry says `"taken": false` (reason recorded, case still passes, no `test.skip`); nothing needed it: all 50 were taken. Any other exception is recorded `failed` and fails the case. (The `W07_ONLY` development switch was removed in the repair: one switch, `W07_BASELINE`, and the 50-entry check always runs.) Each scene returns its inputs (into `setup`) apart from what it measured (into `observations.scene`); see Repair.

## Borrowed from (Decision: never import a spec from a spec; copied or imported only from `tests/helpers/` and `layout-helpers`/`pages-helpers`)
| Scene | Borrowed from |
|---|---|
| all | `openProjectWithEntry` (`tests/layout-helpers.ts`), `settle` and `SURFACES` (`tests/helpers/galleryStates.ts`; `cs8-night-new-project` runs its `new-project-menu`), `setPageView` (`tests/pages-helpers.ts`), `openSettings`/`closeSettings` (`tests/helpers/settings.ts`) |
| CS-1 | `tests/floating.spec.ts` (`seedFloating`: `folio.workspace.sidebar` `{floating}`; the mocked Crossref DOI; floating Research opens the one-citation card), `tests/my-images.spec.ts` (`png()`, `insertImage`), `tests/my-find.spec.ts` (Cmd+F) |
| CS-2 | `tests/my-research.spec.ts` (keys "Resize side panel" to 260), `tests/fp-research-rail.spec.ts` (`importSources`), `tests/ch-source-form-a.spec.ts` (Source type, Journal article), `tests/my-defaults.spec.ts` + `src/fonts/migrateInterfaceFont.ts` (stored Futura needs the marker `personal-word.migrated.systemFont`) |
| CS-3 | `tests/my-third-pane.spec.ts` (`addSection`, Ctrl-click a row beside), `tests/split-view.spec.ts` (the "Resize split view" divider) |
| CS-4 | `tests/my-undo.spec.ts` (a section delete shows the Undo notice), `tests/my-tables.spec.ts`/galleryStates (Insert table), `more-formatting-narrow`, `tests/my-images.spec.ts` (the description field), `tests/my-footer-order.spec.ts` (Settings > Writing footer items) |
| CS-5 | `tests/ob-outline.spec.ts` (seeds projects with `text` in browser preview storage), `tests/my-multiselect-projects.spec.ts` (Cmd-click rows), `tests/projects-screen.spec.ts` (search box) |
| CS-6 | `tests/ap-references.spec.ts` (template create, Cite here, Insert footnote at cursor), `tests/my-read-contents.spec.ts` (Read manuscript) |
| CS-7 | `tests/my-settings-tabs.spec.ts` (Search settings), `tests/shortcuts.spec.ts` (Focus mode, Cmd+C is refused) |
| CS-8 | `tests/my-looks.spec.ts` (stored `look.id`), `tests/appearance.spec.ts` (stored Color palette) |

## Differences between card and code (Decision 9) and choices I made
1. CS-1 "Research open with a source open": with Floating on and room in the right margin, the Research heading opens the one-citation card, not the panel (`tests/floating.spec.ts`, C5). So the floating picture shows the card at its preview stage (mocked Crossref DOI 10.1234/example: Narrative Structure in Practice), and the ordinary picture shows the Research aside with the same found source under review (same DOI, same mock). Both have the image section ("figure.png", description "Two colours"), Page view on, Find open with "picture" (1 of 1). Floating really applied: the manifest records `floatingActive` (true for one, false for the other).
2. CS-2: "dragged or keyed" -> keyed (ArrowRight until `aria-valuenow` is 260; recorded). Six sources = five imported plus the open manual one ("Interior Chinatown", Journal article, two authors, journal name 70 characters, recorded as `journalNameLength`). Futura set by stored font + marker; the manifest `interfaceFont` shows Futura for the Futura scene only (my first run had it as System: the migration turned it back; seen and fixed).
3. CS-3: the three writers are made at 2560 x 1415, then the window is resized to 1240 x 840: all three persist, each 323 px wide (below the 420 px a new third pane needs, but existing panes are not dropped). The unequal pair is keyed on the divider to 70% (`dividerPercent: 70`).
4. CS-4 `cs4-table-notice-more`: the Insert table button is folded into More at 850 px, so the scene uses More twice (insert, close, delete a section, click a cell, open More again); the picture shows the open More menu, the Undo notice and the table. `cs4-wrapped-footer`: fixed inputs: Futura, Page view, 1,250 words typed, footer items Page count, Word count, Character count, Reading time, Words this session, Words selected, all text selected (the Writing goal is not set). Geometry on the control: items at top 562 (five of them) and 585 (the last), `rows: 2`, footer height 39, width 580: two distinct rows, proved on the control by the manifest. The row count is recorded (never asserted, so a later card that unwraps the footer records 1) as `observations.scene.footerRows`, the item list in `observations.scene.footerGeometry`.
5. CS-5: five seeded projects (Harbor Lights, Meadow Notes, Quarry Draft, Orchard Diary, Tidal Essay) with one section of text each. Title only = "Harbor" (1 row, no text result); body only = "lantern" (0 rows, 1 text result); both = "orchard" (1 row "Orchard Diary" and a text result in "Quarry Draft"); none = "zeppelin" (0 rows, 0 results); selected = three rows Cmd-clicked.
6. CS-6: title page = template "APA 7 student paper" (its first section is a title page with content). Empties = Blank project: Opening, "Empty two", "Empty three" empty, then "Closing" with a picture, a footnote and a cited source. At 1240 x 840 Read is at its top: the picture, footnote and Bibliography are below the fold, so the picture shows the three empty sections and not the end (limit of the before-picture; the manifest lists the Read section titles).
7. CS-8 `cs8-night-new-project`: "the Start new project dialog" = the Start new project menu (the `new-project-menu` surface) on the Projects page, Night look. The looks are stored (`look.id`); `cs8-color` is the Color palette stored; each shows the editor with the sidebar and a second section.
8. Every picture is taken in light and dark (50 = 25 views x 2). Scene counts agree with the card: CS-1 4, CS-2 6, CS-3 6, CS-4 6, CS-5 10, CS-6 4, CS-7 4, CS-8 10.

Scenes not taken: 0 (the `Missing` return was never used).

## Fail-first
n/a: a measurement; no product code changes. The spec was seen to fail while being written: dev run 2: `cs1-floating-research-find` (no `.research-panel` when Floating is on: the card opens instead) and `cs4-table-notice-more` ("Insert table" not found at 850 px), both fixed; dev run 1 hung (see Form). The Futura scenes were seen reading System until the migration marker was added.

## Specs found
None edited.

## Check output (Decision 18; `plancheck.py --checks W0-C`; re-run after the repair, every log below post-dates the last spec edit at 05:05:49)
1. TSC `npx tsc -b`: `tsc -b exit 0`, no output (05:14).
   Tests are not type-checked by TSC, so also (the line from the brief) over `tests/w07-scenes.spec.ts` (`repair-tsc-tests.log`, 05:05:56): only the two errors already on the base tree, none in my file:
```
tests/helpers/galleryStates.ts(17,72): error TS2367: This comparison appears to be unintentional because the types '"finished" | "idle" | "paused"' and '"pending"' have no overlap.
tests/layout-helpers.ts(14,72): error TS2367: This comparison appears to be unintentional because the types '"finished" | "idle" | "paused"' and '"pending"' have no overlap.
```
2. E2E{W07_BASELINE=1} (exact command; `repair-runG.log`, 05:10:17, and `repair-runH.log`, 05:13:12, printed the same):
```
  ✓  1 tests/w07-scenes.spec.ts:730:3 › W0-C combined scenes › the 50 before-pictures of the combined scenes and their manifest (2.2m)
  1 passed (2.3m)
test-slot: 05:13:11 slot 2 released (W0-C) status=0
exit 0
```
   Executed 1 case (skipped 0). Case title: "W0-C combined scenes > the 50 before-pictures of the combined scenes and their manifest" (a new spec: at least 1 test: met). `manifest.json`: 50 entries, 50 `"taken": true`, 50 PNG (+ manifest = 51 files in `baseline/scenes/`).
3. SKIPPED (exact command; `repair-skipped.log`, 05:13:48):
```
  -  1 tests/w07-scenes.spec.ts:730:3 › W0-C combined scenes › the 50 before-pictures of the combined scenes and their manifest

  1 skipped
test-slot: 05:13:48 slot 2 released (W0-C) status=0
exit 0
```
4. `git status --short src/`: prints nothing (before the repair's first edit, after run H, after the skipped run). `baseline/scenes/` holds 51 files; `baseline/shots/` was not touched.

## Picture list
50 pictures in `docs/agent-work/2026-12-13-0.7.0/baseline/scenes/`, named `<scene>-<w>x<h>-<scheme>.png`; the list is in `BASELINE.md` > "Combined scenes". Sizes of Decision 8 where the card names them (2560 x 1415 for CS-1 and CS-3; 1240 x 840 and 850 x 600 elsewhere). Looked at by eye (before the repair; those 48 files are byte-identical to run F and run H; after the repair also cs8-sepia-find light): cs1-floating (light), cs4-table-notice-more (light), cs2-research-260-futura (light), cs3-three-writers 1240 (dark), cs4-wrapped-footer (light), cs5-search-both (light), cs6-read-empties (light), cs7-shortcut-refusal (dark), cs8-night-new-project (light).

## Mac-only check
Chromium pictures are not the Mac app: the same 25 scenes must be looked at again in the built app by hand (Futura, the System font, the floating card, scroll and notice timing, and the Tab/focus ring can all differ in WebKit). Hand check: open the app at about 2560 x 1415, open Research with a source and Find over a section with a picture, with Floating mode on and off, and compare with the two CS-1 pictures.

## Document lines
None.

## Repair (w0-opus-repair-b, 2026-12-14; the 7 items of w0-rev-a's rejection, nothing else)
`git status --short src/` printed nothing before the first edit and after the last run. Only `tests/w07-scenes.spec.ts`, `baseline/scenes/` (50 PNG + `manifest.json`, `cp` from run H), this file and the "Combined scenes" section of `BASELINE.md` changed. The spec before the repair is kept at `W0-C-logs/w07-scenes.spec.before-repair.ts`.
1. Setup holds inputs only. Every scene now returns `{ setup, scene }`: `setup` (spread into the record's `setup`) holds what a replay sets up, including asserted constants (`asideWidth: "260"`, `dividerRequestedPercent: 70`, `floatingRequested`, queries, `rowsPicked`, the sections made, the footer items chosen); `scene` goes under `observations.scene`: `floatingActive`, `titles`, `paneWidthsAt2560`, `paneWidthsNow`, `dividerPercent`, `footerGeometry`, `footerRows`, `rowsShown`, `textResultsShown`, `selectedRows`, `readSectionTitles`, `refusal`, `htmlStyleHasPaper`, `dataPalette`. Checked on run G's manifest: none of these keys is left at the top of any `setup`. Kept from W0-B's approved form, unchanged: `setup.appearance` (the root's dataset, class and colour scheme) and `setup.interfaceFont`, read from the page; `appearance.dataset` still carries the palette for `cs8-color`.
2. `cs4-wrapped-footer`: no assertion on the row count. Rows are counted by a real gap (items sorted by top; a new row when an item's top is more than half its height below the current row's top). The control's proof is in the manifest: `observations.scene.footerGeometry` tops `[562, 562, 562, 562, 562, 585]`, `rows: 2`, `footerRows: 2` (run G and run H).
3. Focus names: with no aria-label, label, name or id, the element's own text (first 40 characters) is added. Run G now reads: cs3 `button.entry-main.row{text: Three}`, cs8 looks `button.entry-main.row{text: Opening}`, cs5-selected `button.outline-open.emph-row{text: Quarry Draft}`, cs6 `button.group-title.selected{text: Read manuscript}`, cs7-shortcut-refusal `button{text: Cancel}`, cs8-night `button.popover-item.row{text: Blank}`. No entry reads `body`.
4. Bounds and the readiness key share one list (`SURFACE_BOXES`): W0-B's boxes plus `.citation-card`, `.popover` and `[role=region][aria-label='Search results']`. Present in run G: `.citation-card` in cs1-floating (both schemes), `.popover` in cs4-table-notice-more, cs4-image-description and cs8-night-new-project, the Search results region in cs7-settings-search.
5. `W07_ONLY` removed: one switch (`W07_BASELINE`), the 50-entry check always runs.
6. `cs8-sepia-find` searches "section" (Opening holds "The opening paragraph of the first section."), waits until the count reads `1 of 1` (polled, like W0-B's find-replace) and records `findQuery` and `findStatus` in setup. The picture shows the match coloured in the Sepia look (looked at: run G, light).
7. Two full runs after the last spec edit: G and H (logs above). Comparison (`W0-C-logs/repair-compare-G-H.txt`):
```
W0-C-logs/runG vs W0-C-logs/runH: keys equal True, 50 and 50 entries
setup identical: 50/50; observations identical: 50/50
PNGs: 50 compared, 0 differ: []
```
   Before the copy, `baseline/scenes/` was byte-identical to run F (all 50 PNG and `manifest.json`). `cmp` of run H against that control (run F), `W0-C-logs/repair-cmp-H-vs-F.txt`: only `cs8-sepia-find-1240x840-dark.png` and `cs8-sepia-find-1240x840-light.png` differ; the other 48 are byte-identical (so the larger readiness key changed no picture). The manifests differ by design (the new setup/observations split and focus text). Then `cp` of run H's 50 PNG and `manifest.json` into `baseline/scenes/` (cmp: manifest identical to run H). SKIPPED re-run (above).

Not changed, flagged for the reviewer (same kind as item 2, outside the seven items): `cs3-three-writers` asserts the pane titles equal `["Opening", "Two", "Three"]` and `cs7-shortcut-refusal` asserts the exact refusal text; a later card that renames pane titles (WS-20) or rewords the refusal (ST-5) would make FIN-4's replay fail rather than record the change. Both values are also recorded under `observations.scene`.

