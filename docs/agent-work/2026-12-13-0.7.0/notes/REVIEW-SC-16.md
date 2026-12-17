# Review of SC-16 (T1061), board task T1072 -- w2c-rev-g, Opus reviewer, 2026-12-17

Verdict: **reject**. Three things a writer would meet in the mode are wrong, and the notes' "For the merge" is incomplete. CLAIMED: Chromium and WebKit test browsers only; not run in the Mac app.

## What I read
- The card, notes/SC-16.md, the patch, and `git diff` in copies/SC-16. It changes `src/App.tsx`, `src/app/EditorArea.tsx` and `src/app/useSectionScroll.ts`, and adds the new `tests/sc-jumps.spec.ts`.
- The shared tree's `reveal.ts`, `useSectionWindow.ts` (SC-23b's hold, SC-11b's `pinView`), `src/components/sectionView.ts`, MERGE2 (SC-10), MERGE4 and copies/SC-15.

## Checks
- In my copy (Node 22): TSC rc 0; RATCHET plus GUARDS (one run) 35 passed; spec type check on `sc-jumps.spec.ts` rc 0.
- The card's E2E was not re-run. `SC-16-logs/acceptance-final.log` (03:39:11) is newer than the last edit (03:35:44), with 114 passed and 0 skipped. The count matches the notes' title lists (9+4+64+19+6+4+7+1).
- Fail-first: the notes show (b), (d) and (f) failing on the untouched copy. (a) passed there, and the notes explain why (sidebarHandlers already reveals).
- Doctor in my copy (`showJumpSelection` made a no-op, put back by hand, `cmp` identical):
  - "Projects search keeps a deep match visible" went red, as it should.
  - "Research Go to keeps a deep footnote visible" stayed green, because the marker's own selection already scrolls it into view. That test does not guard `showJumpSelection`. That is not a defect.
- **Mode off**, on the card's copy as it stands: `my-find-project`, `my-links`, `w9-used-in`, `rs-used-in-places`, `of1-text-notes` and `split-view` all passed, 70 of 70 (`review-SC-16-logs/mode-off.log`). These specs drive `goToFootnote`, `selectEntry`, comment and citation jumps and the sidebar find with the mode off.
- Ruling (Decision 9) on one change outside the mode: `goToFootnote` used to skip `setMode("write")` when the footnote's editor was already shown, and now always sets it.
  - With the mode off, writing editors are not mounted in Read, so "shown" is not reached there, and the result is the same: Go to lands in writing.
  - Accepted; inferred from the code, no probe.

## Probes (`tests/review-sc16.spec.ts`, my copy only)
- The copy as built, Chromium and WebKit: `review-SC-16-logs/probe-new2.log` and `probe-new3.log`.
- The copy's base files written back in my copy (then put back and `cmp`-checked): `probe-base.log`.
- **The shared tree with SC-16 applied** (SC-9, SC-23b, SC-11/11b and SC-14 in it), Chromium and WebKit: `merged.log` and `p9.log`. Built in my copy by `rsync` of PROJECT's `src/` and `tests/helpers/`, then SC-16's `src/` diff applied. One EditorArea hunk was put in by hand; TSC passed.

