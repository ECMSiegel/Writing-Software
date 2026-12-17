# SC-10b (T1074) -- No jumping frames when a delete, merge or undo reloads the sections
Agent `w2c-opus-k` (Opus 5.5), 2026-12-17. CLAIMED, never VERIFIED: Chromium and WebKit in the browser preview only, nothing run in the Mac app.

**Where the work is.** Only in `/private/tmp/claude-501/s/206278529272/scratchpad/copies/MERGE2`, the merged tree (SC-9, SC-11, SC-11b, SC-23b and the repaired SC-10).

**Copies, all outside the project:**
- `copies/MERGE2-before`: an rsync of MERGE2 made before any edit and not touched since. It is the comparison copy and the merge base.
- `copies/SC10b-diag` and `copies/SC10b-diag2`: logging copies.
- `copies/SC10b-ff`: MERGE2-before's source plus the new specs.
- `copies/SC10b-doc`: the final code with the window's correction put off by one frame (refreshed from MERGE2 for `doctored2.log`; only `useSectionWindow.ts` differs).

**Logs:** `node_modules/.cache/personal-word-beta/v7/SC-10b-logs/`.

## What the card said, and what the runs show
The card: after a delete, a merge or an undo of a deletion, painted frames move the text at the top by 64 to 352 px (tests/sc-steady.spec.ts:367, both layouts).

### The 64 to 352 px moves were never painted
The sampler read them before the correction.
- sc-steady's sampler made one ResizeObserver before the edit. Observers are notified in the order they were made. A reload makes the window's observer anew, so after a reload the sampler's observer is the older one and reads before the window's correction in the same frame.
- `diag1.log` (old sampler, Page view, Section 10 deleted): frame 26 reads scrollTop 19040, with Section 18's text at the top. The same frame's correction puts scrollTop at 20008 before paint (`correct`, delta 968: Section 15 drawn at 2024 px against its 1056 px estimate).
- `diag2.log`: the same scenes with an observer made anew every frame. It is always the newest, so it reads just before paint. Result: 0 moved frames for delete, undo and merge, in both layouts, Chromium and WebKit.

### What was painted
1. **Two frames with no text at the top after every reload** (`diag2.log`, every reloading scene, both browsers; for example Page delete frames 5 and 6, undo 3 and 4, merge 19 and 20).
   - Cause: the new window's first commit makes live only the sections at the top of the manuscript (by estimate, at scrollTop 0).
   - The anchor is then restored onto place-holders.
   - The sections in view are made live one frame later and committed after that frame's paint.
