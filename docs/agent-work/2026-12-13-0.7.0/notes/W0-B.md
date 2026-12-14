# W0-B notes -- baseline, before-pictures, counts (worker w0-sonnet-a)

## What changed
Created `docs/agent-work/2026-12-13-0.7.0/BASELINE.md`, `tests/helpers/baselineMeasures.ts` (`countTabStops`, `formatBarContentWidth`), `tests/w07-baseline.spec.ts`, and `baseline/shots/` (72 PNG, `measures.json`, `manifest.json`). No product code changed (`git status --short src/` prints nothing of mine). Logs: `node_modules/.cache/personal-word-beta/v7/W0-B-logs/`.

## Differences between card and code (Decision 9)
- Card says "scratchpad folder" for CARGO: coordinator moved it to the W0-B-logs folder; done.
- The spec is one test that loops 72 contexts (not 72 tests): the card's manifest.json/measures.json go through `testInfo.outputPath`, which is per test, so a single test is the only way to write one manifest. A picture that cannot be taken is recorded `"status": "failed"` and then fails the test; all 72 are `taken`. The case takes 3.3 to 4.6 min (timeout set to 45 min inside the test).
- "Research open and pinned": the card does not say what is pinned. I read it as the sidebar pinned (the only pin in the app; it is the default state, the scene clicks "Pin sidebar" if needed) with the Research aside open. Coordinator: tell me if something else was meant.
- "scrolled to its foot": the Research aside (`aside.research-aside`) is the scroller; the spec scrolls every scrolling part to its foot twice after the form has grown.
- `find-replace`: which match is current depends on where the caret was (first run showed "4 of 4", another "1 of 4"), so the scene steps to "1 of 4" before the picture.
- research-source briefly showed the "Selected sources added." notice; the scene waits until it is gone.
- "Fixture id/version" in the manifest: no stored fixture ids exist, so `fixture` names the surface/scene and `fixtureVersion` is the commit.
- Interpretation of "(setPageView from tests/pages-helpers.ts)": measured Page then Continuous after the 2560 picture, which does not change the picture already taken.

## Fail-first
n/a (a measurement). The spec was seen to fail while being written: first run failed on the find-replace scene (7 of 72 pictures, "expected 1 of 4"), the second on "Received 4 of 4", both fixed; the third and fourth runs passed. SKIPPED run: 1 skipped, exit 0.

## Specs found
None edited.

## Check output (Decision 18; `plancheck.py --checks W0-B`)
1. TSC `npx tsc -b`: exit 0, no output.
2. E2E{W07_BASELINE=1} (exact command):
```

  ✓  1 tests/w07-baseline.spec.ts:295:3 › W0-B baseline › the 72 before-pictures, the manifest and the counts (3.3m)

  1 passed (3.3m)
test-slot: 03:12:50 slot 2 released (W0-B) status=0
```
Executed 1 case (skipped 0); the case builds all 72 pictures and writes manifest.json (72 entries, all taken) and measures.json. New case title: "W0-B baseline > the 72 before-pictures, the manifest and the counts" (a new spec: at least 1 test: met).
3. SKIPPED (exact command):
```

  -  1 tests/w07-baseline.spec.ts:295:3 › W0-B baseline › the 72 before-pictures, the manifest and the counts

  1 skipped
test-slot: 03:13:12 slot 2 released (W0-B) status=0
```
Other card rows (from BASELINE.md): UNIT 308 files / 4063 passed, 3 expected fail, 1 skipped; BUDGET 3 passed; GUARDS 33 passed; RATCHET 2 passed; PINNED 12 passed and clean snapshots; CARGO 276 passed, 0 failed, 2 ignored; full E2E 1627 passed, 4 failed (all pass alone), 201 skipped, 45.3 min.

## Picture list
72 pictures in `baseline/shots/` (names, sizes and schemes listed in BASELINE.md). Reviewed by eye: research-source (1240 light/dark), pdf-beside (1240 light), settings-writing (850 dark), find-replace (850 light), split-view (850 light). The 72 from a second run are byte-identical to the stored ones.

## Tab stops and bar width
Project window 67 at 1240 x 840 and 76 at 2560 x 1415; Projects page 20 at both. Formatting bar content width 1260 px at 2560 x 1415 in both Page and Continuous view, hasMore false.

## Mac-only check
- Chromium numbers are not the Mac app: the tab stop counts, bar width and every picture must be taken again in the built app by hand (WebKit/native may count Tab stops differently, notably `summary`, `iframe` and scrollable regions).
- Hand check: open the app at about 2560 x 1415, press Tab through the Projects page and a project window and compare the counts.

## Document lines
None (no document change belongs to this card).

## Repair (T798, w0-opus-repair-a, 2026-12-14)
Repairs exactly the seven items of w0-rev-a's rejection. `git status --short src/` printed nothing before and after. No full suite, CARGO or `npm test` re-run. Logs: `node_modules/.cache/personal-word-beta/v7/W0-B-logs/repair-*`.