| Probe | SC-16 copy (Chromium / WebKit) | Copy base | Shared tree + SC-16 (Chromium / WebKit) |
|---|---|---|---|
| P1 sidebar "Find in project" hit for Section 35 (40 sections) | **fails: no Find bar** / **fails** | passes: Find open, match current in 35 | **fails / fails** |
| P2 the same, deep match in a long Section 35 | **fails: no Find bar** / **fails** | Find open, match out of view | **fails / fails** |
| P3 a comment's Go to passage from the Comments page, deep in a long section | pass / pass | pass | pass / pass |
| P4 jump during a jump: Research Go to (deep footnote in 25), then a row click on 5 at once | pass / pass (5 on top, caret at start, view still) | pass | pass / pass |
| P5 Find in Section 3: Enter x5, Replace one, Replace all | pass / pass (only Section 3 changed and saved) | pass | pass / pass |
| P6 reattach banner for 25: select in 25, then in 24, press Attach | **attached to "New" in 25; the visible selection was in 24** / same | banner hidden once the caret is in 24 | same as the copy |
| P7 deep footnote Go to: pages 50, pages 150, continuous 100, continuous 150 (title asserted) | 4/4 / 4/4 | -- | 4/4 / 4/4; the title names Section 25 (SC-11b's pin holds) |
| P8 deep footnote Go to while the view is still moving (a 4 px/frame scroll for 1.5 s) | not run | -- | **fails / fails**: Section 25 at the top, marker 1,377 px down in a 1,271 px view |
| P9 the command palette's "Go to Section 30" | -- | -- | pass (on top, caret at start) |

- The card's `sc-jumps.spec.ts` (all but the two picture cases) passed 7/7 on the shared tree with SC-16, in both browsers (`merged.log`).
- The SC-15 `src/` patch also applies cleanly onto SC-16. With it, sc-jumps passed 7/7 (`with-sc15.log`).

## Findings (the rejection list)

1. **A sidebar "Find in project" hit no longer opens Find in the mode** (P1, P2: red in both browsers, in the copy and on the shared tree; green on the copy's base).
   - Cause:
     - `src/components/ProjectSidebar.tsx:1487-1488` calls `requestFind(hit.entryId, query)`, then `onSelect(hit.entryId)`.
     - SC-16's capture listener (`src/app/useSectionScroll.ts:296-300`, `useSectionJumpFind`) takes the pending find and starts `revealSection(id, "keep", openFind)`.
     - `onSelect` then runs `revealSection(id, "start")` (`src/app/sidebarHandlers.ts:58-61`). That has no `after`, so `afterReveal.current = action` (`useSectionScroll.ts:199`) sets the action to null and supersedes it. The find is used up and never opened.
   - Done:
     - The hit opens Find in that section with the match current and in view, short and deep.
     - A new case in `tests/sc-jumps.spec.ts` drives it through the "Search project" field and the hit button, and is shown failing first.
     - One way, inside the card's files: a `revealSection` of the same id without `after` keeps the pending action and only adopts the new caret. The same rule keeps SC-15's "entering the mode" reveal (no `after`) from cancelling a jump after the merge.

2. **The reattach banner can attach a comment to a passage the writer is not looking at** (P6).
   - In the mode the banner shows whenever Section 25 is live (`src/app/EditorArea.tsx:77`).
   - Attach stays enabled from an earlier selection (`EditorArea.tsx:80`).
   - `finishReattachment` (`src/App.tsx:1639-1643`) uses `editorFor(entryId).state.selection`: the last selection inside 25, which is no longer drawn once the writer has selected text in 24.
   - The writer selects "Section" in 24, presses "Attach comment to selection", and the comment is anchored to "New" in 25. That breaks Decision 20.
   - Done:
     - While the caret's section is not the comment's section, "Attach comment to selection" is **disabled** (the banner's existing disabled state; no new look).
     - A new case selects in 25, then in 24, and sees Attach disabled. It then selects in 25 again, presses Attach, and the comment holds that selection. Shown failing first.

3. **A jump made while the view is still moving loses its selection off screen** (P8: red in both browsers on the shared tree with SC-16).
   - The copy has the same SC-23b hold, so the probe applies to it as well. It was not run there.
   - Cause:
     - The reveal lands inside SC-23b's hold (`useSectionWindow.ts` `scrollToTop`: a scroll that was not the window's own came less than 200 ms before).
     - The jump's own scroll is the marker's selection scroll, or `showJumpSelection` (`src/app/useSectionScroll.ts:80-92`) writing `scroller.scrollTop`. Either way it reaches the window as one more scroll that is not its own.
     - The hold's `correct()` puts Section 25's top back at the top. The marker ends up 1,377 px down in a 1,271 px view, while the title says Section 25.
   - Done:
     - The selection scroll after a jump is the window's own: it goes through the scroller API with `ownScrollTop` and the anchor set, as SC-10's `restoreAnchor` does, so the hold keeps the selection in view.
     - A new case in `tests/sc-jumps.spec.ts` (deep footnote, Go to pressed while a scroll is still running) is shown failing first and passes in Chromium and WebKit.

4. **notes/SC-16.md "For the merge" is incomplete.** It says only "merge into the current App.tsx, EditorArea.tsx and useSectionScroll.ts" and "the sidebar and SectionBody handlers need no patch" (finding 1 is in the sidebar path). It must list the following, from `patch --dry-run` of SC-16's `src/` diff.
   - **Shared tree and MERGE4** (SC-9, SC-23b, SC-11/11b, SC-14, SC-24):
     - `App.tsx` and `useSectionScroll.ts` apply, with offsets.
       - SC-11's `viewing`/`viewedItem` block now sits directly under the hunk that adds `useSectionJumpFind`.
       - The last `useSectionScroll.ts` hunk's context (the `return { state, viewId, ... }` line) was changed by SC-11. Check both by eye.
     - `EditorArea.tsx`: 1 of 4 hunks fails. SC-16's `renderWriter(entry, undefined, { ...scroll, onLive })` sits beside SC-11's `paneFooter(viewedEntry ?? entry, ...)`. Put it in by hand and keep both.
   - **MERGE2 (SC-10)**:
     - `App.tsx`: 2 of 13 hunks fail.
       - `editorFor`: both cards change it the same way. Keep SC-10's form, through `sectionScrollRef`.
       - The `useSectionJumpFind(project, pendingReveal, sectionScroll)` line sits beside SC-10's `sectionScrollRef.current = sectionScroll`.
     - `useSectionScroll.ts`: 2 of 6 hunks fail.
       - The imports.
       - `retry`/`revealSection`/`finishAction` against SC-10's new `onScroller`. `onScroller` must call SC-16's `retry`, which runs `finishAction`.
       - `EditorArea.tsx`: as above.
     - A shell remount raises the epoch and cancels a pending jump; its selection action is then dropped. Say whether that is accepted.
   - **SC-23b's hold**: finding 3. If it is not fixed in the copy, it must be fixed at the merge.
   - **SC-11b's pin** (`src/components/sectionView.ts`): on the shared tree with SC-16, the title names the jumped-to section after a deep jump in all four layouts (P7). Keep a title assertion in the deep cases.
   - **SC-15**: its `src/` patch applies cleanly on SC-16, and sc-jumps passed 7/7 with it. Its entering-the-mode `revealSection(caret, "keep")` has no `after`: without finding 1's fix it cancels a jump's action whenever it fires in the same commit.
   - `reveal.ts` is unchanged everywhere.

## Not checked
- The banner pictures: the files exist. Their content was not judged beyond the builder's own note on the rail mark in Color dark, which is SC-11's.
- Internal links (`personalword://` to a section of the open project): they go through `selectEntry`, the same path as the palette (P9, passed). Not run.
- The citation card's Go to: it goes through `goToFootnote`, as Research Go to does (P4, P7, P8). Not run.
- Opening a closed project from the Projects page into a deep match.
- Housekeeping: for the dry runs I also made scratch copies `scratchpad/sharedtry`, `m2try` and `m4try`, outside copies/review-SC-16. Nothing in them is used. My copy copies/review-SC-16 now holds the shared tree plus SC-16, not the card's copy.
