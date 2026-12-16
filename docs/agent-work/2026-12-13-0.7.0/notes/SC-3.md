# SC-3 (T923) -- Trial: 200 sections, live editors and the pass numbers

Agent: `w1b-gemini-c`

## Files added
- `src/editor/sectionWindow.ts` (`LIVE_CAP = 24`, `liveSections`, `windowOverflow`)
- `src/editor/sectionWindow.test.ts` (5 unit tests)
- `src/editor/sectionScale.test.ts` (`SC_MEASURE=1`-gated headless benchmark)
- `tests/helpers/sectionScroll.ts` (`seedSections`, `watchWrites`, `writesSince`)
- `tests/sc-trial-scale.spec.ts` (`SC_MEASURE=1`-gated E2E trial)
- `docs/agent-work/2026-12-13-0.7.0/notes/SC-3.md`

## Verification
- **Fail-first**: `npm test -- src/editor/sectionWindow.test.ts` failed before `src/editor/sectionWindow.ts` existed (`Cannot find module './sectionWindow'`).
- **UNIT + SKIPPED + GUARDS**: `npm test -- src/editor/sectionWindow.test.ts src/editor/sectionScale.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`
  - `Test Files  4 passed | 1 skipped (5)`
  - `Tests  38 passed | 1 skipped (39)` (`sectionWindow.test.ts` 5/5, `sectionScale.test.ts` 1 skipped when `SC_MEASURE` unset, `GUARDS` 33/33)
- **UNIT{SC_MEASURE=1}**: `SC_MEASURE=1 npm test -- src/editor/sectionScale.test.ts` -> `1 passed (1)`:
  `SC3-HEADLESS {"1":{"createMs":56.18,"typeMs":26.517,"heapMb":2.11},"24":{"createMs":355.54,"typeMs":0.932,"heapMb":14.13},"200":{"createMs":2023.05,"typeMs":0.554,"heapMb":35.3}}`
- **TSC**: `npx tsc -b` -> exit 0.
- **Test-file `tsc`**: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/helpers/sectionScroll.ts tests/sc-trial-scale.spec.ts` -> exit 0.

## Step 5 (first pass, superseded by "Repair" below): Provisional pass numbers and shared-`tick` risk
- **Open time**: `<= measured open time + 50%`
- **One section mounting while scrolling**: `<= 2 frames at 60 Hz (33 ms)` main-thread work
- **Key-to-next-frame p95 with 24 live bodies**: `<= 1.5x today's`
- **Live bodies**: `<= 24` (`LIVE_CAP`)
- **Heap**: `<= today's + 24 editors' measured share (~14.13 MB headless) + parked-history allowance (~66.34 MB for 200 x 1,500w from SC-1, to be agreed at SC-21)`
- **Shared-`tick` risk**: A shared `tick` puts **key-to-next-frame p95** (and typing latency) at risk because one body's transaction re-renders all 24 live bodies in React. Headless single-char dispatch with 24 editors alive took `0.932 ms` (vs `26.517 ms` cold 1st editor) without React re-renders.

## For the coordinator (first pass; done since)
browser steps outstanding: `E2E{SC_MEASURE=1}(tests/sc-trial-scale.spec.ts)` and `SKIPPED(tests/sc-trial-scale.spec.ts)` (cannot open ports 1420/1421 in this sandbox).

## Takeover continuation (agent-c321, 2026-12-15)

- Reviewed the card and prior measurements; all non-browser deliverables are present, including the measured headless results, provisional pass numbers, the `shared tick` risk, and the explicit note that the parked-history allowance awaits SC-21.
- The remaining SC_MEASURE browser trial and SKIPPED count are browser-slot work. This seat previously hit port 1421 `EPERM`; per owner direction, do not retry. The browser-capable reviewer should run the trial and append its numbers without treating the headless measurements as app performance.

