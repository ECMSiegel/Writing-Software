# FIN-4 / T1031 -- 0.7.0 final gate

CLAIMED, 2026-12-17. Codex coordinator agent-9a08. The owner authorised a local Apple silicon build and independent Codex review in place of Opus, leaving the app closed and T1032 held. No commit, distribution or native acceptance. V7 means `node_modules/.cache/personal-word-beta/v7/`.

## Gate history

The earlier coordinator recorded the four run-1 test failures in COORDINATOR-LOG.md. Independent review of my-updates, fp-export-popover and fb-folders found no defect in those repairs. The three files ran in Chromium (41 pass, 2 skip). The WebKit check including an extra citation case had 40 pass, 2 skip and 2 failures. Both reproduced on an isolated archive of d500a12b. See V7/FIN-4-testreview-logs/{current,webkit,old2}.log. Independent sidebar reviewer agent-92c1 approved T1079 after 20/20 in both engines. See FIN-4a.md and V7/FIN-4a-review-92c1-logs/.

The second gate used V7/GATE-4b-logs/gate.sh (Node 22, trial and withdrawal flags unset, offline Cargo, preview through test-slot). The two source hash lists agree. Both scans warned that public/ does not exist. All existing input roots were scanned. The separate changelog hash guards the build.

| Run | Result |
|---|---|
| TypeScript project build | exit 0 |
| Unit | 4,502 passed, 3 expected failures, 3 skipped |
| Layout, native controls, evidence, product name and size guards | 38 passed |
| Chicago unchanged | 12 passed, snapshot status empty |
| Cargo | 283 passed, 3 ignored |
| Full Chromium, 3 workers | 3,008 passed, 259 skipped, 4 failed (37.8 min) |
| W07_BASELINE=1, w07-baseline.spec.ts | “the 72 before-pictures, the manifest and the counts” passed, none skipped |
| W07_BASELINE=1, w07-scenes.spec.ts | “the 50 before-pictures of the combined scenes and their manifest” passed, none skipped |

The two FX-11 zoom differences in the output are marked test.fail by pages-zoom.spec.ts. The four unexpected failures were both References palettes waiting to hover a hidden row after moving onto the page, the 900 px history test trying to reopen History from the now-hidden sidebar, and kb-toolbar-stop (n3) expecting Page setup to fold. The owner authorised repairing stale sidebar test steps without dropping assertions and rerunning the failures. See V7/GATE-4b-logs/full.log, w07.log and summary.txt, plus V7/FIN-4a-logs/gate4b-isolated.log.

## Pictures and scene evidence

Copied both manifests and all 122 PNGs from V7/GATE-4b-w07 to separate baseline/after/shots and baseline/after/scenes directories. All original keys recur and every file is present. Setup differences match FIN-4-PICTURES.md: LK-2 records appearance metadata, and four CS-2 records differ in saved widths. Use actual panel width and the independent 260 px source probes for the latter. At the System scroll stop a sliver of the toggle remains, so the heading still reads Research. Scrolling farther identifies the source.

The paired review in FIN-4-PICTURES.md applies directly to 115 files byte-identical to run 1. Of the seven changes, both 850 PDF pairs' images and all four 850 Research images now clear the overlay. CS-6 empty sections in light mode has the previously documented note-marker timing variation. The section titles, image and text remain. The two small Read pairs still show the pointer parked on the Read row by galleryStates.ts. Replayed the same fixture with a 12-step move onto the document in both schemes at 850 and 900. Sidebar hidden and Export plain text visible in 4/4 (V7/FIN-4-read, FIN-4-coord-logs/read.log). The changed behaviour is intentional under T1079.

HANDTEST.md B3 and B4 give individual judgments, including the existing decision 30 evidence. The 1244 x 842 Futura probe is the named substitute for the missing original at 1240. V7/FIN-4-extra-review/two.log and two/ supply 10 passing Chromium cases for CS-4.d, CS-6.c and CS-7.d. The first probe sampled the rail before arrival. At 1240 the Undo notice partly covers the right word count. Footer help can appear above the list. Both remain observations for the owner.

