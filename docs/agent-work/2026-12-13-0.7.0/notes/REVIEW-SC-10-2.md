# Second review of the undo and refresh set -- w2c-rev-h (Opus), 2026-12-17

SC-10's repair (T1065), SC-10b (T1074) and SC-11b (T1073), as merged in `copies/MERGE2` (final code 06:21, notes 06:43). Compared with `copies/MERGE2-before` (SC-10 as the coordinator merged it) and with PROJECT's src (SC-11, SC-11b, SC-14, SC-24). Results are CLAIMED: Chromium and WebKit test browsers only, nothing ran in the Mac app.

Verdicts: **T1065 approved. T1074 approved, with one open point for the coordinator. T1073 rejected, one item.**

## What I ran (Node 22; logs in `node_modules/.cache/personal-word-beta/v7/review2-SC-10-logs/`)
My copy `copies/review2-SC-10` = MERGE2 (its src checked identical to MERGE2 after every doctored run, `diff -rq`). Probe specs `tests/zz-rev2-*.spec.ts` there.
- `npx tsc -b`: exit 0. Strict spec type check on `sc-steady.spec.ts sc-undo.spec.ts`: exit 0. Line caps, guards, layout budget and `writerBridge.test.ts`: 6 files, 117 tests pass.
- The workers' logs, read where they carry the claim: `SC-10b-logs/final3.log` (06:33: Chromium 49 passed; WebKit 50 passed with `browser: webkit`), `card-list2.log` (released 06:38, status 0: 185 passed, 5 skipped, no failure) and `doctored2.log` (11 failed, 9 passed). All are newer than the last code edit (06:21). SC-10's repair logs hold the runs its notes quote: `repair-runs3.log` H (3 failed), I (6 failed), J (17 failed), K (21 failed); `repair-runs4.log` J2 and K2 (6 failed each), F3 125 passed, G3 27 passed. sc-undo's 29 include SC-10's (a) to (e) and (a4). my-undo (16) and split-view (31) are in card-list2, newer than App.tsx (05:48).
- `p-chromium.log`, `p-webkit.log`: probes P1 (4 variants) and P2. `docA.log`, `docB.log`, `docB-wk.log`, `docC-wk.log`, `docD1.log`, `docD2.log`: doctored runs, each file put back by hand and checked with `cmp` or `diff -rq`.
- `sc11b-chromium.log`, `sc11b-webkit.log`: SC-11b probes V1 to V3, and sc-follow in WebKit (8 of 8 passed).
- `diag*.log`: two probe premises of mine that were wrong (End scrolls the pane on a Mac; a sidebar row below the window's bottom), recorded so nobody chases them.

## T1065, SC-10's repair: approved
- **Rejection item 1 (the view on Cmd+Z):** `registerEditor`'s undo focus passes `scrollIntoView: !keepView` in the mode. Case (d) runs in six layouts and was shown failing on the rejected App.tsx.
- **Item 2:** (c) and (b) start scrolled. Each fails in all six layouts with the restore doctored out.
- **Item 3:** the notes answer it: yes, the split's pane can name another section than the caret's. (a4) covers both Replace paths, and was shown failing with `shown` doctored back.
- **Item 4:** sc-undo's paint check makes an observer anew every frame. It failed with the restore one frame late.
- **Off the mode:** the stale check is the same expression as PROJECT's, read side by side. MERGE2 rewrote it as `panes` and `!mode || ...`, and with the mode off both still give `panes` and `!after || changed`. The only other difference off the mode is Tiptap's default `scrollIntoView: true`, written out. In the mode every live body is counted, and the parked editors are SC-9's `changed()`.
- No open editor wrote old text back in any run of mine.

## T1074, SC-10b: approved
### The sampler (`tests/sc-steady.spec.ts`)
- **What changed:** the ResizeObserver is made anew every frame, and the scroller is looked up at every read.
- **Why that reads the painted frame:** observers are told in the order they were made, so the newest reads after the window's own observer, just before paint. That rests on the browsers' frame order, and the earlier sampler rested on the same.
- **A hole, inferred, not shown:** a second ResizeObserver pass in the same frame, started by the window's own correction, would run after the read. The old sampler had the same hole.
- **It still fails on a window that really moves:**
  - Correction one frame late (`docC-wk`, WebKit): 4 of the 4 edit-scene tests fail. Page view undo shows `[[8,112],[15,-104],...]`, and the moved section shows `[[23,-1048]]`. The builder's same doctor failed 11 tests in Chromium.
  - In-view ids not kept live (`docB`, `docB-wk`): the blank frames come back in both browsers, `off [[3,null],[4,null]]` and the like, failing 4 of 4.
- **Nothing loosened:** I read the diff line by line. The old 2 px moved-frame check and `stays` are kept, and three things are added: an absolute per-frame check of the top block, a reload count, and a merge scene and a second zoom.
### Deleting a live section without the caret no longer reloads
Can that editor, or a pending save, write the section back?
- **The editor:** SC-9's keeper destroys it at the deletion. (f), (f2) and (f3) log "destroyed" after the deletion and after the undo, in every run.
- **A pending save:** there is none to wait for. A section's edits reach the project at once (no delay in the body or the bridge), and the bridge drops any later write with no entry or a revoked mount (`writerBridge.test.ts`).
- **Probe P1** (Page and continuous, undone by the notice and by Cmd+Z, Chromium and WebKit):
  1. Type in Section 21.
  2. Move the caret to 22.
  3. Delete 21 at once.
  4. Undo.
  5. Type in 22 and in 21.
  6. Reload.

  Every word is kept: 21 is "…TYPEDZ" and 22 is "…Y". The probe counts as failed only on my own live-set filter, which forgot that the caret ended in 21.
- **Beside a split pane:** (f2) covers it, and that deletion still reloads.
- **After an undo brings the section back:** a new editor, and its text is the restored text.
- **(f), (f2) and (f3) can fail:** with writerBridge's entry and mount checks doctored out (`docA`) all three still pass, because the old editor is already destroyed. With the keeper parking a removed section's editor instead of destroying it (`docD1`), (f) and (f3) fail ("came back with a new editor": the old editor came back). With both doctored (`docD2`), (f) fails with " STALEA quillwort grows here.": old text written back. (f2) passes in both, as it should: that deletion still reloads. So they guard the destroy; the bridge's drop is guarded by the unit tests.
### Ids added to `keep`
- The restore frame releases them before its own checks, and leaving the mode releases them too.
- **P1:** far away afterwards, none of the formerly in-view sections stays live, apart from the caret's.
- **P2:** delete, undo, merge, then undo again in a row: the view's top section and its offset hold after each. The view did not move between them, so P2 alone cannot show that `pendingAnchor` is cleared; that rests on reading the code (it is cleared in the restore frame, or when the mode is left, and a new scroller always registers after a reload).
### Open, for the coordinator (the builder's own Limits; measured, not found by me)
- In Page view, text below the top section can be drawn 144 to 648 px too high for two frames after a reload (merge, split, undo of a deletion). The cause is that a reloaded body is drawn one sheet tall until its pages are counted.
- The card's done line (the top held in every painted frame) is met; the card's title ("no jumping frames") is not, below the top.
- The fix carries heights across the reload, in the slot's style where SC-14 works. That is a follow-up card or an owner question, not a repair of this one.

## T1073, SC-11b with the coordinator's `held` and `shown`: rejected
Checked and fine:
- **V1, a long slow click while sections load:** a short Section 22 clicked from the sidebar, then a 300 ms press into its text while the sections around it load and the window corrects. It stays named, and the names recorded are only ["Section 40", "Section 22"].
- **V3, typing that does not scroll:** the clicked section stays named.
- **The worker's case:** a wheel ends the pin, with no name in between.
- **WebKit:** sc-follow passes 8 of 8, so the Chromium-only build is now covered in WebKit too.
- **`held`:** a pointer held on the scroller unpins only if the pin is older than the press. A stuck `held` is harmless for the same reason.

The rejection:
1. **A pin that has left the view comes back.**
   - Where: `src/components/sectionView.ts`, `viewedSlot`. `shown` hides a pinned section that has left the view, but the pin stays in `pins`.
   - V2, Chromium and WebKit, continuous view, 12 short sections at 1240 x 840:
     1. Click Section 2's row.
     2. Move the view to the end with no press, wheel or key. Section 12 is named: right.
     3. Move it back, again with no input, so that Section 2 sits low in the view.
     4. Section 2 is named again, though the top-third rule says Section 3.
   - This is the coordinator's own premise of a view moved with no input (an overlay scroll bar). The reader has scrolled, so by the ruling the pin should have ended.
   - Done looks like:
     - a pinned section that has left the view ends the pin (deleted, not only hidden), so it is never named again without a new reveal;
     - a correction, loading sections and SC-23b's hold still keep it, including the moment before the hold puts a short section back (do not end the pin on one frame's reading);
     - plus a test, failing first, that moves the view away and back with no input and expects the top-third section;
     - rerun sc-follow and sc-reveal (its momentum cases included) and sc-steady, in Chromium and WebKit.

## For the merge
- SC-12 (rejected again, see REVIEW-SC-12-2.md): nobody has run an arrow crossing in the frame where SC-10's restore puts the anchor back.
- SC-13: the builder's notes are right. A reveal asked for before the restore frame must clear `pendingAnchor` and call `releaseShown` first. Otherwise the restore frame's release drops the reveal's own hold on the same id.
- SC-15: (a4)'s precondition becomes `ids[4]` (SC-10's notes).
- A probe of mine could not open the row menu of Section 41 of 60 or 80 by right-click, in Page view at 2560 x 1415, Chromium: the menu never appeared. Row 30 and row 21 worked. Not investigated. It is probably the harness, because the row lies below the window's bottom, but it may be worth one look by whoever holds the sidebar.
