# CI-3r -- Reproduce the runner's timing here, and list the whole class (T787, fu3-r)

Status: done, in review. CLAIMED, not VERIFIED. No file under `tests/` or `src/` changed; no tracked file changed.

## What I built (`docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/`)
- `timing.js` -- the doctoring script. Two modes, chosen by `CI_TIMING` at injection time:
  - `selection:<ms>`: a window capture listener stops every `selectionchange` (document or text-field target) and
    re-dispatches a fresh one on the same target `<ms>` ms later (CI-2a's trick, for every event, not just one click).
  - `raf:<ms>`: `requestAnimationFrame` is wrapped: each callback waits `<ms>` ms on a timer, then runs in the next
    real frame; `cancelAnimationFrame` cancels it at either stage.
  - Marker: `window.__ciTiming = { mode, ms, held, delivered, rafs }`.
- `inject.py` -- after `npx vite build --outDir "$PW_OUTDIR"`, puts `<script>window.__ciTimingMode=...;<timing.js></script>`
  as the first child of `<head>` in `$PW_OUTDIR/index.html` (classic inline script: runs before the app's module
  script). Refuses a meta CSP (the built page has none: `index.html` holds only charset, viewport and title), refuses a
  page already doctored, `CI_TIMING=off` leaves the page as built.
- `run.sh` -- one slot run: build, inject, `CI=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- --retries 0 --trace
  retain-on-failure --output node_modules/.cache/personal-word-beta/v6/CI-3r-out-<name> <args>`, through the root's
  own `scripts/test-slot.sh` (works from the shared tree or the clone; the locks live under the shared `node_modules`).
- `probe.config.ts` + `probe.spec.ts` -- the marker probe (runs only the probe, with the project's own config and
  server): reads `window.__ciTiming`, measures how late a page-made `selectionchange` and a rAF callback arrive, and
  checks `cancelAnimationFrame` still cancels.
- `failures.py` -- lists a list-reporter log's failed tests with their messages (`--locs`: `file:line` only).

## The marker probe (from the clone at 37086b5; logs `v6/CI-3r-logs/probe-*.log`)
```
probe off:          {"selectionLate":4.2,"rafLate":8,"cancelledRan":false,"marker":null}
probe selection:40: {"selectionLate":54.2,"rafLate":0.7,"cancelledRan":false,"marker":{"mode":"selection","ms":40,"held":1,"delivered":1,"rafs":0}}
probe raf:40:       {"selectionLate":4.7,"rafLate":43.8,"cancelledRan":false,"marker":{"mode":"raf","ms":40,"held":0,"delivered":0,"rafs":6}}
```
All three passed (1 test each). Fail-first for the probe: the `off` run's figures (selection 4.2 ms, rAF 8 ms,
marker null) are what the doctored assertions (marker mode/ms, lateness >= the delay) would fail on; the doctored
runs show 54.2 ms and 43.8 ms against a 40 ms delay.