At 2560 x 1415, Page layout, tested 3, 30 and 200 short sections at 50, 100 and 150 percent. All nine combinations reached the first, middle and last text, then typed and undid at the end. V7/FIN-4-matrix2 has 27 images. The first attempt targeted a textbox before scrolling its section into view. CS-9.c used a six-section project with Focus and a PDF beside at 850. Right entered Section 2 and the toolbar opened by keyboard. Immediate automated typing after Escape missed the input once. Waiting for Section 2 to regain focus gave 3/3 successful typing and Undo checks. This does not establish that immediate keystrokes are safe. Logs in V7/FIN-4-coord-logs/{matrix,matrix2,cs9c}.log. CS-9.d remains mixed per FIN-4-PICTURES.md Part 2. Repeat both transitions by hand in FIN-5.

## Export and native limits

Retained the prior coordinator’s D, G and I files in V7/FIN-4-exports. See FIN-4-PICTURES.md Part 2 §5 for the fixed-clock comparisons and actual Classic pages. No exporter changes since that review. Word XML and Typst input comparisons do not prove rendered page layout. Rendered Word and Typst checks and all real-window checks remain with FIN-5.

## After the second gate (Claude coordinator agent-d5ce, 2026-12-17 16:37 to 16:55 EST)

Logs: V7/FIN-4-final-logs/. Every change here is in a test file. The app's own code is byte-identical to what the second gate tested (tree-now.txt and tree-final.txt against GATE-4b-logs/tree-end.txt: only the three specs below differ).

| Failure | Cause | Repair | Runs |
|---|---|---|---|
| ap-references SHOTS, both palettes | At 900 the sidebar now goes when the pointer leaves it (T1079); the test then waited for a hidden row | `showTuckedSidebar` before the row is hovered, focused, and before Introduction is clicked | before: 2 of 2 failed alone; after: 9 of 9 (rerun-f4-apref.log) |
| fp-version-pages at 900 | the same, before the last History click | `showTuckedSidebar` before it | before: failed alone; after: passes (rerun-f3-all.log) |
| kb-toolbar-stop (n3) | older than Wave 3: the test read the bar and pressed keys before the bar had refitted to the new window size, so it met the old bar | `resizeAndFit`: waits until the bar's width and controls have been still for six frames | `d500a12b`: 12 of 12 failed (rerun-f1-n3-old.log); this tree before: 8 of 12 failed (rerun-f1-n3-now.log); after: 12 of 12 passed, the same nine controls folded and checked each time (rerun-f2-n3.log) |

(n3) passed in gate run 1 and in earlier gates although it fails alone on the old code: its result depended on the Mac's load. No assertion was removed or loosened. The first version of the ap-references repair put the sidebar step after the Shift press; the step is a mouse click, so the 900 focus pictures had no focus ring. The order was turned round and the four 900 pictures checked (Plain light and Color dark opened: ring drawn).

All six files this card touched, whole, Chromium: 94 passed, 2 skipped (rerun-f3-all.log; before the focus order in ap-references was turned round, that file again afterwards: 9 of 9, and the reviewer ran the final three files: 53 passed). `npx tsc -b` exit 0, guards 38 passed. The full suite was not run a third time: no app code changed.

## The build

`build.sh` and `build.log` in V7/FIN-4-final-logs/. Command: the Apple silicon one in HANDOFF.md, after `touch src-tauri/src/lib.rs`, with neither VITE_SC_TRIAL nor VITE_SC_DISABLED set.
- The first build (build-1-unsigned.log) lacked `APPLE_SIGNING_IDENTITY=-` and failed `codesign --verify` (T250.md describes the same fault). Built again with it.
- App: `src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Writing Software.app`, built 16:51 EST. Info.plist 0.7.0, `com.folio.writing`, arm64, `codesign --verify --deep --strict` valid (ad-hoc), licence notices inside, changelog hash as at the gate.
- SHA-256 of `Contents/MacOS/folio`: `769e022e3bc0732ed92861445488be21ccf54fbb850fd22d4f3762d484fd4687`.
- SC-18's bundle check: no trial code in the 22 production script files, and the scrolling view's action and setting are there once each.
- The source tree is unchanged by the build. Not launched. The 0.6.0 trial app at this path was overwritten, as planned.
- HANDTEST line 25 gained a step for T1079, which the sheet did not cover.
