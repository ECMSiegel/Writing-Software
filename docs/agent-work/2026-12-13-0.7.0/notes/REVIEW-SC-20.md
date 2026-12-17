# Review of SC-20 (T1026) and T1025 (SC-19) -- w2c-rev-m, Opus reviewer 0.7.0, 2026-12-17

Results CLAIMED: Chromium preview only, nothing ran in the Mac app.

## T1025 (SC-19): approved
- `diff -rq src copies/MERGE8/src`: no difference (exit 0). `cmp` of `tests/sc-stale-write.spec.ts` and `tests/sc-look-only.spec.ts` against MERGE8's: equal. Approved on the ground of T1077's approval (notes/REVIEW-SC-19.md). No re-run of my own.

## SC-20: what I read
- Card (PLAN-SC.md), SC-21 notes lines 44-78 and its verdict, notes/SC-20.md, `tests/sc-scale.spec.ts` in copies/SC-20M (`git status`: only that file, added), `src/editor/useSectionWindow.ts` (the trial log: `requested` stamped at the pick in `recompute`, `ready` at `noteEditor`, a commit row per change of `live`), the three measure logs (every figure in the notes' table matches its log), the 36 pictures' two contact sheets and `boundary-200-continuous-50-light.png` full size.
- Spec tsc (brief's command) on `tests/sc-scale.spec.ts`: exit 0, no output.

## SC-20: what holds
- Same protocol as SC-21 step 5: 200 x 1,500 words, 2560 x 1415, Page view 100 %, 1 + 5 reloads to Section 1's text (same MutationObserver in both modes), 10 + 50 keys 60 ms apart, keydown to next rAF, 200 wheel steps of 1,000 px each settled on 3 still frames, the jump to Section 150 then 200 steps up, 20 one-at-a-time mounts, 25 parks of 20 typed steps, heap = `Runtime.getHeapUsage().usedSize` after two forced GCs (SC-21's own function). Baselines from the same run; the worst of three runs is the one judged in every row.
- Live count: every commit of the live set is logged and checked (largest 24, none over), plus the DOM count after each settled step and after each key.
- Mount boundary: request stamped at the pick (before React renders the body: earlier than SC-21's stamp, so not flattering) to the body's editor hand-up. As in SC-21 it ends before the body's pagination frame; SC-21 put request-to-paginated about 10-14 ms higher (inferred). The notes do not say this.
- Key to frame is quantised at one 60 Hz frame (~17 ms); the notes say so.
- Pictures: one quiet gap (continuous) / a fresh sheet (Page view) at every boundary, nothing twice; I agree.

## SC-20: what does not hold -- the cause of the heap miss is misreported
My probe (copies/review-SC-20, `tests/sc-scale.spec.ts` with two extra cases and the heap function also printing `embedderHeapUsedSize`; log `node_modules/.cache/personal-word-beta/v7/review-SC-20-logs/probe.log`; one worker; load 4.5): `6 passed`, `1 failed` (SC-21's harness case "load 2", below), `7 did not run` (the SC-21 cases after that failure).

| Case (same run) | JS heap (usedSize) | Embedder heap (DOM, not in the limit) |
|---|---|---|
| Today's writer, 6 reloads, caret, 60 keys (SC-20 1) | 18.0 MB | 13.1 MB |
| Today's writer, 1 reload, caret, 60 keys (my P1) | 18.0 MB | 13.1 MB |
| Mode held at one body from the first frame, no caret, no keys, 1 s after load (SC-20 2b) | 17.8 MB | 13.1 MB |
| Mode held at one body from the first frame, caret, the same 60 keys (my P3) | **20.1 MB** | 13.3 MB |
| Mode, 24 live, caret, 60 keys (SC-20 4) | 23.0 MB | 18.9 MB |

- Measured, and confirmed: the miss itself. 24 live = 23.0-23.1 MB against today's 18.0 + 4.1 = 22.1 MB: over by 0.9-1.0 MB. The number of reloads does not move the baseline (P1).
- Wrong: the notes' cause. Case 2b is not matched with the 24-live case (no caret, no typing, measured 1 s after load). Matched (P3), the mode with one body is 20.1 MB, 2.1 MB above today's, so the earlier inference of a ~1.9 MB fixed cost (withdrawn in the notes) was right, and the cost per extra live body is (23.0 - 20.1) / 23 = about 0.13 MB, below SC-21's 0.17 MB. Test 2 agrees: (22.5 - 20.1) / 23 = about 0.10 MB per parked body, the same as SC-20 4's 20 parks without history. What the 2.1 MB is was not traced (inferred: something the mode builds once the writer focuses and types).
- So the plain-English line 9, "The miss: Cause", option (A)'s "5.5 MB (0.23 MB each)" and option (C)'s "about 19 live bodies would fit" are wrong. With ~2.1 MB fixed and ~0.13 MB a body, a cap that fits 22.1 MB is about 16-17 live bodies (inferred).
- Not said anywhere: the heap measure (SC-21's too) counts the JS heap only; the DOM sits in the embedder heap, which grows 13.1 -> 18.9 MB (+5.8 MB) at 24 live. SC-21 called its figure "DOM included": inferred from the CDP fields, it was not. The limit and the measure use the same quantity, so the pass/miss is like for like, but the owner should know the total extra at 24 live is about 10.8 MB (JS 5.0 + DOM 5.8), not 5.
- SC-21's harness case "load 2" timed out once here (`page.waitForFunction` at `tests/helpers/scTrial.ts:44`; not traced), so SC-21's 0.17 MB was not re-measured on this Mac. Not SC-20's file; for the coordinator.

## Second probe: heap in stages (does the gap depend on typing?)
Log `review-SC-20-logs/probe2.log`, `3 passed (47.7s)`. Same run, JS heap after GC, MB:

| Stage | Today's writer | Mode, one body from the first frame | Mode, 24 held |
|---|---|---|---|
| Loaded (1 s; 4 s for one body: 17.8 both) | 15.2 | 17.8 | 20.4 |
| Caret placed | 16.4 | 18.6 | 21.7 |
| 60 keys | 18.1 | 20.0 | 23.1 |
| 240 keys | 18.7 | 20.6 | 23.6 |

- Typing grows all three alike (about 1.5 MB for the first 60 keys, 0.6 for the next 180): not a cost of the mode.
- At every stage the mode with one body is 1.9-2.6 MB above today's, and 24 held is 4.9-5.3 MB above today's: **the miss (about 0.8-1.2 MB over today's + 4.1) holds at every stage**, whatever is typed. Per extra live body (24 held minus one body) / 23: 0.11-0.135 MB.
- So the miss comes from a cost of the mode that does not depend on the live count (about 2 MB, not traced), not from heavier bodies. SC-20's 2b (17.8) was a loaded-only figure compared with today's after caret and 60 keys (18.0). Inferred: a cap that fits 22.1 MB is about 16-17 live bodies; removing the ~2 MB fixed part would fit 24.

## Verdict on T1026
Rejected: the measurement is sound and the miss is right (reproduced: 23.0 against 22.1), but the cause, plain-English line 9 and options (A) and (C) given to the owner rest on an unmatched baseline (2b). Repair list in the board note.

## Second look after the repair (T1026 back in review), 2026-12-17
Read: notes/SC-20.md "Repair" and "The miss", the heap rows and line 9; `tests/sc-scale.spec.ts` in copies/SC-20M (changed 10:48:44; `measure-r5.log` began 10:48, after that change: `9 passed`, `1 skipped`, MEASURE-EXIT=0); run 5's stage lines.
1. Playwright's script. Today's case never called `liveIds` or `parkedNow` in runs 1-4, and still does not. The mode cases did, through `locator.evaluateAll`. Now every live-id and count read is `page.evaluate` (spec lines 29-32 and 138); no `evaluateAll` is left. The only locator calls in the memory cases are `caretAtEndOfFirst`'s click, and that is the same in all three variants. My own probe confirms the effect without depending on their reading. In P6, the "loaded" stage was read before any `liveIds` call and gave 20.4 MB, run 5's clean figure exactly. Later stages, read after `liveIds`, ran 0.5 MB high (21.7 against 21.2). P4's loaded stage, read after a `liveIds` poll, was 17.8 against a clean 17.3. Today's writer is 18.0-18.1 in every run, mine included. So 23.0-23.1 held about 0.4-0.5 MB of the test's own, and the clean miss after the keys is 22.6 against 22.2 (case 4: 22.5 against 22.1). I did not re-run: my log already separates the effect.
2. Matched points. "SC-20 2b" now runs one body of steps for all three variants (`openHeld`, heap loaded, `caretAtEndOfFirst`, heap, `keysToFrame` + `keysLanded`, heap). Holding the live set from the first pick makes the stages comparable. This holds.
3. The owner's sentence (line 9). 22.6 against 22.2 and about 0.13 MB a live section are measured. "However many sections are live" is inferred from two points (1 and 24 live). The 0.4 MB is the protocol's point after the keys. Right after opening the miss is 1.1 MB (20.4 against 19.3), and 0.7 MB with the caret placed. "The miss" and option (A) both give this range, but line 9 does not.
Verdict: approved. The measurement is sound and honestly reported in the notes. At the gate, the owner should hear "0.4 MB after typing, 1.1 MB right after opening", with the fixed part marked as inferred.