## Card says / code says (Decision 9)
- Card: the clone lives under `node_modules/.cache/personal-word-beta/v6/CI-3r-scratch/`. Code: Node 25.5 refuses
  to strip TypeScript types for any file under `node_modules` (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` on the
  clone's `playwright.config.ts`; logs `v6/CI-3r-logs/cal-*.log`, the first calibration, all void). That clone stays
  in place, unused. The runs use a second clone at `37086b5` outside `node_modules`:
  `/private/tmp/claude-502/s/133683773634/scratchpad/CI-3r-clone` (this session's scratchpad; `node_modules`
  symlinked to the shared one, so the slot locks and `dist-2` are the shared ones). Coordinator told by `msg`.
  `sweep.sh` hard-codes that path; a reboot can clear it. To recreate it:
  `git clone --no-hardlinks -q "<project>" /private/tmp/claude-502/s/133683773634/scratchpad/CI-3r-clone && cd "$_" && git checkout -q 37086b5`
  then `ln -s "<project>/node_modules" node_modules`; the prebuilt page:
  `npx vite build --outDir "<project>/node_modules/.cache/personal-word-beta/v6/CI-3r-scratch/dist-37086b5" --emptyOutDir`.
  Drivers (scratch, not deliverables): `v6/CI-3r-scratch/calibrate2.sh`, `sweep.sh`.
- On this Mac one `vite build` took 13 to 25 minutes (load average 200 to 930 during this card, other agents'
  builds and unit runs plus Codex/ChatGPT; 273 runnable processes at 00:54). So the clone is built ONCE into
  `v6/CI-3r-scratch/dist-37086b5` and `run.sh` copies that page into the slot (`CI_TIMING_DIST`) instead of
  building per mode.

## Calibration
Files: `hs11-font-focus`, `fp-note-peek`, `my-toolbar`, `fp-quiet-scroll`, `my-toolbar-more` and the OLD Backspace
test (`git show 570c181:tests/ap-switch.spec.ts` as `tests/ap-switch-old.spec.ts`, in the clone only), 56 tests,
3 workers, `CI=1 --retries 0`. Logs `v6/CI-3r-logs/cal2-<mode>.log`. Runner's messages to match: old Backspace
`toHaveCount` 5 vs 6; `my-toolbar:8` `strong` "opening paragraph" not found; `hs11:81` getSelection "" vs "Beta";
`fp-note-peek:43` a collapsed caret at offset 2 vs "Evi"; `fp-quiet-scroll:103` data-scroll-top true at the top,
`:147` data-scroll-bottom false at the top; `my-toolbar-more:49` Align right `aria-checked` false.

| mode | result | known cases reproduced (runner's message) | plain tests |
|---|---|---|---|
| off | 56 passed (4.7m) | none (baseline green) | all pass |
| selection:15 | 3 failed, 53 passed (5.8m) | old Backspace Chicago + APA (5 vs 6); my-toolbar:8 ("opening paragraph" not found) | all pass (hs11 click-then-type, the other 53) |
| selection:40 | 3 failed, 53 passed (5.1m) | the same 3 | all pass |
| selection:100 | 3 failed, 53 passed (7.5m) | the same 3 | all pass |
| raf:15 | 56 passed (5.1m) | none | all pass |
| raf:40 | 56 passed (4.8m) | none | all pass |
| raf:100 | 56 passed (2.1m) | none | all pass |

That first table ran with the Mac at load average 200 to 900 (one Playwright step took hundreds of ms, longer than
the hold). Rounds 2 and 3 ran with the Mac quieter (round 2 around 01:39, round 3 at load about 1 to 13; each
run 1.1 to 1.2 minutes instead of 5 to 7). Logs `cal2-selection-250`, `cal2-raf-150`, `cal2-raf-250`,
`cal2-selection-400`, `cal3-<mode>`:

| mode | quiet-Mac result | failures (all with the runner's message unless said) |
|---|---|---|
| selection:15 | 3 failed, 53 passed | old Backspace x2; hs11:81 received "eta" (NOT the runner's "") |
| selection:40 | 3 failed, 53 passed | old Backspace x2; my-toolbar:8 |
| selection:100 | 4 failed, 52 passed | old Backspace x2; my-toolbar:8; fp-quiet-scroll:103 (a frame flag: not selection) |
| selection:250 | 5 failed, 51 passed | old Backspace x2; hs11:81 received "" (runner's); my-toolbar:8; fp-quiet-scroll:103 |
| selection:400 | 5 failed, 51 passed | old Backspace x2; hs11:81 received "a" (not the runner's); my-toolbar:8; fp-quiet-scroll:103 |
| raf:15 | 56 passed | none |
| raf:40 | 1 failed, 55 passed | fp-quiet-scroll:103 |
| raf:100 | 2 failed, 54 passed | fp-quiet-scroll:103; fp-quiet-scroll:159 (Prose issues, "data-scroll-bottom at the top": same mechanism, not seen on the runner) |
| raf:150 | 3 failed, 53 passed | fp-quiet-scroll:147; :159; my-toolbar-more:49 Reduce Motion on, at line 61 (`.is-continuous` not visible: the Page-view step, not the runner's Align step) |
| raf:250 | 2 failed, 54 passed | fp-quiet-scroll:103; :147 |

Quiet-Mac baseline, undoctored (`cal-off-quiet.log`, load about 3 to 4, the five files without the old test,
`--repeat-each 3`): **150 passed (5.1m)** -- so `fp-quiet-scroll:103` does not fail undoctored here. Why it failed
under selection mode (100, 250, 400 ms), which cannot delay a rAF, is NOT explained; its raf failures (40, 100,
250) stand, but its attribution to the frame alone is therefore not clean. (This run also left the slot's page
undoctored.)

Plain tests passed at every delay (hs11's click-then-type and Space tests, fp-note-peek's other 8, the rest).
Each doctored run catches a different random subset of the known cases (a held event or a late frame lands
before or after the test's next step by chance), so no single run reproduces all of them, at any delay.

Chosen for the sweeps:
- **selection:250** -- the only selection delay that reproduced all three selection cases it can reach with the
  runner's exact messages (Backspace 5 vs 6, my-toolbar:8, hs11:81 ""). It is above ProseMirror's 20 ms focus
  timer, so each sweep failure is re-run alone at selection:15 as well (fails there too = lag; only above 20 ms =
  possibly a focus-timer artefact).
- **raf:150** -- reproduced the most raf-type cases in one run (:147, plus the class member :159 and the
  my-toolbar-more test); :103 failed at 40, 100 and 250. CI-3a's fail-first used the same 150 ms.
- Not reproduced at any delay: `fp-note-peek:43` (see below), and `my-toolbar-more:49`'s runner step (Align right
  `aria-checked` false after Enter) -- its Align menu does focus its checked row in a rAF
  (`src/toolbar/groups/align.tsx:39`), so raf mode can reach it, but it did not in these runs.
  **The sweeps' completeness is therefore unproven**: a test of the class can pass a single doctored run by chance.

Not reproduced by selection mode at first, under load: `hs11:81` and `fp-note-peek:43`. Why (from the tests and
ProseMirror's code; inferred, not traced):
- `hs11:81` fails only if the last Shift+ArrowLeft's `selectionchange` is still held when `pointerClick` runs
  (the click's focus makes ProseMirror write its own, stale, collapsed selection back). Between them the test
  does a locator round trip (`sizeBox(page).inputValue()`); on this loaded Mac that round trip alone outlasts the
  hold. The doctoring delay has to exceed the test's own step time, which here is load-dependent.
- `fp-note-peek:43` is ProseMirror's 20 ms focus timer: the test clicks (focus), then sets "Evi" with
  `setBaseAndExtent`; if that happens before focus + 20 ms, the timer puts ProseMirror's caret (the click's,
  offset 2) back. That needs the TEST to be faster than 20 ms between click and evaluate, which the runner was and
  this Mac is not; holding `selectionchange` does not make the test faster.

## Whole-suite runs
Both on the clone at `37086b5` (the old Backspace test moved out of its `tests/` first: `git status` in the clone
shows only the `node_modules` link), 3 workers, `CI=1 --retries 0 --trace retain-on-failure`, traces in
`v6/CI-3r-out-<run name>`. Alone-runs: every failing `file:line`, 1 worker, `--repeat-each 2`, undoctored, at the
sweep's delay, and (selection) at 15 ms, below ProseMirror's 20 ms focus timer.

### Selection sweep -- selection:250 (`v6/CI-3r-logs/sweep-selection-250.log`, read in full)
**21 failed, 200 skipped, 1610 passed (36.7m).** Alone-runs: `alone-sel-off.log` **46 passed (2.0m)** -- every one
passes undoctored; `alone-sel-selection-250.log` 34 failed, 12 passed; `alone-sel-selection-15.log` 19 failed, 27
passed. Per test, failures out of runs [selection:250 / selection:15]; sweep message in brackets:

**(A) Editor selection lag** (the test acts or reads before the editor has read the page's selection):
| test | alone [250 / 15] | sweep message |
|---|---|---|
| `ed-doc-ends.spec.ts:60` Cmd+End / Cmd+Home | 2/2, 2/2 | poll of the editor's caret times out (line 37) |
| `ed-doc-ends.spec.ts:72` Shift+Cmd+End / Home | 2/2, 2/2 | same |
| `ed-open-note.spec.ts:36` | 2/2, 2/2 | editor selection.from 16, expected 1 (line 43) |
| `my-toolbar.spec.ts:8` (runner, run 1) | 2/2, 2/2 | `strong` "opening paragraph" not found (line 43) |
| `my-tables.spec.ts:295` real paste after a click in a `th` | 2/2, 2/2 | table texts changed: the paste landed at the old caret (line 315) |
| `w9-fonts.spec.ts:74` | 2/2, 1/2 | "Trebuchet MS" option still listed after `editor.click()` (line 188) |
| `my-images.spec.ts:192` End, Shift+ArrowLeft | 1/2, 1/2 | page selection "" expected "." (line 224) |
| `assets.spec.ts:161` Toggle header row | 1/2, 0/2 | 3 `th`, expected 0 (line 206) |
| `assets.spec.ts:219` | 0/2, 1/2 | cell "Alpha", expected "Alpha Plus" (line 277) |

**(A2) UNPROVEN: member or focus-timer artefact** -- fails only above ProseMirror's 20 ms focus timer (0 of 2 at
15 ms, a thin sample): with a hold that long, the post-focus check runs before the editor has read the new
selection and puts its old caret back for good, which the runner may never do. (`my-toolbar:8` cannot vouch for
these: it fails at 15 ms too.)
| test | alone [250 / 15] | sweep message |
|---|---|---|
| `my-format.spec.ts:65` and `:95` (2 tests each) | 4/4, 0/4 | highlight / colour span on "quick" not found (lines 77, 104) |
| `my-keys-writer.spec.ts:4` | 2/2, 0/2 | `strong` "opening paragraph" not found (line 13) |
| `my-split-merge.spec.ts:61` | 2/2, 0/2 | new section text "", expected "beta" (line 45) |
| `writing-aids.spec.ts:23` | 2/2, 0/2 | `p` 2 has `current-line`, not `focus-dim` (line 49); its poll (lines 37-46) reads the PAGE selection, not `el.editor.state.selection` |

**(F) Picture node selection, not traced:** `my-read-contents.spec.ts:63` paged + continuous [4/4, 4/4]: the
just-inserted image's caption box hidden (line 47), the editor's node selection lost; it also fails under raf
mode (below), so it may be an effect of the doctoring rather than the runner's lag.

**(A3) Lag by its message, failed in the sweep only** (0/2 at both delays alone): `command-palette.spec.ts:183`
("hello worldX", expected "hello woXrld": typed at the old caret), `ed-redo.spec.ts:257` case (g) ("xOpening
words.", expected "Opening words.x": typed at the old caret; it also presses `End`, a scroll on a Mac, CI-2a).

**(B) Doctoring artefact, not a member:** `pv-policy.spec.ts:90` (2/2, 2/2) -- it lists CSP violations under the
policy of `tauri.conf.json`, and the injected inline `<script>` is one (`"script-src-elem inline"` in the diff).
It fails under every mode, for that reason only.

**(C) Load flake, not reproduced alone:** `layout.spec.ts:126` (90 s timeout waiting for the "Sidebar width"
separator at line 174; 0/2 at both delays; on the busy-Mac list), `ed-read-peek.spec.ts:34` (Tab to a number in
Read view, no peek; Read view has no editor caret; 0/2 at both).

No next-frame flag or menu-focus failures in this sweep. Known members this sweep did NOT catch: `hs11:81`
(caught in calibration at this delay, with the runner's message) and `fp-note-peek:43` (no mode reproduces it).
Sent to the coordinator by `msg` (#3453) when sorted.

### Raf sweep -- raf:150 (`v6/CI-3r-logs/sweep-raf-150.log`, read in full)
**24 failed, 200 skipped, 1607 passed (41.5m).** Alone-runs (22 locations, `--repeat-each 2`):
`alone-raf-off.log` **50 passed (14.6m)** -- every one passes undoctored; `alone-raf-raf-150.log` **50 failed** --
every one fails again doctored, 2 of 2 (deterministic at this delay).

**(D) Next-frame state read at once** (the app updates it in a rAF; the test reads it once, straight after acting):
- `fp-quiet-scroll.spec.ts:147` (runner, run 1) -- "fragment panel data-scroll-bottom at the top" (CI-3a).
- The page-spacer count (or the repeated header-row copies) read once right after Page view is turned off,
  expected 0, received 1 to 13. Pagination runs in a rAF and re-checks in up to two more
  (`src/editor/pagination.ts:293-305`, read): `rp-units.spec.ts:47` (line 59), `rp-code.spec.ts:115` (line 127),
  `rp-lists.spec.ts:143` (line 159), `rp-lists.spec.ts:586`, `:605`, `:631` (shared helper, line 501),
  `rp-quotes.spec.ts:133` (line 147), `rp-tables.spec.ts:699` (line 709), `rp-tables.spec.ts:1050` (`copyCount`,
  line 1055). Every code frame checked.

**(E) A menu's or popover's own focus landing late** (it focuses in a rAF):
- `fp-export-popover.spec.ts:88` -- Escape did not close the Export popover (line 93): Escape was pressed before the
  popover's first row took focus (`src/export/ExportMenu.tsx:103`, inferred).
- `t10-dropdown-label.spec.ts:63` -- the Typeface button not focused after a keyboard choice (line 75; inferred).

**(F) Picture node selection, mechanism not traced** (also fails under selection mode; may be an effect of the
doctoring rather than the runner's lag): `ed-caption-keys.spec.ts:50` (no `ProseMirror-selectednode` after
clicking the picture, line 72), `my-read-contents.spec.ts:63` both variants (the caption box goes, then a 90 s
timeout at `caption.press("Enter")`, line 50).

**(B) Doctoring artefacts, not members** (tests that rightly depend on a rAF running before the next paint, which a
real browser guarantees however slow it is, or that measure timing):
- `pages-gap.spec.ts:119` (three zooms) and `:243` -- count painted frames with the caret in a page gap; a 150 ms
  timer before each rAF makes the layout miss painted frames, which never happens in a real browser.
- `rp-tables.spec.ts:559` (per-key timing samples, 199 of 200), `rp-footnotes.spec.ts:473` ("steadiness and cost",
  240 s timeout with every frame 150 ms late).
- `sb-motion-fragment.spec.ts:70`, `:88` (count motion frames), `writing-aids.spec.ts:160` (opacity mid-transition
  within 300 ms).
- `pv-policy.spec.ts:90` (the injected inline script, as above).

Known members this sweep did NOT catch: `fp-quiet-scroll:103` (caught at raf 40, 100 and 250 in calibration) and
`my-toolbar-more:49` (raf:150 in calibration failed it, but at its Page-view step, line 61, not the runner's Align
step). Sent to the coordinator by `msg` (#3456) when sorted.

## The class, short form (both sweeps; members only)
Both lists are LOWER BOUNDS: each sweep missed a known member (selection: `hs11:81`; raf: `fp-quiet-scroll:103`).
- Editor selection lag: ed-doc-ends:60, :72; ed-open-note:36; my-toolbar:8; my-tables:295; w9-fonts:74;
  my-images:192; assets:161, :219; command-palette:183; ed-redo:257(g); plus hs11:81 and the old ap-switch:199
  (calibration). Unproven (only above 20 ms): my-format:65, :95; my-keys-writer:4; my-split-merge:61;
  writing-aids:23.
- Next-frame state: fp-quiet-scroll:103, :147, :159 (calibration); rp-units:47; rp-code:115; rp-lists:143, :586,
  :605, :631; rp-quotes:133; rp-tables:699, :1050.
- Menu focus late: fp-export-popover:88; t10-dropdown-label:63; my-toolbar-more:49 (runner).
- Not traced (picture node selection): ed-caption-keys:50; my-read-contents:63.
- Not reproducible here: fp-note-peek:43 (test faster than the 20 ms focus timer).

## Checks
- Marker probe: 3 of 3 modes passed (above).
- Known tests fail with the runner's messages (Calibration): old Backspace, my-toolbar:8, hs11:81 (selection:250),
  fp-quiet-scroll:103 and :147 (raf); plain tests pass at every delay.
- Both whole-suite runs done, logs read in full; every failure sorted with its alone-runs (undoctored all pass:
  46/46 and 50/50).
- No tracked file changed: `git status --short tests src` in the shared tree shows only other tasks' files; the
  clone's `git status` shows only its `node_modules` link.

## Mac-only check
None (test tooling only, nothing in the app changed).

## Document lines
None.

## How to run (coordinator's final check)
From the project root (the shared tree after the fixes, or any clone OUTSIDE `node_modules`), one command per
mode; extra arguments go to Playwright (spec files or `file:line`, `--workers`, `--repeat-each`, `-g`):
```
"docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/run.sh" selection:250 final-selection --workers 3
"docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/run.sh" raf:150 final-raf --workers 3
"docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/run.sh" off final-off --workers 3
```
Each takes a test slot itself (do not wrap it in `test-slot.sh`), builds into the slot's `$PW_OUTDIR` (or copies
a prebuilt page when `CI_TIMING_DIST=<folder>` is set), injects, and runs `CI=1 ... --retries 0 --trace
retain-on-failure --output node_modules/.cache/personal-word-beta/v6/CI-3r-out-<name>`. Run it in the
background with a log, e.g. `> node_modules/.cache/personal-word-beta/v6/<card>-logs/final-raf.log 2>&1`.
Prove the injection first (about 1 minute):
`"docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/run.sh" raf:150 probe --config "$PWD/docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/probe.config.ts" --workers 1`.
List the failures: `python3 docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/failures.py <log>` (`--locs` for an
alone-run list). Expect `pv-policy.spec.ts:90` to fail under every doctored mode (artefact, above).
A doctored run catches each member only by chance (see Calibration), so a fix is best checked by running the
fixed files doctored with `--repeat-each 5` or more, not by one green whole-suite run.

## What the harness cannot model
- **A test that is faster than the app.** The runner's `fp-note-peek:43` needs the test to set a selection
  within 20 ms of the click's focus, before ProseMirror's focus timer; the harness can only make the app later,
  not the test faster, and this Mac's Playwright round trips are slower than the runner's. Not reproduced.
- **Load.** On this Mac the delay that catches a case depends on how long the test's own steps take; with the Mac
  at load 200 to 900 nothing below 100 ms reproduced `hs11:81`; quiet, 15 ms did (with another message). Each
  doctored run catches a random subset; one green doctored run proves nothing about a single test.
- `raf` mode delays only `requestAnimationFrame` callbacks: not scroll or `ResizeObserver` delivery, CSS
  transitions and animations, timers, React effects or the browser's own frames. A flag set in a `setTimeout`, a
  `ResizeObserver` callback or an effect is not made late.
- `selection` mode delays every `selectionchange` by the same amount; the runner (CI-2a's traces) reordered one
  event against the next input, unevenly. A hold above 20 ms also outlasts ProseMirror's post-focus check, which
  the runner may or may not do (see A2).
- **Late focus** that does not go through a rAF (a menu focusing in an effect or a timer) is not modelled; the
  Align menu's own focus is a rAF (`src/toolbar/groups/align.tsx:39`), so raf mode could reach `my-toolbar-more:49`,
  but in calibration it never reproduced the runner's Align step (raf:150 failed that test at its Page-view step).
- Tests that themselves wait on `requestAnimationFrame` inside `page.evaluate` are delayed with the app, which
  hides a late frame from them (correctly, for a double-rAF wait).
- The injected script is itself an inline script, so any test that audits the page's scripts or its CSP
  (`pv-policy.spec.ts:90`) fails under every doctored mode.
- Chromium only (headless shell); WebKit and the Mac app are not modelled.
