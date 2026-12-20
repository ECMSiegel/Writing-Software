# REVIEW -- FIN-4 / T1031 (final gate and build)

Reviewer: Claude Opus 5.5 (agent-c778), 2026-12-17, about 17:00 to 17:20 EST. Independent: I read the card, Decisions 10 and 11, CHECKS.md FIN-4, the six spec diffs, both log folders, the app on disk (not launched), HANDTEST.md, NATIVE.md, BRIEF-T1032.md, ht-session.sh (read only), VALIDATION.md and HANDOFF.md, and ran the specs myself. V7 = `node_modules/.cache/personal-word-beta/v7/`, PF = `docs/agent-work/2026-12-13-0.7.0/`.

**Verdict: APPROVE, with findings.** Nothing below has to change before the owner tests the app. Findings 1 and 2 are wording fixes for the coordinator's records (VALIDATION.md, HANDTEST.md). Everything stays CLAIMED; nothing here has run in the Mac app.

## Findings, by severity

### Medium
1. **The WebKit list leaves out a third failure that existed before this card.** `PF/VALIDATION.md:25` lists two known WebKit failures. My WebKit run also failed `tests/kb-toolbar-stop.spec.ts:312` "(h) (h2) Focus mode: the Go to formatting bar chord ...". It is intermittent: 5 of 20 runs failed on this tree and 12 of 20 on the `d500a12b` copy. The failures came at the same two places in both trees: the chord left focus outside the bar (line 304; line 284 on the old tree), or focus arrived without `focusVisible` (line 308; line 288 on the old tree). One old-tree run also failed the ring check (line 289). Both trees showed both kinds, so this is **older than FIN-4 and older than T1079**, and has nothing to do with this card's test repairs. On the Mac it is the Option+Cmd+T chord in Focus mode, which HANDTEST lines 13 and 60 already cover by hand. Fix: add it to VALIDATION.md's WebKit paragraph. It is in WebKit only, so it is not proof of a fault in the app.
2. **CS-9.c is marked "pass" in the browser column, although part of it is unproved.** `PF/HANDTEST.md:836` says "pass", then admits that "immediate typing before focus returned missed the letters once". `PF/VALIDATION.md:30` lists the same thing as open. The plan says an unknown is never passed off as a pass, and lost letters are a "words" kind of risk. The owner is told about it only in VALIDATION.md. Line 143 of the sheet (CS-9 as a whole) does not say "type at once, straight after Escape leaves the toolbar". Fix (either one): write "unknown" for the immediate-typing part, or add that instruction to line 143. This does not block, because the item is already on the open list in VALIDATION.md, which HANDOFF.md points to.

### Low
3. **(n3) was repaired with a new wait, not a "stale sidebar step".** The owner's recorded authorisation (the handoff note on T1031) covers stale sidebar steps without dropping assertions, so it covers the `resizeAndFit` wait only by inference. On the substance I agree with the repair (see "The six spec diffs").
4. **The "94 passed" run checked an earlier version of ap-references.** `PF/notes/FIN-4.md:50` says all six files passed whole: 94 passed, 2 skipped (rerun-f3-all, 16:46). That run used the version of `tests/ap-references.spec.ts` before the Shift press was moved: `FIN-4-final-logs/tree-now.txt` and `tree-final.txt` differ only in that file. The final file is covered by rerun-f4-apref (9 of 9) and by my run (53 of 53). The record should say so.
5. **The full suite exited 1 and was not run again.** The acceptance line says every Decision 11 command exits 0. Here that holds only through the single-spec reruns, which Decision 11 allows ("each failure re-run alone"). VALIDATION.md:14 says so plainly enough. I note it so nobody later reads the gate as a clean exit 0.
6. **No list under the name OUTSTANDING.** Card step 5 asks for "the list of OUTSTANDING WebKit runs and unknown scenes". The content is there (VALIDATION.md:24-34, CS-9.d unknown), but not under that name. It is also missing the item in finding 1.
7. **One step of the build is missing from its script.** `FIN-4-final-logs/build.sh` has no `touch src-tauri/src/lib.rs`, although FIN-4.md:54 says the build ran after one. The evidence agrees with the note: lib.rs has the build's start time (16:51:34), and build.log shows `Compiling folio v0.7.0`. The touch was done but not put in the script.
8. **ht-session.sh never checks the app's SHA-256.** It starts whatever sits at the path (`ht-session.sh:10, 42-45`). Only BRIEF-T1032.md:4 asks the outside agent to run `shasum` first. The two agree on the path, and this is safe enough. A rebuild between now and FIN-5 would go unnoticed unless the agent follows the brief.
9. **The CS-9.c acceptance wording.** The card's acceptance line wants "pass or fail" in every browser half that has an after-picture, but step 2 allows "unknown". CS-9.d's browser half is "unknown" and is listed as open. That is the right call; the card contradicts itself.

