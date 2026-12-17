# Review w2c-rev-l (Opus) -- T1076 SC-10c, T1077 SC-19, board check T1016-T1023 (2026-12-17)
Status: done. T1076 approved, T1077 approved. Results CLAIMED (nothing ran in the Mac app).

## 3. Board: T1016-T1023 (checked 2026-12-17)
- `diff -rq src copies/MERGE7/src`: no difference; a `cmp` of every src file concatenated in path order: identical (SRC-IDENTICAL).
- Last verdict of each copy task is an approval, status done: T1065 (w2c-rev-h), T1074 (w2c-rev-h), T1059 (w2c-rev-e),
  T1073 (w2c-rev-k), T1075 (w2c-rev-g), T1060 (w2c-rev-i), T1066 (w2c-rev-k), T1062 (w2c-rev-d), T1067 (w2c-rev-j),
  T1061 (w2c-rev-j). So T1016 (SC-10), T1017 (SC-11), T1018 (SC-24), T1019 (SC-12), T1020 (SC-13), T1021 (SC-14),
  T1022 (SC-15), T1023 (SC-16) can be approved on that ground when the coordinator asks (they are "available" now).
- Note: T1074's approval carries an open point for the coordinator (Page view text off for frames) -- that is T1076 (SC-10c).

## 1. T1076 SC-10c (read: `git diff` in copies/SC-10cM, 3 product files + sc-steady)
Reading, point by point (CLAIMED):
- Module-wide map (`useSectionWindow.ts`): key `id|contentRevision|mode|zoom|fitScale`, unchanged. After an undo of
  typing the revision is the same, so a reloaded section starts at its last measured (post-typing) height; the
  ResizeObserver keeps the map current while typing, so it is at worst the height before the undo, until the count
  (1-2 frames). Second pane: same key only at the same fit scale; Page view paper width follows paper/zoom/fit, not
  the pane: same height. Another project: entry ids are UUIDs; a duplicated project keeping entry ids (if the app does
  that) or a changed paper/font/margin setting would give a place-holder a stale height until it is mounted: before
  this card it got the one-sheet estimate, also wrong; scroll anchoring corrects either. Follow-up, not a writer risk.
  The map is never trimmed or cleared (one number per section/revision/layout): follow-up.
- The hold (`SectionSlots.tsx`): held while `live && binding && hands && counted !== binding.mount`. Released by
  (a) `onCounted` at the START of the body's paginate rAF, before the `isDestroyed` return, so a kept editor parked
  before its frame still releases; (b) in continuous view (or Page view switched to continuous meanwhile) in the
  layout effect. A replaced binding gives new `hands` -> new `onCounted` -> the rAF effect (dep `onCounted`) re-runs
  for the new mount. A body that is not live has no hold. Both Plain and Kept bodies pass all props to `useBodyPaper`.
  The only unreleased case is an editor that never becomes non-null (effect returns on `!editor`); then nothing is
  shown in the slot anyway.
- Text typed while held: `.measured-block` is only `block-size` (no overflow clip), so typed lines can be drawn over
  the next section for at most the frame(s) until the count. Probed below.
- Side effect: `onCounted` is a dep of the paginate effect and `hands` is rebuilt when `noteEditor` changes, so every
  live body re-paginates once whenever the note editor changes. Harmless (idempotent), a small cost: follow-up.
- No test checks that a live slot is released (a hold stuck forever would pass sc-steady): probe below.

## 2. T1077 SC-19 (read: tests/sc-stale-write.spec.ts, tests/sc-look-only.spec.ts in copies/SC-19M; notes; card; ruling 09:06)
- sc-stale-write: Section 2 really leaves and returns (`.section-placeholder` asserted, its textbox count 0, then live
  and in view again); A1 (typed before the eviction) must be undone after the return, so the undo assertions need the
  history kept across eviction; the stored check covers every entry's content, text and revision, ids, order. The
  record is taken after the seed/layout reload and "Saved". Card's step 1 had no doctor of its own, so I made one:
  PROBE (copies/review-MERGE8 = MERGE8, `useSectionScroll.ts:150` `resume` -> `() => null`, history dropped on
  return), reading pace, Chromium: 2 failed, both layouts, at :204 "then A1" (Expected "Section 2 body text.",
  Received "Section 2 body text.A1"). Log: v7/review-SC-19-logs/doctor-noresume.log. Line put back, `cmp` and
  `diff -rq src` identical to MERGE8. The spec can fail.