## Browser steps (w1d-sonnet-a, 2026-12-15; numbers superseded by "Repair" below) -- CLAIMED, Chromium preview at 2560 x 1415, not the Mac app
The first E2E runs failed on test-code bugs, fixed in `tests/helpers/sectionScroll.ts` and `tests/sc-trial-scale.spec.ts` (no product code):
1. `blocks` was a function passed into `page.evaluate` (cannot be serialised): the blocks are now built in Node and passed as data.
2. Seeded entry ids (`sec-1`) are refused by the project check ("Project contains an invalid entry."): ids are now UUIDs, and entries carry `origin: null`.
3. After a reload of a 300,000-word project the editor was slow to appear: waits raised (90 s in the helper, 120 s / 60 s in the spec), plus a fallback that opens the restored project tab if the Projects page shows.
4. "Section 10" matched Sections 10 and 100-109: the sidebar click now matches /Section 10(?!\d)/ and takes the first.
Test-file tsc (`tests/helpers/sectionScroll.ts tests/sc-trial-scale.spec.ts`): exit 0.

E2E{SC_MEASURE=1} (log v7/SC-3-logs/e2e-r6.log, slot released status=0): `1 passed (9.8s)`, 0 skipped. Numbers, today's app (all sections in one editor, 200 x 1,500 words):
`SC3-E2E reloadMs=415.9 switchMs=264.6 nextFrameProxy={"medianMs":72.6,"p95Ms":222.7,"maxMs":255.5} heapMb=68.86`
(reloadMs = reload to editor visible; switchMs = opening Section 10 from the sidebar; nextFrameProxy = 50 single-key presses, key to next animation frame; heap = Chrome used JS heap after.) These ran on a loaded machine with other agents' tests, so treat them as indicative: the provisional pass numbers above stay "relative to today's", as written.
SKIPPED (log v7/SC-3-logs/e2e-r4.log, second command, switch off): `1 skipped`, exit 0 for `tests/sc-trial-scale.spec.ts`. UNIT SKIPPED earlier: `npm test -- src/editor/sectionScale.test.ts` -> `1 skipped`.
UNIT `src/editor/sectionWindow.test.ts`: 5 passed; GUARDS 33 passed (this session). UNIT{SC_MEASURE=1}: 1 passed (numbers above in the Verification section). `npx tsc -b` was red in src/export/typst/data.ts at that moment (FX-3's file, another agent), not in SC-3 files.
Pictures: none asked for by this card.

## Progress (w1d-opus-c, repair of the rejection by w1d-rev-a)
- Step 1 done: `src/editor/sectionScale.test.ts` rewritten (warm-up, 15 single creates, 5 repeats per count, 20 typed characters per repeat, gc reached in-test); `src/editor/sectionWindow.test.ts` middle case exact and a tie case added, both shown failing on two mutations; `tests/helpers/sectionScroll.ts` items 7a-7c; `tests/sc-trial-scale.spec.ts` rewritten with in-page timing. Waiting for a test slot (log `v7/SC-3-logs/e2e-r7.log`).

## Repair (w1d-opus-c, 2026-12-15) -- the eight items of w1d-rev-a's rejection
CLAIMED. Chromium preview and node only, not the Mac app.

### What changed
- `src/editor/sectionScale.test.ts` (item 4): five warm-up editors (create, 20 typed characters, destroy) first; one 1,500-word editor created alone 15 times; then 5 repeats for each of 1, 24 and 200 editors, each repeat timing the whole create, 20 typed characters one at a time in the first editor with the others alive, and the heap per editor. The collector is reached inside the test (`v8.setFlagsFromString("--expose-gc")`, then `vm.runInNewContext("gc")`), so the card's command needs no node flag; the line prints `gc=exposed` when it worked. Each editor gets its own flat text (a shared string would hide its heap). The numbers go out by `process.stdout.write`: vitest 4 swallowed `console.log` here (the first run, log `unit-measure-r7.log`, printed nothing).
- `src/editor/sectionWindow.test.ts` (item 6): the middle case now asserts the exact list `s19`..`s42`; new case "takes overscan nearest first, an above/below tie going to the earlier section" (cap 5, expects `s28 s29 s30 s31 s32`). `sectionWindow.ts` unchanged.
- `tests/helpers/sectionScroll.ts` (item 7): (a) `writesSince(page, mark)` takes a time only (the page's `performance.now()`, same clock as `at`), new `writeMark(page)` returns it; the comments say the list and the clock are per document (a reload starts both again). (b) new `writeKind(key)`: `"project"` for `folio.preview.project.<id>`, `"journal"` for `folio.preview.history.<id>` and `folio.preview.snapshots.<id>`, `"ui"` for everything else. (c) `seedSections`, when `watchWrites` is installed, waits for the editor, the save mark "Saved" (`.save-status.saved`) and 500 ms with no write, then empties `window.__writes`; documented on the function.
- `tests/sc-trial-scale.spec.ts` (items 1-3): every time is taken in the page on the page's clock, no Playwright round trip inside a measured span, raw samples printed, no timing asserted.
  - Reload: an init-script MutationObserver records `performance.now()` (time since navigation start) when the editor first holds "S1 " (item 3). 1 warm-up + 5.
  - Open a section (item 1): a capture click listener on the sidebar row (found by `data-row-id`) starts at the click event's `timeStamp`; a MutationObserver on the document stops when the editor holds "S<n> ", then the next animation frame; the long tasks and long animation frames that start between this click and the next one (1.5 s for the last, read 2 s after it) are collected and printed raw, as [start after the click, duration]; whether the editor node was replaced is recorded. 1 warm-up (Section 5) + 12 (Sections 10, 20 ... 120).
  - Typing (item 2): a capture keydown listener takes the key event's `timeStamp` and pushes the next animation frame's time; 10 warm-up keys, then 50, 60 ms apart. The write spy's times (same clock) mark keys whose span holds a project or journal write.
  - Control (second test, same file): the same open-section measure in a 3-section project of the same 1,500-word sections (alternating Sections 2 and 3, 1 warm-up + 12), to tell project scale from the mount itself.
  - The save mark is read after the warm-up keys and after the 50 keys.
  - Every section is one paragraph of 1,500 words (`S<n> ` then `word0`..`word100` repeating); SC-21 should seed the same shape.
  - Heap: CDP `HeapProfiler.collectGarbage` then `Runtime.getHeapUsage`, beside Chromium's coarse `performance.memory`.

### Fail-first (sectionWindow, item 6)
The new expectations, run on two hand-made mutations of `sectionWindow.ts` (each put back by hand; `git status` shows it untracked as before, `UNIT` passes after):
- Overscan sorted by index only (`a.idx - b.idx`):
```
     × exports LIVE_CAP = 24 and covers top, middle, bottom, and distant caret in document order 18ms
     × takes overscan nearest first, an above/below tie going to the earlier section 1ms
AssertionError: expected [ 's0', 's1', 's2', 's3', 's4', …(19) ] to deeply equal [ 's19', 's20', 's21', 's22', …(20) ]
AssertionError: expected [ 's0', 's1', 's2', 's30', 's31' ] to deeply equal [ 's28', 's29', 's30', 's31', 's32' ]
      Tests  2 failed | 4 passed (6)
```
- Ties broken by later section first (`b.idx - a.idx`):
```
     × takes overscan nearest first, an above/below tie going to the earlier section 29ms
AssertionError: expected [ 's29', 's30', 's31', 's32', 's33' ] to deeply equal [ 's28', 's29', 's30', 's31', 's32' ]
      Tests  1 failed | 5 passed (6)
```

### Check output (item 8; logs `node_modules/.cache/personal-word-beta/v7/SC-3-logs/checks-r9.log` and `e2e-r8.log`)
1. TSC `npx tsc -b`: `tsc-exit=0`, no output.
2. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`:
```
 Test Files  3 passed (3)
      Tests  33 passed (33)
```
3. UNIT `npm test -- src/editor/sectionWindow.test.ts` (titles from the same file with `--reporter=verbose`; 6 executed, 0 skipped; BASELINE has no row for this new file; new case: "takes overscan nearest first, an above/below tie going to the earlier section"):
```
 ✓ ... > exports LIVE_CAP = 24 and covers top, middle, bottom, and distant caret in document order 7ms
 ✓ ... > takes overscan nearest first, an above/below tie going to the earlier section 0ms
 ✓ ... > reserves 4 distant protected + 20 visible + nearby extras up to cap 2ms
 ✓ ... > reports overflow when 21 visible + 4 distant protected exceed cap 24, never exceeding cap 1ms
 ✓ ... > caps 300 tiny visible slots at 24 and reports overflow 1ms
 ✓ ... > works with tall sections and cap 3 0ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```
4. UNIT{SC_MEASURE=1} `SC_MEASURE=1 npm test -- src/editor/sectionScale.test.ts` (load averages 12.91 then 20.27 around it):
```
SC3-HEADLESS gc=exposed singleCreateMs={"n":15,"median":2.456,"min":1.934,"max":6.446} byCount={"1":{"createMs":{"n":5,"median":3.548,"min":3.032,"max":3.973},"typeMsPerChar":{"n":100,"median":0.071,"min":0.058,"max":0.585},"heapPerEditorMb":{"n":5,"median":0.452,"min":0.265,"max":0.533}},"24":{"createMs":{"n":5,"median":56.073,"min":48.854,"max":67.041},"typeMsPerChar":{"n":100,"median":0.064,"min":0.05,"max":0.297},"heapPerEditorMb":{"n":5,"median":0.04,"min":0.039,"max":0.197}},"200":{"createMs":{"n":5,"median":616.46,"min":481.292,"max":1075.595},"typeMsPerChar":{"n":100,"median":0.05,"min":0.046,"max":1.982},"heapPerEditorMb":{"n":5,"median":0.017,"min":0.017,"max":0.166}}}
 Test Files  1 passed (1)
      Tests  1 passed (1)
```
   The same file one run earlier at load average 125 (`unit-measure-r8.log`): single create median 5.573 ms (2.028-200.718), 24 editors 381.004 ms, 200 editors 1694.867 ms, typing 0.079 / 0.092 / 0.051 ms per character, heap per editor 0.458 / 0.04 / 0.017 MB. Create times swing with the machine's load (other agents' runs); typing and heap hold.
5. E2E{SC_MEASURE=1} `scripts/test-slot.sh "SC-3" -- bash -c '... SC_MEASURE=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/sc-trial-scale.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/SC-3 ...'` (slot 2, 2560 x 1415, `BUILD-EXIT=0`; load averages 38.82 at the start, 26.35 at the end; each line's `loadavg` is at that test's end):
```
SC3-E2E {"loadavg":[33.5,34.97,41.32],"reloadToEditorWithTextMs":{"n":5,"median":317,"p95":476.9,"min":306.4,"max":476.9,"raw":[476.9,314.8,317,306.4,366.7]},"openSection":{"clickToTextInDomMs":{"n":12,"median":102,"p95":125.9,"min":76.9,"max":125.9,"raw":[94.5,80.8,79.4,76.9,113.5,83.8,102,102.9,109.9,122.8,125.9,85]},"clickToNextFrameMs":{"n":12,"median":115.2,"p95":185.8,"min":88.8,"max":185.8,"raw":[107.5,93,90.3,88.8,126.7,96.4,115.2,115.9,167.3,185.8,181.7,103.6]},"longestTaskMs":{"n":12,"median":102,"p95":162,"min":76,"max":162,"raw":[94,80,79,76,114,83,122,102,113,124,162,84]},"longTaskTotalMs":{"n":12,"median":114,"p95":451,"min":76,"max":451,"raw":[94,80,79,76,114,83,122,161,249,283,451,84]},"longestAnimationFrameMs":{"n":12,"median":109.2,"p95":192.6,"min":0,"max":192.6,"raw":[109.2,94.3,96.7,0,128.2,50.3,122.6,168.8,192.6,88.9,183,95.6]},"longTasksAfterClick":[[[1.4,94]],[[1.1,80]],[[1.2,79]],[[1.4,76]],[[0.3,114]],[[1.3,83]],[[1.4,122]],[[1.4,102],[161.9,59]],[[1.3,113],[114.4,62],[219,74]],[[1,124],[125.1,75],[288,84]],[[1.3,130],[131.6,64],[201.4,162],[366.7,95]],[[1.2,84]]],"longFramesAfterClick":[[[-0.2,109.2],[1216.3,94.3]],[[-0.1,94.3]],[[0,91.6],[1196.5,96.7]],[],[[0.1,128.2],[1293,108.7]],[[238.7,50.3]],[[0,116.6],[1249.8,122.6]],[[158.9,72],[1315.4,168.8]],[[-0.1,168.8],[217.5,101.2],[1428.5,192.6]],[[287.9,88.9],[384.2,79.6]],[[0,183],[196.4,92.1],[364.1,107],[1592.1,112.4]],[[161,58.3],[225.4,95.6]]],"editorNodeReplaced":[true,true,true,true,true,true,true,true,true,true,true,true]},"nextFrameProxyMs":{"all":{"n":50,"median":25.6,"p95":95.9,"min":22.6,"max":281.7,"raw":[30.6,26.4,23.9,23.6,24.3,25.6,27.3,27.2,29.3,29,29.3,25.6,23.8,24.9,24.2,23.6,24.8,22.6,22.7,23.7,23.8,25.3,24.8,24.1,41.6,23.8,22.8,23,23.5,23.3,25,23.7,24.4,90.2,25.4,84.8,29.2,24.3,281.7,140.2,86.9,55.7,81,95.9,26.8,28.6,32.8,29,27.4,27.8]},"withoutSaveSpans":{"n":50,"median":25.6,"p95":95.9,"min":22.6,"max":281.7},"keysWithSaveInSpan":0},"writesWhileTyping":{"project":0,"journal":3,"ui":100},"saveStatusAfterWarmUpKeys":"save-status error","saveStatusAfterTyping":"save-status error","heap":{"afterLoad":{"afterGcMb":14.83,"performanceMemoryMb":18.41},"afterTyping":{"afterGcMb":17.96,"performanceMemoryMb":18.41}},"consoleErrors":[]}
  ✓  1 tests/sc-trial-scale.spec.ts:175:1 › SC-3: measures 200 x 1,500-word sections in today's app (41.1s)
SC3-E2E-CONTROL {"loadavg":[27.77,33.63,40.73],"openSection":{"clickToTextInDomMs":{"n":12,"median":24.5,"p95":38.3,"min":23.5,"max":38.3,"raw":[25.3,25.8,28.5,23.5,24.3,23.9,23.8,24.5,27.9,23.8,23.6,38.3]},"clickToNextFrameMs":{"n":12,"median":29.7,"p95":43.6,"min":28.2,"max":43.6,"raw":[30.7,31.3,34.1,28.2,29.1,28.5,28.3,29.7,33.3,28.8,28.8,43.6]},"longestTaskMs":{"n":12,"median":0,"p95":0,"min":0,"max":0,"raw":[0,0,0,0,0,0,0,0,0,0,0,0]},"longTaskTotalMs":{"n":12,"median":0,"p95":0,"min":0,"max":0,"raw":[0,0,0,0,0,0,0,0,0,0,0,0]},"longestAnimationFrameMs":{"n":12,"median":0,"p95":0,"min":0,"max":0,"raw":[0,0,0,0,0,0,0,0,0,0,0,0]},"longTasksAfterClick":[[],[],[],[],[],[],[],[],[],[],[],[]],"longFramesAfterClick":[[],[],[],[],[],[],[],[],[],[],[],[]],"editorNodeReplaced":[true,true,true,true,true,true,true,true,true,true,true,true]}}
  ✓  2 tests/sc-trial-scale.spec.ts:265:1 › SC-3: control, opening a section in a 3-section project (17.6s)
  2 passed (1.0m)
MEASURE-EXIT=0
```
   An earlier run of the same reload and typing code (`e2e-r7.log`, 05:00, load average 15.87 at the start; its open-section long-task window overlapped the next click, fixed since, so only its click-to-text figures are kept): reload 346.2 ms median (329.3-426.5, n 5); open a section, click to text 78.2 ms median (70.0-86.9, n 12), to the next frame 88.4 ms; typing next-frame proxy median 24.4 ms, p95 31.1 ms, slowest 32.0 ms; heap 14.83 MB after GC.
6. SKIPPED `npm test -- src/editor/sectionScale.test.ts`:
```
 Test Files  1 skipped (1)
      Tests  1 skipped (1)
skip-exit=0
```
7. SKIPPED (same slot run, second command, switch off, output `v7/SC-3-skip`):
```
  -  1 tests/sc-trial-scale.spec.ts:175:1 › SC-3: measures 200 x 1,500-word sections in today's app
  -  2 tests/sc-trial-scale.spec.ts:265:1 › SC-3: control, opening a section in a 3-section project
  2 skipped
SKIP-EXIT=0
test-slot: 05:16:41 slot 2 released (SC-3) status=0
```
- Spec tsc (the brief's full command) on `tests/helpers/sectionScroll.ts tests/sc-trial-scale.spec.ts`: `spec-tsc-exit=0`, no output.

### What the numbers say
- **The mount itself is under 33 ms; the same mount in a 200-section project is not.** Opening a section rebuilds the whole writing pane (it is keyed by section; `editorNodeReplaced` true every time), so it is an upper bound for one section body.
  - 3-section project (control): click to the text in the page 24.5 ms median (23.5-38.3, n 12), to the next frame 29.7 ms; no task of 50 ms or more.
  - 200-section project: click to text 102.0 ms median (76.9-125.9, n 12) in the final run at load 34-39, 78.2 ms (70.0-86.9) in the earlier run at load 15. One long task starts about 1 ms after every click and is the mount: 76-130 ms, median 98 ms. In 4 of the 12 switches one to three more long tasks (59-162 ms) follow within 400 ms; cause unknown (load or app work).
  - So at 1,500 words the pane and its editor mount in about 25 ms; the other 55-75 ms at 200 sections is work that grows with the project (inferred: the app and the sidebar re-rendering 200 entries and project-wide counts on each open). The trial cannot say which part.
- **One 1,500-word editor alone, headless** (no DOM, no React): 2.46 ms median (1.93-6.45, n 15, after warm-up), a lower bound.
- **Why the old figures were higher:** the old `switchMs` 264.6 ms was timed in node around a click and a `toContainText` poll (Playwright retries at about 100, 250, 500 ms), so it measured the polling. The old headless `createMs` 56.18 ms was the first editor ever made in the process (parser, schema and plugins cold); after warm-up it is about 2.5 ms. The old 26.5 ms `typeMs` was the same cold start (0.07 ms warm).
- **Typing, next-frame proxy** (the frame callback runs before paint), 50 keys: final run median 25.6 ms, p95 95.9 ms, slowest 281.7 ms (load 34-39; keys 34 to 44 had 55-282 ms, the rest 22.6-41.6 ms); earlier run median 24.4 ms, p95 31.1 ms, slowest 32.0 ms (load 15; there the first 19 keys sat at 28-32 ms and the rest at 22.6-24, cause unknown, and the p95 comes from that first block). No key in either run had a project or journal write inside its span. The p95 moves with the machine's load more than anything else.
- **Saving failed in the preview.** The save mark read "Save failed" (`save-status error`) already after the 10 warm-up keys and still after the 50; 3 journal writes were tried and no project write. Inferred cause: Chromium's localStorage limit (about 5.2 million characters per site); the project is about 4.1 million characters and the preview's save first writes the old copy to `folio.preview.history.<id>`. So no typing figure includes a successful whole-project save. The Mac app saves through SQLite and is not affected.
- **Heap**: 14.83 MB after GC with the project open, 17.96 MB after the typing (both runs agree); `performance.memory` 18.41 MB both times (Chromium rounds it without a launch flag: use the after-GC figure). Headless, an editor adds about 0.04 MB (24 editors) to 0.017 MB (200) beyond its text, which it shares with the project data already in memory; the first adds about 0.45 MB once. The headless share has no DOM, so it undercounts a live body.

### Step 5: provisional pass numbers, as values (master default SCD-6; SC-21 measures real bodies against them and sets the thresholds)
- Open time at 200 sections: **at most 519 ms** (1.5 x 346 ms, the higher of the two runs' medians of reload to the first section's text; the final run's 317 ms gives 476 ms).
- One section mounting while scrolling: **at most 33 ms** of main-thread work (2 frames at 60 Hz), the card's figure. Today: about 25 ms for a pane mount in a small project, 78-102 ms (longest task about 98 ms) in the 200-section project.
- Key-to-next-frame p95 with exactly 24 live bodies: **at most 46.7 ms** (1.5 x 31.1 ms from the quieter run). Under load the same baseline read 95.9 ms, so SC-21 should measure today's baseline and the trial in the same run and compare them, not compare with 46.7 ms across sessions.
- Live bodies: **never above 24** (`LIVE_CAP`).
- Heap: **at most 15.8 MB** after GC (today's 14.83 MB plus 24 x 0.04 MB = 0.96 MB headless editor share), **plus an allowance for parked histories left to SC-21**. SC-21 should replace the 0.96 MB with the per-body share it measures in the page (DOM included).
- **What the shared `tick` puts at risk:** the key-to-next-frame p95. Headless, one typed character costs the same with 0, 23 or 199 other editors alive (0.071, 0.064, 0.050 ms median), so the number of editors does not slow ProseMirror; what grows is React's work if one body's transaction re-renders all 24 live bodies through a shared `tick`. The same risk applies to the mount: the 200-section open is 55-75 ms slower than the small project, so anything a body mount triggers across the whole project will break the 33 ms line.

### Stop-and-ask: one editor mount over 33 ms
Read strictly, the condition is not met: the pane and its 1,500-word editor mount in about 25 ms (control). In the 200-section project the card is about, the same open takes 78-102 ms, over 33 ms, because of work that grows with the project. I treat that as the stop-and-ask being met for 200 sections. The launch message for this repair says to write the numbers, apply the card's default and finish (w1d-rev-a's item 1 said to block; the launch message is newer and the card has a default). **Default applied: the provisional numbers above go to SC-21 (master default SCD-6).**

### For the coordinator
- Stop-and-ask: mount alone about 25 ms (under 33), open in a 200-section project 78-102 ms (over 33). Default applied, not a block. SC-21 must time one section body mounting in the scrolling view on its own, in the page, at 200 sections, and see whether the project-sized work (55-75 ms here) comes with it. If it does, the live window will stutter whatever SC-8 does, and that is the owner's decision.
- Typing p95 swings with machine load (31.1 ms at load 15, 95.9 ms at load 34-39): SC-21 should compare baseline and trial in one run.
- Preview saving fails for a 200 x 1,500-word project (localStorage limit, inferred). SC-21 and SC-20, if they type in the preview at this size, will see "Save failed" and their numbers will not include a save.
- The helper is complete for later cards: `seedSections`, `watchWrites`, `writeMark`, `writesSince`, `writeKind`.

### For the owner
- In a small project, opening a section of 1,500 words takes about 25 ms in today's app (Chromium preview), inside the 33 ms (two screen refreshes) the plan allows. In a 200-section project it takes about 80-100 ms; this trial cannot tell whether the extra comes from the sidebar and the rest of the window redrawing or from something else that grows with the project. The plan goes on with its provisional numbers, and the next trial (SC-21) measures a section appearing inside the scrolling view at 200 sections; if that is also over 33 ms you will be asked whether a short stutter is acceptable.

### Mac-only check
These are Chromium preview figures. The Mac app (WebKit, native SQLite saving) may differ; SC-20 or the hand test: open a 200-section project in the built app, open sections from the sidebar and type; note any visible pause.

### Pictures
None asked for by this card.

### Document lines
None.