## Checks, one by one

### 1. The six spec diffs (`git diff`)
- No assertion was removed or loosened in any of the six files. Every `expect` line from before is still there. The only changed expectations are in my-updates, where three fixed 0.6.0 sentences became the first and last `- ` lines of the bundled changelog's 0.7.0 section (30 lines, first and last different). The meaning is the same, and the old strings were stale after the version bump.
- **kb-toolbar-stop (n3): a test fault, not a fault in `src/editor/FormatBar.tsx`.** FormatBar.tsx has not changed since 09cd5ae1. The bar refits through a ResizeObserver and React state (`FormatBar.tsx:340-348`), with no timer debounce, so it settles a frame or more after a resize. The old test pressed keys, and read `present()` for the last time, straight after `setViewportSize`. The old-tree failures fit that exactly: "focus on Line and paragraph spacing, not Insert image" (it arrowed along the old, narrow bar), and Paragraph style or Page setup missing from `folded` (the last `present()` came after the 480 px resize, before the refit). Could the new six-still-frames wait hide a real fault?
  - A bar that never refits makes the wait return at once and the fold assertion still fails.
  - A bar that keeps changing makes the wait loop until the 90 s timeout and fails.
  - It hides only a lag of a few frames, which no user can press keys into.
  
  The focus assertion (`expect.soft(inBar).toHaveCount(0)` after 200 ms) is unchanged and now sees a settled bar, so it is if anything stricter.
- ap-references and fp-version-pages: `showTuckedSidebar` only clicks "Show sidebar" when the sidebar is a tucked overlay (`tests/helpers/settings.ts:9-15`), and the T1079 change (`ProjectSidebar.tsx` onMouseLeave and outside pointerdown) makes "tucks when the pointer leaves" the intended behaviour. The hover and focus pictures and the History click are still exercised. Moving the Shift press after the click is right: a mouse click would otherwise clear `:focus-visible`.
- fb-folders (waits for the resize event plus a frame) and fp-export-popover (waits for the one-frame `requestAnimationFrame` focus in `Popover.tsx:258`, the same frame as before): both follow when the app's own focus and resize handling happen, and neither can hide a lasting fault.

### 2. Logs against the records, and the tree
- GATE-4b-logs: pinned 12 passed, snapshot status empty; tsc exit 0, empty log; unit 4,502 passed, 3 expected fail, 3 skipped; guards 38 passed; cargo 283 passed, 3 ignored; full suite 3,008 passed, 4 failed, 259 skipped (37.8 m), exit 1; w07 2 passed (72 and 50 pictures), exit 0; tree-start = tree-end. All of these match VALIDATION.md:8-13 and FIN-4.md.
- FIN-4-final-logs: n3 on d500a12b 12 of 12 failed; this tree before the repair 8 of 12 failed (4 passed); after it 12 of 12 passed, all ten triggers folded; rerun-f1-repaired 23 passed; rerun-f3-all 94 passed, 2 skipped (see finding 4); rerun-f4-apref 9 of 9. All match FIN-4.md.
- **Hashes now against GATE-4b-logs/tree-end.txt** (same roots: src, tests, src-tauri/src, scripts, public, index.html, package.json; `__pycache__` excluded): exactly three files differ, `tests/ap-references.spec.ts`, `tests/fp-version-pages.spec.ts` and `tests/kb-toolbar-stop.spec.ts`. The tree now equals `FIN-4-final-logs/tree-final.txt` byte for byte. Outside those roots, no build input is newer than the gate's start: src-tauri Cargo.toml and Cargo.lock, tauri*.json, build.rs, capabilities, icons, resources, vite.config.ts, tsconfig*, playwright.config.ts, docs/changelog.md. The changelog hash also checks OK inside build.log.
- baseline/after: shots has 72 PNGs plus manifest.json, scenes has 50 PNGs plus manifest.json. All 124 files are byte-identical (`cmp`) to the gate's GATE-4b-w07 output, and the keys of both manifests match the before-manifests (72 of 72 and 50 of 50, none missing, none extra).