2. **Found after fixing 1: text drawn up to 648 px off for one or two frames** (`final.log`, Page view, a second merge in a row).
   - Cause (`diag3.log`): a new body is drawn one sheet tall until its pages are counted in a later frame.
   - The restored anchor was the first slot reaching into the view (SC-10's `anchor()`). Here that was Section 19, whose top lay 1,616 px above the view, while the text at the top was Section 21's.
   - In that frame Section 19 was 1,056 px tall instead of 2,144, so Section 21's text was drawn 648 px too high (`kTop` 8 against 656) until the pages were counted.
   - First tried: the first section whose top is in view. That fails the other way (`final2.log`): when the text at the top belongs to the section straddling the view's top, it lands 146 to 320 px off.
   - Settled: the anchor is the first section in view whose own text reaches into the view.

### The coordinator's two readings
- **Reading (1), the delete, is right.**
  - LIVE_CAP is 24 of the 40 sections, so Section 10 is live with the view near Section 19.
  - `mutate`'s stale check (`!after`) then reloads every editor whenever a live section without the caret is deleted.
  - Shown by test: (f) fails on the untouched code because the caret's editor is replaced.
  - Inferred, not tested: the reload also drops every live section's typing history, because SC-9's keeper destroys the editors of an old epoch.
- **Reading (2), that the measured heights matter, is partly right.**
  - The 64 to 352 px of the card were not painted: those corrections land before paint.
  - But a reloaded body is drawn one sheet tall until its pages are counted, two frames later. That lag is what drew the 648 px frames above.
  - I did not carry heights; that would touch the slot's height or style, where SC-14 works. Instead the anchor is chosen so that the text at the top holds. What remains is under Limits.

## What changed (MERGE2)
1. **The in-view sections stay live across a reload, and the restore anchors on the text at the top.**
   - `src/editor/useSectionWindow.ts`: new `inView()`. It lists each slot drawn in the view, with its top against the view's top and whether its own text reaches into the view.
   - `src/editor/SectionSlots.tsx`: `ScrollerApi.inView()`, handed up with the rest.
   - `src/app/useSectionScroll.ts`, `preserveAnchor`:
     - The anchor is the first in-view section whose text reaches into the view. Otherwise it is `anchor()`, as before.
     - The in-view ids that are not already in `keep` are added to `keep`, so they are live in the replacement window's first commit and protected from its first recompute (which still runs at scrollTop 0).
   - `src/app/useSectionScroll.ts`, `onScroller`'s restore frame:
     - It releases exactly the ids added, even when it skips the restore. Leaving the mode releases them too.
     - It restores the first of the anchor and the in-view sections that is still in the project, because a merge or a deletion can remove the chosen one.
   - Unchanged: `anchor()`, `restoreAnchor()`, the rAF restore and how `pendingAnchor` is cleared.
2. **Deleting a section without the caret no longer reloads** (`src/App.tsx`, `mutate`'s stale check).
   - In the mode, a removed live section reloads only when it holds the caret or a split pane names it. That is the set before SC-10.
   - A section whose text changed still reloads, whoever holds it. The epoch, the write guards and `editorFor` are untouched. The coordinator agreed to this in reply to #5759, with conditions; my advisor's earlier "leave the stale check alone" is set aside on that basis.
   - Why it is safe: removing the section removes its slot, which revokes its mount. writerBridge's `stale()` drops any write for an entry the project no longer has (reason "entry") or for a revoked mount ("mount"). SC-9's keeper destroys the editor ("removed"). The unit tests for those drops are "SC-7 guards on every handler" in `src/app/writerBridge.test.ts` (for example the `reason: "entry"` case).
3. **Tests.**
   - `tests/sc-steady.spec.ts`, sampler: it makes its observer anew every frame and looks the scroller up at every read. Nothing else in the spec is loosened, and the 2 px threshold stays.
   - `tests/sc-steady.spec.ts`, the edit scenes:
     - Absolute check: in every painted frame from the edit until settled, the text block that was at the top is drawn within 2 px of where it was. A frame where it is not drawn fails. The moved-frame check is kept as well.
     - Each scene logs its scroller count. Delete must not reload; undo and the new merge must.
     - The original "Section 11 merged into Section 10" is kept, with reload left open (it does not reload in continuous view). A second merge is added: the two sections just above the view, asserted live, which reloads in both views.
     - The test runs at a second zoom: Page 75%, continuous 125%.
   - `tests/sc-undo.spec.ts`: new SC-10b (f), (f2) and (f3), described under "New and changed titles".

**Line caps:** App.tsx is 2376 of 2394. No other file in `fileSizeBudget.json` changed.

## The coordinator's three conditions (#5759 reply)
1. **The new sampler can still fail.**
   - `doctored2.log`: SC10b-doc (the final code and the final spec, with `requestAnimationFrame(correct); // DOCTORED` in the window's ResizeObserver) runs the whole sc-steady spec. Result: `11 failed, 9 passed`, in both layouts. (`doctored.log`, an earlier spec on earlier code, gave the same 11 and 9.)
   - Page view edit-scene failures (100% and 75%): undo `off [[6,112],[13,-104],...]`, moved `[[6,-1048]]`, "Section 11 merged into Section 10" `[[5,-104],[7,-208],...]`, the added merge `[[5,1328],[7,1664],...]`, split `[[5,-80],[7,416],...]`.
   - Continuous view edit-scene failures (100% and 125%): undo `[[18,140]]` and `[[5,9]]`, the added merge `[[16,-68]]` and `[[16,177]]`, split `[[7,-40],[17,-40]]`.
   - Also failing: End then a click (Page and continuous), momentum (Page), and scrolling by hand (all four layouts: 2 frames of sections against the scroll).
   - The 9 that passed:
     - momentum (continuous);
     - the writer's own input (both views);
     - a second click (both views);
     - the four "frame by frame" cases.
   - So the sampler's `drive` path (frame by frame) has not been seen red with this doctor. SC-23b showed it red with the base file (`failfirst2.log` of SC-23b), and its reading is unchanged apart from the fresh observer.
   - The delete scene passes on the doctored copy: with no reload, SC-23b's layout effect corrects the deletion in the deleting commit, not in the ResizeObserver.
   - Whole sc-steady with the new sampler on the final code: below.
   - `diag1.log` and `diag2.log` are the evidence that the old readings were not painted.
2. **The 2 px threshold is kept, and a frame with no text at the top fails.** Nothing else in the spec is loosened.
3. **A removed section without the caret cannot write its text back.** SC-10b (f), (f2) and (f3) cover it: after the deletion, and again after Undo or Cmd+Z, the old editor of Section 5 is told to write " STALE".
   - The log shows that editor is already destroyed both times (`told to write: after the deletion destroyed, after the undo destroyed`), so the attempt is a no-op.
   - The write-back part of these cases is therefore a guard, not a fail-first. The bridge's drops are unit tested (above).
   - (f2) puts the split's pane on the deleted section, with a PDF beside, and passes on the untouched code too.
   - What fails first: (f) and (f3) on the caret's editor being replaced.

## Fail-first
- **Untouched code with the new spec** (`failfirst.log`: SC10b-ff = MERGE2-before's source plus the specs of the time, Chromium). That spec had six scenes; "Section 11 merged into Section 10" was restored after this run. All four edit-scene tests fail (Page 100 and 75, continuous 100 and 125).
  - Deletion, undo, merge and split: `off [[f,null],[f+1,null]]`, two frames with no text at the top. The deletion shows 2 scrollers, meaning a reload.
  - The moved section and the new section: `off []`.
- **(f) and (f3) on the untouched code** (`failfirst4.log`): both fail at "the caret's editor was not reloaded" (`Received: undefined`). (f2) passes.
- **The 648 px frames:** `final.log` and `diag3.log` (the code before the text anchor) fail the added merge in Page view, `off [[5,8],[6,8]]` against a top of 656, in Chromium and WebKit.
- **The first-section-in-view anchor:** `final2.log` fails "the deletion undone" (`[[3,-184]]`), "Section 11 merged into Section 10" (`[[19,320],[20,320]]`) and the split.

## Checks (final code, Node 22, in MERGE2)
- `npx tsc -b`: exit 0.
- Spec type check (the brief's strict line) on `tests/sc-steady.spec.ts tests/sc-undo.spec.ts`: exit 0.
- `npm test -- src/editor src/app src/undo` plus the line caps and guards (`src/fileSize.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/layoutPrimitives.test.ts`): `Test Files 64 passed | 1 skipped`, `Tests 889 passed | 1 skipped`.
- Whole `npm test` (code before the anchor change): `4492 passed | 3 expected fail | 3 skipped`, the same as on MERGE2-before. Both fail `src/settings/settingTips.test.ts`, which needs `docs/agent-work/.../SETTING-TIPS.md`, a file that is not in the copies. Not mine.
- **sc-steady + sc-undo, final code** (`final3.log`):
  - Chromium: `49 passed (3.7m)`.
  - WebKit, with browser-identity: `browser: webkit`, `50 passed (3.9m)`.
  - All 56 edit-scene lines (7 scenes × 4 layouts × 2 browsers) are `off []`.
  - Scrollers: delete 1; undo and the added merge 2; "Section 11 merged into Section 10" 2 in Page view and 1 in continuous view.
- **Card list, Chromium, final code** (`card-list2.log`): `185 passed (4.7m)`, `5 skipped`, 0 failed. Per spec: sc-undo 29, sc-history 10, sc-reveal 11, sc-steady 20, sc-follow 8, sc-bodies 9, sc-window 19 + 1 skipped, sc-off 4, my-undo 16, my-split-merge 3, split-view 31, research-pdf 4, fragments-panel 14 + 4 skipped, w0-writer-shape 7.
- **Earlier card list, code before the anchor change** (`card-list.log`): `184 passed, 5 skipped`.
- **Load flake, recorded:** `r1.log`, sc-steady:305, Page view, "the writer's own input", `before PageDown: Section 30 held at the top`, 1086. Three slots were busy at the time. The rerun (`r2.log`, `--repeat-each 3`) gave `12 passed`. The case involves no reload and uses no sampler.
- `plancheck.py --checks SC-10b`: `problems: 0`, `unknown card SC-10b`. The checks above are therefore the launch message's list.

## New and changed titles
**sc-steady:** "sections deleted, added, merged or moved above the view: ..." keeps its title at 100%. Each layout adds the same title with ", 75%" (Page) or ", 125%" (continuous).

**sc-undo:**
- "SC-10b (f): a deleted live section without the caret never writes its text back, before or after Undo".
- "SC-10b (f2): a deleted live section without the caret, the split's pane on it, never writes its text back, before or after Undo".
- "SC-10b (f3): a deleted live section without the caret never writes its text back, before or after Cmd+Z".

What each case asserts:
- The deleted section is gone from the saved project until the undo.
- It comes back with a new editor, showing and saving its own text.
- Typing "Z" in it and reloading saves exactly "A quillwort grows here.Z".
- Section 1 is unchanged.
- (f) and (f3): the caret's editor is the same object after the deletion, and in (f3) after Cmd+Z too. The notice's Undo reloads every editor (`undoProject`), as before.

## For the merge
- Apply the patch against MERGE2-before.
  - Product files: App.tsx (the stale-check block in `mutate`), useSectionScroll.ts, SectionSlots.tsx, useSectionWindow.ts.
  - Test files: sc-steady.spec.ts, sc-undo.spec.ts.
- **SectionSlots.tsx does not touch the slot's class or style.** Only the `ScrollerApi` type (`inView`) and the `onScroller` hand-up line with its dependency list change. Nothing there should meet SC-14's Focus-mode change.
- **SC-13:**
  - The rule "clear `pendingAnchor` when a reveal is asked for" still applies. If SC-13 does so, it should first call `releaseShown(pendingAnchor.current.shown)`. Otherwise the ids stay pinned until the restore frame, which releases them anyway.
  - If a reveal pins an id that is also in `shown` before the restore frame, `releaseShown` drops the reveal's pin.
- **SC-15:** unaffected. The pane rule only widens the set of sections that reload.
- **Stray folder:** `MERGE2/dist` (05:54) came from a run that fell back to slot 1, whose `PW_OUTDIR` is `dist`. It is not deleted (the no-deletion rule). Leave it out of the merge.

## Limits
- **Open: text below the anchor's section can jump for two frames after a reload, in Page view.** This is measured, not inferred.
  - The section at the top stays put. But while its body is drawn one sheet tall, everything below it is drawn too high.
  - `diag4.log` (the final code with every text block in view tracked; Chromium, 0 moved frames in continuous view):
    - "the deletion undone": Section 21's first block 144 px too high (108 at 75%), frames 3 and 4;
    - "Section 11 merged into Section 10": 648 px (486), frames 19 and 20;
    - "Section 10 split at its caret": 648 px (486), one or two frames;
    - the other scenes: none, apart from the moved section itself.
  - sc-steady follows only the block at the top, so it does not see this.
  - Fixing it means carrying each body's sheet count or height across the reload. I left that alone because it would touch the slot's height or style, where SC-14 works. A candidate for a follow-up card.
- Before this card the whole view was blank for those two frames; now the top holds and the text below can jump.
- The blank frames, the 648 px case and the above were only measured in the browser preview.

## Mac-only check
Use the built app and a disposable project of 40 sections in Scroll through sections, several of them one or two pages long, scrolled to the middle.
1. Type in a section in view, then delete a section a few above the view from its row menu. The text does not move or flash. Click back into your section and keep typing; nothing is lost.
2. Press Undo in the notice. The line at the very top does not flash blank or move. Known and open in Page view: the text further down may jump for a split second (see Limits). Say whether you can see it.
3. Merge the two sections just above the view. The same as step 2.
4. Scroll so that a long section's second page is at the top, then merge two sections above it. The same as step 2.

Repeat in continuous view, and at zoom 75 and 125.

## Document lines
None (the mode has no switch until SC-18).