1. `setupOf` (`tests/w07-baseline.spec.ts`): the broad localStorage copy (`savedPreferences`) is gone. Setup now has `savedWidthsAndShares`, read by name: `sidebar` = `{ width, pinned, floating }` from `folio.workspace.sidebar` (or null), `researchPanelWidth` = `personal-word.asidePanelWidth` parsed (null when not saved), `splits` = for each `personal-word.split.<id>` key `{ kinds, focused, ratios }` (pane kinds only, no project, entry or source ids), sorted. Two consecutive E2E{W07_BASELINE=1} runs; the first run's output was copied to `W0-B-logs/repair-run1/` before the second began. Comparison (`W0-B-logs/repair-compare.txt`):
```
records run1/run2: 72 72 same keys: True
setup identical: 72/72 differ: []
activeElement identical: 72/72
observations identical: 72/72 differ: []
research-source focus: ['input{label: Year}']
measures identical: True
run2 PNGs: 72
PNGs run1 vs run2 differing: []
PNGs run2 vs current control differing: 0 []
measures run2 vs control identical: True
cmp: 72 PNGs compared, 0 differ
```
   The comparison (re-runnable from the project folder):
```
cd node_modules/.cache/personal-word-beta/v7 && python3 -c 'import json; a=json.load(open("W0-B-logs/repair-run1/manifest.json")); b=json.load(open("W0-B-logs/repair-run2/manifest.json")); s=lambda r,k: json.dumps(r[k]["setup"],sort_keys=True); print(sorted(a)==sorted(b), sum(s(a,k)==s(b,k) for k in a), "of", len(a))'
```
   Samples: split-view `splits: [{kinds: [entry, entry], focused: 1, ratios: [0.5]}]`; pdf-beside `[{kinds: [entry, pdf], focused: 0, ratios: [0.5]}]`; every record `sidebar: {width: 270, pinned: true, floating: false}`, `researchPanelWidth: null`.
2. `observationsOf`: `activeElement` goes through a new `describeFocus`: when the element has no `aria-label`, it adds its label text (`labels[0]`, else `aria-labelledby`), else `name`, else `id`. research-source now reads `input{label: Year}` (all six records). Scroller descriptions are unchanged.
3. The unused `editor` const is removed.
4. BASELINE.md Known failures: `markdown-roundtrip.spec.ts:196` is recorded as not a time budget and not on the 0.6.0 busy-Mac list (checked: drop-target:123 and performance are on the list in BATCH-FACTS.md; rp-tables:559 (i) appears only in COORDINATOR-LOG.md, worded so), with its symptom from `full.log` (the first paragraph split as `" and more t"` / `"ext."`), the inferred cause (table inserted where the click left the caret before End took effect: the 0.6.0 follow-up 3 class), and the rule that it counts as the same flake only with that split and a pass alone. Each row names its pass-alone log (`alone1.log` drop-target, `alone2.log` markdown-roundtrip, `alone3.log` performance, `alone4.log` rp-tables).
5. BASELINE.md: new appendix "Skipped case titles": the 201 skipped titles by spec file, generated from the `-` lines of `W0-B-logs/full.log` (ANSI stripped); the script asserted 201 in all and each file's count equal to the per-file list already in BASELINE.md before writing. The w07-baseline entry notes its line moved from 295 to 325 (same title). No file has the same title twice (checked).
6. BASELINE.md Pictures: "not noise" now holds on the same day only; the 12 `projects-*` pictures (and any picture showing a date) carry the capture date (Dec 14, 2026) and will differ on another day.
7. Re-ran E2E{W07_BASELINE=1} twice and SKIPPED; `cmp` of the 72 new PNGs against the control before copying: 0 differ (measures.json identical too). Then `cp` of the 72 PNGs, `measures.json` and `manifest.json` from the second run into `baseline/shots/` (74 files there).

### Tests are not type-checked by TSC: isolated check
`npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/w07-baseline.spec.ts tests/helpers/baselineMeasures.ts`
```
tests/helpers/galleryStates.ts(17,72): error TS2367: This comparison appears to be unintentional because the types '"finished" | "idle" | "paused"' and '"pending"' have no overlap.
tests/layout-helpers.ts(14,72): error TS2367: This comparison appears to be unintentional because the types '"finished" | "idle" | "paused"' and '"pending"' have no overlap.
```
Only the two known base-tree errors; none in this card's files (the `editor` error is gone).

### Check output after the repair (`plancheck.py --checks W0-B`)
1. TSC `npx tsc -b`: exit 0, no output.
2. E2E{W07_BASELINE=1} (exact command; second run, `W0-B-logs/repair-run2.log`; the first run, `repair-run1.log`, ended the same way at 3.2m):
```
Running 1 test using 1 worker

  ✓  1 tests/w07-baseline.spec.ts:325:3 › W0-B baseline › the 72 before-pictures, the manifest and the counts (3.2m)

  1 passed (3.3m)
test-slot: 03:33:19 slot 2 released (W0-B) status=0
```
   Executed 1, skipped 0 (BASELINE.md allows 1 skip for this file only without the switch). Case title unchanged.
3. SKIPPED (exact command; `W0-B-logs/repair-skip.log`):
```
Running 1 test using 1 worker

  -  1 tests/w07-baseline.spec.ts:325:3 › W0-B baseline › the 72 before-pictures, the manifest and the counts

  1 skipped
test-slot: 03:34:02 slot 2 released (W0-B) status=0
```
   Exit 0.

For the reviewer or coordinator to rule (not changed, outside the seven items): `setupOf` still stores `appearance.dataset` as a copy of every `data-*` attribute on `<html>`; a later card that adds one would make all 72 setups differ, the same kind of risk as item 1's additive keys.

Mac-only check: unchanged (above). Document lines: none.