### 3. My runs (through `V7/GATE-4-logs/rerun.sh`, logs beside it)
| Label | Tree | Browser | Specs | Result |
|---|---|---|---|---|
| rev-t1031 | current | Chromium | kb-toolbar-stop, ap-references, fp-version-pages | **53 passed, 0 failed, 0 skipped** (n3: all ten triggers folded and checked) |
| rev-t1031-wk | current | WebKit | kb-toolbar-stop, fp-version-pages | **43 passed, 1 failed, 0 skipped**; the failure is (h)(h2) at :312; n3 passed |
| rev-t1031-wk-h2 | current | WebKit | browser-identity + (h)(h2), 5 runs | `browser: webkit` 5 times; (h)(h2) 2 passed, 3 failed |
| rev-t1031-wk-h2-old | d500a12b copy | WebKit | the same | `browser: webkit` 5 times; (h)(h2) 3 passed, 2 failed |
| rev-t1031-wk-h2x20 | current | WebKit | (h)(h2), 20 runs | 15 passed, 5 failed (2 at :304 focus not in the bar, 3 at :308 no focusVisible) |
| rev-t1031-wk-h2x20-old | d500a12b copy | WebKit | (h)(h2), 20 runs | 8 passed, 12 failed (5 at :284, 6 at :288, 1 at :289: the same checks) |

The first WebKit run did not include browser-identity.spec.ts. The later h2 runs did, and printed `browser: webkit`, so the switch works.

### 4. The app (read on disk, never launched)
`src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Writing Software.app`:
- Info.plist reads CFBundleShortVersionString 0.7.0 and CFBundleVersion 0.7.0; the bundle id is `com.folio.writing` and the executable is `folio`.
- `lipo -archs` reads arm64.
- `codesign --verify --deep --strict` passes. The signature is ad hoc, with hardened runtime and no team.
- The binary's date is Dec 17 16:51:57.
- SHA-256 of `Contents/MacOS/folio` is `769e022e3bc0732ed92861445488be21ccf54fbb850fd22d4f3762d484fd4687`. It is the same, once each, in HANDTEST.md B1, NATIVE.md:6, notes/BRIEF-T1032.md:4, HANDOFF.md and VALIDATION.md:22. No other 64-character hash appears in those files.

The build ran with VITE_SC_TRIAL and VITE_SC_DISABLED unset. Its bundle check (build.log): 22 production JS files, no trial markers, the scrolling view's action and text present once each.

### 5. HANDTEST, the checker, the brief
- Line 25 (sheet numbering; file line 147) adds the T1079 step at about 850 wide: Read manuscript, Comments and a section, then the pointer onto the page, and the sidebar goes away. It is clear and does what it should.
- B1 is filled: path, version, date, SHA-256. The version read in Settings is left for FIN-5.
- B3 (decision 30) has five browser cells, all "pass" with numbers; the Mac cells are blank, which is right for FIN-5.
- B4: I read every variant row. **No browser half is blank**: every browser-size variant has pass or unknown, and the Mac-only variants (CS-1.m, CS-2.m1, CS-2.m2) say "n/a: Mac size". CS-9.d is honestly "unknown". The pass cells with caveats (CS-2.a, CS-2.d, CS-4.a, CS-4.d, CS-6.d) answer their questions, and each caveat is an observation for the owner, not a failed answer. The exception is CS-9.c (finding 2).
- `handtestcheck.py`: PASS, with 29 pending cells and 7 OPEN (FIN-4/5) marks.
- `handtestcheck.py --final`: FAIL, as expected at this stage. Every listed item is Mac-side:
  - 29 Mac cells "result not filled". I checked each against the table: in all 29 only the Mac column is blank.
  - 3 Mac variants "after picture not taken" (to be taken by FIN-5).
  - 16 NATIVE.md steps with no result.
  - 7 OPEN (FIN-5) marks in the V1 to V8 Mac halves.
  
  No browser item remains.
- BRIEF-T1032.md:4 and ht-session.sh:10 name the same app path (`<project>/src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Writing Software.app`), and both use `com.folio.writing` and `Contents/MacOS/folio`. See finding 8 for the hash.

### 6. VALIDATION.md and HANDOFF.md: claims against the evidence
- Both keep everything CLAIMED and say plainly that nothing has run in the Mac app. "No app code changed after the gate" is true for the hashed roots and for the build inputs I checked.
- VALIDATION.md:25 says "the three specs repaired last were run in Chromium only". That was true when written; my WebKit runs above now exist, and the record should add them together with finding 1.
- HANDOFF.md:6 "written, tested and built" is fair given VALIDATION.md's open list, which HANDOFF.md points to. Nothing there claims more than the evidence shows, apart from findings 1, 2 and 4.

## What I did not do
I did not launch the app, run the full suite, touch any file except this one, or read the owner's data.
