# SC-10c (T1076): text below the top section steady across a reload of the editors (Page view)

Status: CLAIMED (browser tests in Chromium and WebKit; not run in the Mac app).
Tree: scratchpad copies/SC-10cM. Patch: notes/patches/SC-10c.patch (`git apply -R --check` clean in the tree).

## Cause
After an undo, merge or split that reloads the editors (App's remountEditors: new window, new bodies), a new body in
Page view is drawn one sheet tall until its rAF counts its pages, and the new window had forgotten every measured
height. Text below the top section was drawn 108 to 648 px out of place for two painted frames (diag4.log).

## Fix (src: 21 lines added, 8 changed; App.tsx untouched, 2394)
- useSectionWindow.ts: the measured heights map is module-level, so the window that replaces one after a reload starts
  from them. Same map, same measurement; keyed as before by id, content revision, layout mode, zoom and fit, so a
  section whose text changed in the undo has a new key and is estimated again (it is wrong for no longer than before).
- SectionSlots.tsx: SC-23's hold (the slot keeps `measured-block` and `--measured-height` while a body takes a
  place-holder's place) now lasts in Page view until the body has counted its pages; in continuous view it is released
  in the mount commit as before. SC-14's `data-dimmed` is untouched.
- SectionBody.tsx: optional `onCounted`, called at the start of the rAF that paginates and reads (batched into the
  same render as the count; also when a parked SC-9 editor returns early, so a hold can never stay).
- `beforeCommit` and SC-10's anchor restore are unchanged.

## Red first
- sc-steady's edit scenes now check every text block drawn in the view in every painted frame ("below"): each must be
  where it was before the edit or where it ends up. Base code: Page view fails in both browsers (undo -144/-108 px for
  one frame, merge -648/-486 px for two; failfirst.log). In WebKit only the 100% Page view test went red (undo -144,
  merge -648); the 75% one passed there. Continuous view passes on base.
- Doctored copy (scratchpad copies/SC10c-doc: the hold kept, nothing carried across the reload): the same two Page view
  tests fail (undo and merge -1088/-816 px; doctored.log).
- Reverse doctor (scratchpad copies/SC10c-rev: heights carried, hold released at mount as on base): the undo still
  fails (-144/-108 px; reverse.log); the merge passes. So both parts are needed for the undo.

## Checks (logs in PROJECT node_modules/.cache/personal-word-beta/v7/SC-10c-logs/)
- r2.log (final code): the same six specs plus sc-panes, split-view, my-third-pane, ws-narrow-split: Chromium 160
  passed, 5 skipped; WebKit 157 passed, 5 skipped, 4 failed: my-third-pane :147, split-view :627, :763 and :983. None
  of the four turns the scrolling mode on (default off), and all four fail the same way on the untouched code in
  WebKit (copies/SC10c-base, basewk.log): older than this card. Strict scenes: off [] and below [] throughout.
- r1.log (before the onCounted move): sc-steady, sc-undo, sc-window, sc-focus, sc-structure, sc-reveal, both layouts: Chromium 95 passed, 1
  skipped; WebKit (browser identity checked) 96 passed, 1 skipped (the same opening test skipped in both, as on base).
  Every strict scene: off [] and below []. Only the non-strict "a new section below Section 10" and the split move,
  as designed (SC-13's reveals).
- tsc -b 0; unit tests (editor, app, undo, size and guard tests) 889 passed (r1); 853 passed for editor, app, undo and
  file size after the last change.

## Limits
- The map is shared by every pane. The key has the layout mode, zoom and fit scale; Page view widths differ by fit
  scale, and the continuous paper's width follows paper size, zoom and fit scale, not the pane (editor.css), so panes
  showing the same section at the same key draw it the same height. Paper, font or margin settings are not in the key
  (as before); a stale height is replaced at the next measure and lasts at most until the count.
- `contentRevision` changes only on split, merge and replace-all, not on typing: after an undo of typing a reloaded
  section can carry the height of the text before the undo, wrong until its count (one or two frames), as the card allows.
- The map lives for the page's life and is not trimmed (one number per section, revision and layout).
- A section never measured before the reload still starts at one sheet (the estimate), as before.
