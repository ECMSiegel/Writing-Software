# Review of SC-13 (T1066), copy review T1071 -- w2c-rev-f (Opus reviewer 0.7.0), 2026-12-17

Verdict: REJECT, for the merge notes and the tests; no lost or misplaced words found. CLAIMED: nothing ran in the Mac app.

Copy reviewed: `/private/tmp/claude-501/s/206278529272/scratchpad/copies/SC-13`. Its `git diff` is byte-identical to `notes/patches/SC-13.patch` (src/App.tsx, src/app/useSectionScroll.ts, new tests/sc-structure.spec.ts). My probe copy: `copies/review-SC-13`. My probe spec is `tests/review-sc13-probe.spec.ts` there; the saved variants (base, SC-10 merged, merged with fixes) are in `copies/review-SC-13-keep/`. Logs: `node_modules/.cache/personal-word-beta/v7/review-SC-13-logs/`.

## What the code does (read against the card)
- **Step 2 (deletion).**
  - `planRemoval` (useSectionScroll.ts:269) notes the caret's section and the viewed one before the deletion. It picks the next section that survives, in `scrollSections` order and skipping the whole selection, or else the previous one.
  - `finishSectionRemoval` (App.tsx) moves the caret only when the caret's section was deleted (a "start" reveal).
  - When only the viewed section was deleted, the caret stays and the view goes to the next section through `scrollToTop`.
- **Undo.** The notice's Undo skips `remountEditors()` only when nothing has changed since the deletion (same revision), so no editor can hold stale text. `onUndone` asks for the restored section to be shown. Cmd+Z goes straight through `undoLast`.
- **Step 4 (split and merge).** `mutate` sets a flag by the undo label, and `select` then asks for a "keep" reveal. This works, but it depends on the label strings.
- **Step 3** was not built: the ruling leaves it for the merge.
- **Temporary stand-ins.** The top bar's `item` and a top-third observer stand in for SC-11 and SC-24 (the notes' merge item 2).
- **Mode off.** Every new path is gated on the mode.

## What I ran (Chromium unless said)
- **Cheap checks.** `npx tsc -b` exits 0. The strict spec type check (sc-structure and my probe) gives no errors. RATCHET and GUARDS: 4 files, 35 passed.
- **The worker's final log** (`SC-13-logs/acceptance-final-2.log`, 03:37) is newer than the last edit (spec 03:35, src 03:27). It shows 35 passed and 0 skipped, so I did not rerun it.
- **Probes on the SC-13 code** (probe1 to probe4): all pass once my own waits were fixed.
  - Deleting a section above the view (caret in 1, view 250 px into 6, delete 3), in pages 100, continuous 100, pages 50, pages 150 and continuous 150: the view moves 0.0 px. A 300 px wheel then moves exactly 300.0. No other section's saved content changes.
  - Other cases, each with every other section byte-identical, the order restored exactly, and typing landing only in the caret's section:
    - the only section deleted and undone;
    - the viewed section deleted and undone five times fast;
    - the caret's section deleted and undone;
    - the last section under a custom header (it stays in that header);
    - split and merge in a long section;
    - Cmd+Z after deleting the viewed section;
    - a PDF beside, with the caret's section (the pane's) deleted and undone.
  - Two behaviours that come from the existing code, not this card:
    - Deleting the caret's section beside a PDF closes the PDF (the split is pruned), and Undo does not bring it back.
    - On SC-13 alone, undoing the deletion of a section above the view jumps to the caret's section. SC-10's (e) fixes that once merged.
- **Fail checks** (on a doctored copy, put back and compared with `cmp`):
  - Without the window's order correction, the drag case and my above-the-view probe go red.
  - With the selection skip removed from `planRemoval`, the card's selection test stays green (finding 3).
- **The base code** (base-failfirst.log): (a) and the caret-deletion case fail (`toBeFocused`). The drag (c) passes in Chromium.
- **SC-10's patch applied on top** (three hunks merged by hand; merged.log):
  - sc-structure 8/8, sc-undo 26/26, and every P-probe passes.
  - My merge probes M1 to M3 fail. They pass on SC-13 alone (unmerged-M.log). See finding 1.
  - With both fixes from finding 1 added, 48/48 pass (merged-fixB.log).
- **WebKit** (`PW_BROWSER=webkit`, with "browser: webkit" from the identity test):
  - The card's drag case fails 4 of 4 runs (webkit.log, webkit-drag.log), and fails on the base code too.
  - At the drop the scroller is reset to 0. This is not a scroll to the caret: with the caret in Section 3 it still goes to 0 (P8b, P9).
  - Once merged, capturing the anchor before `reorder`'s mutate and restoring it a frame later makes all the drag cases pass (webkit-step3.log). One frame is still painted at 0 before the restore.
  - All other probes pass, except a strict top check in M1: the slot's top lands 96 px above the view, because SC-23's "start" reveal puts the first line at the top in WebKit. That belongs to SC-23, not this card.

## Findings: the work list for the repairer (in the copy)
1. **"For the merge" omits the anchor-restore conflict that SC-10's notes name, and SC-10's suggested fix does not cover SC-13's code.**
   - After SC-10, every remount in the mode saves the view (`preserveAnchor`) and restores it a frame later, over SC-13's own placement. Measured with SC-10 merged:
     - **M1.** Caret in Section 3, view in Section 4, delete Section 3: Section 4 stays at -300 instead of starting at the top.
     - **M2.** Caret in 1, view on Section 5 with the view's top in Section 4, delete 5: Section 6 lands at +120, not at the top.
     - **M3.** Split at the caret deep in Section 2: the new section's caret ends 791 px down a 576 px view, out of sight.
   - SC-10's rule (`pendingAnchor.current = null` in `revealSection`) fixes M1 and M3 but not M2, because the "view" place calls `scroller.current?.scrollToTop` directly (useSectionScroll.ts:215).
   - **Done:** "For the merge" tells the merger to clear `pendingAnchor` in `revealSection` and also just before that `scrollToTop`. Add M1 to M3 to tests/sc-structure.spec.ts in the copy (they pass there; take them from my probe file), so the merge can show them red without the two lines and green with them.
2. **The drag case (c) fails in WebKit, and "For the merge" makes step 3 conditional.**
   - **Done:** the notes record the WebKit result: 4/4 failures, the base code fails too, and the scroller is reset to 0 at the drop.
   - **Done:** "For the merge" item 1 makes step 3 unconditional. In App.tsx `reorder` (line 1170), take `anchor()` before `mutate` and call `restoreAnchor` afterwards. It also asks that the drag case pass under `PW_BROWSER=webkit` after the merge.
   - **Done:** the notes say that restoring on the next animation frame leaves one painted frame at the top, so the restore should run before paint or be shown not to flash.
   - Cause not found. The reset happens on the base code too, so the window (useSectionWindow.ts) is the likely owner.
3. **The selection test cannot fail on its own point** (tests/sc-structure.spec.ts:185). With the skip removed, the window's fallback still lands on Section 5.
   - **Done:** start the view inside Section 3 (for example 250 px down) and assert that Section 5's top is at the view's top.
   - Show the test red with the skip removed, and say so in the notes.
   - Add the same top check to the (b) case (line 87).
4. **Fail-first is recorded for (b) only.**
   - **Done:** one line per case. On the base code (a) and the caret-deletion case fail (`toBeFocused`). (c) passes in Chromium (the window's order correction) and fails in WebKit.
   - Include the doctored run that shows (c) can fail.

## What I could not check
- Native Mac WebKit and the built app.
- I did not judge the pictures: the top bar change is SC-11's visible change and goes away when SC-11 is merged.