- sc-look-only: the spy (`watchAll`) is an init script installed before `seedSections` navigates, so writes are counted
  from the first page script; the mark is taken after "Saved" and 2.5 s with no write (the card's order). Section 36 is
  asserted a place-holder at the start (so its repair cannot hide before the mark), mounted, shown repaired, evicted
  by Home, End-returned, PageUp, scroll bar out and back, wheel out; every stage asserts writes == [] (identical bytes
  included), revision, content, status never left Saved, Undo greyed, counters (trial build). The only allowance is
  `set personal-word.tabs` with identical bytes inside `lookCaret` (caret moves), per the 09:06 ruling; scroll stages
  get none. Each key and the scroll bar are asserted to move scrollTop. Assertions can fail: P2 (repair as an ordinary
  change) fails "zero writes" 4/4 (doctor-passive2-e2e.log), P1 fails through the problem watch 4/4.
- The six guard logs (SC-19-logs/doctor-*.log) read: origin unit 2 failed, lifetime 4, membership 11, history unit 4 +
  e2e 2 (old text back: "alpha" for "omega"), live replacement e2e (a)/(a2) failed ("quillwort" written back),
  passive P1 4 passed before the watch / 4 failed with it, P2 4 failed, P3 unit 29 failed. Real failures, on their own
  assertions; Passive repair as ruled by the coordinator.
- Follow-ups (not blocking): step 5 (full suite) not run by the card -- MERGE8's run stands in; the 30 -> 50 sections
  change (Section 12 could never be evicted with LIVE_CAP 24) is right; the `personal-word.tabs` same-bytes write on a
  caret move is for the owner (one line in useTabSync, owned elsewhere).

## Probes and evidence (copies/review-MERGE8 = MERGE8; logs v7/review-SC-19-logs/)
- SC-10c is reached only in the mode: `SectionSlots` is rendered by WriterShell.tsx:554 only with `scroll`; with the
  mode off no slot exists, so the longer Page-view hold cannot touch a default writer.
- Hold probe `tests/review-hold.spec.ts` (mine, only in review-MERGE8): 30 sections, mode on, Page and continuous; no
  live slot still `.measured-block` 1 s after load, after an undo followed at once by 25 Enters and text, and after
  scrolling 45,000 px down and back; no section's text drawn below the next slot's top. Chromium 2 passed, WebKit 2
  passed (hold-probe.log). Doctored (`onCounted?.()` removed): Page view fails "after load" with 26 held slots
  (hold-doctor.log): the probe sees a stuck hold. Put back, `diff -rq src` identical to MERGE8.
  Limit: my Cmd+Z after typing is most likely the section editor's own undo (no editor reload), so the "typing while
  held" case is judged by reading (block-size only, no clip; lasts until the next count), not proven by the probe.
- SC-10c logs read: failfirst.log (base: undo -144/-108, merge -648/-486 px, Page view red), doctored.log (-1088/-816),
  reverse.log (undo -144/-108 still red with heights carried but hold released at mount): the "below" check fails
  for the right reason, and both halves are needed. The test diff (sc-steady "below": every text block in the view
  must sit where it was or where it ends, in every painted frame) read; it ignores blocks in neither the first nor last
  frame (a limit, follow-up). Note: useSectionWindow.ts in SC-10cM is dated 08:49:20, after r2.log (08:47): r2 is not
  the very last code; MERGE8's run (which holds it) stands in.
- MERGE8 at verdict time: WebKit 198 of 251 passed, no failure so far; Chromium not started. Not read to the end:
  the coordinator must read both logs before installing.

## Verdicts
- T1076 approved: right cause and fix, red-first shown three ways, hold released in every path I could find (probe
  seen red), mode-only. Follow-ups: map never cleared/trimmed and not keyed on paper/font/margins; extra re-paginate on
  every note-editor change (onCounted in the effect deps); test-only for typing while held; "below" blind to blocks
  appearing mid-transient.
- T1077 approved: both specs prove what the card asks (stale-write seen red by my resume doctor; look-only by P1/P2);
  six guard failures real; ruling of 09:06 applied. For the owner: the same-bytes `personal-word.tabs` write on a caret
  move (useTabSync), allowed by the ruling.
