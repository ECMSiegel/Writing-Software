# Review of SC-10 (T1065), private copy -- w2c-rev-c (Opus), 2026-12-17
Copy reviewed: `/private/tmp/claude-501/s/206278529272/scratchpad/copies/SC-10` (`git diff`: App.tsx, useSectionScroll.ts, SectionSlots.tsx, useSectionWindow.ts, new tests/sc-undo.spec.ts). My probe copy: `.../copies/review-SC-10`. CLAIMED, nothing ran in the Mac app.

Verdict: **rejected**.

## What I read
- The card (PLAN-SC.md), COPY-BRIEF.md (with the SC-10 ruling), notes/SC-10.md and the diff in the copy.
- The builder's logs in `node_modules/.cache/personal-word-beta/v7/SC-10-logs/`. `acceptance-e2e.log` (03:28) is newer than the last edit (App.tsx, 03:26): 104 passed, 4 skipped. `webkit-identity.log`: `browser: webkit`, 6 passed. Fail-first and doctored logs are present. I did not rerun the card's list: the log is complete and newer.

## What I ran
1. **Probes, SC-10 copy build** (`v7/review-SC-10-probe.log`), Chromium and WebKit, Page and continuous view, 40 sections, 2560 x 1415.
   - **P1:** the caret in Section 4 and the view scrolled mid-section; then Replace in project on a live non-caret Section 6. A per-frame recorder ran through the remount.
     - Page view: the end position was exact (same section, same offset, in both browsers). Section 6 shows and saved "moss"; no warnings.
     - One recorded frame had a new scroller node at scrollTop 0, showing Section 1, before the restore. It was recorded in a rAF that runs before the restore's rAF in the same frame, so it may not be painted: not proven either way.
     - Continuous: the probe's own setup failed (Section 6 was not live after my wheel steps). That is not a finding.
   - **P2:** the caret in Section 1 (focused) and out of view; the view on Section 8, which an earlier Replace in project had changed; then Cmd+Z.
     - The project undo restored Section 8 correctly (saved "Section 8 body text.").
     - **The view jumped to Section 1** (scrollTop 7250 -> 110 in Page view, 500 -> 32 in continuous) in both browsers. Focus ended in Section 1.
2. **Doctor:** `api.restoreAnchor(saved.anchor)` removed in the review copy (`v7/review-SC-10-doctor.log`, Chromium).
   - Result: (a), (a2), (a3) and **(c) still pass**; only (b) fails ("the same section stays at the same view offset").
   - The file was put back by hand; `cmp` with the card's copy: identical.

## Findings (the rejection list)
1. **The view does not hold after a project Undo when the caret's section is out of view** (P2, both browsers, both layouts).
   - Card step 4 and its stop condition: the anchor is restored within 2 px, and the caret's body gets focus back.
   - Likely cause: App's `registerEditor` gives the focus back with `editor.commands.focus(pos)` (the `pendingUndoFocus` block in src/App.tsx). That scrolls the selection into view, after or against the anchor restore in `useSectionScroll.onScroller`.
   - Done looks like:
     - In the mode, the caret's body gets focus and its selection back without scrolling the view.
     - The view stays within 2 px of where the writer was.
     - A new sc-undo case covers this (caret out of view, Cmd+Z undoing a project change to the section in view), in Page and continuous view, shown failing first.
2. **sc-undo (c) cannot fail on its 2 px check.** With the restore doctored out it still passes, because its view starts at the top. Done looks like: (c) starts with the view scrolled (nonzero scrollTop, the caret's section on screen), and the notes show (c) failing with the restore doctored out.
3. **A ruling with no answer in the notes.** The COPY-BRIEF ruling for SC-10 asks for a case when a writer can put the split's pane on another section than the caret's (PDF beside). The notes say nothing about whether that can happen. Done looks like: the notes say whether it is reachable; if it is, an sc-undo case shows the open editor never writes old text back there.
4. **The frame in the middle of the remount** (Decision 21; P1). Done looks like either of these:
   - a frame recording, taken after the restore's frame, that shows no painted frame with another section at the top during a remount;
   - or a fix so the new scroller is never painted at the top.

## Checked and fine
- With the mode on, `mutate`'s stale check counts every live body (`liveIds()`), PDF beside included; with the mode off, or two entry panes, the old paths are unchanged by reading.
- `editorFor` sees every live section.
- Replace in project on a live non-caret section never wrote old text back, in any of my runs.
- The patch holds only this card's lines.
