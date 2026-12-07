# FP4A (T556) -- the hand-test sheet

Worker: agent-fe5d (Sonnet). Started after T553 (FP40) was done.

## What changed
- New `docs/agent-work/2026-12-05-final-polish/HANDTEST.md`: line 0 (first launch of Writing Software.app); part 1 (25 rewritten old lines, each tagged `[old N]`: 9, 10, 14, 17, 20, 22, 27, 33, 44, 45, 46-52, 63, 64, 65, 85-87, 118, 127); part 2 (30 lines, one per visible task: FP03, FP04, FP11-FP17b, FP20-FP26, FP30-FP3D, FP37, FP40, FP42); part 2b (14 coordinator lines and HANDOFF OWNER LOOK items); part 3 (12 retests); part 4 (do not retest).
- `docs/agent-work/2026-12-01-make-it-yours/HANDTEST.md`: one pointer line added at the top; nothing else touched.

## Acceptance check
- Each number in part (1) appears once as a line start `[old N]` (checked with grep -c, all 25 = 1).
- Every task with SHOTS on its card has a line: FP03 2.3, FP04 2.1, FP20 2.10, FP21 2.11, FP22 2.12, FP23 2.13, FP24 2.14, FP26 old 65, FP30 2.16, FP31 2.29, FP32 2.19, FP33 2.17, FP34 2.18, FP35 2.20, FP36 2.22, FP38 2.23, FP39 2.24, FP3A 2.25, FP3B 2.26, FP3C 2.21, FP3D 2.27.

## Plan differences
- Part 1 for lines 10, 22, 27 and 33 follows task notes (FP31, FP34, FP33, FP16) rather than REVIEW-handtest section 4, which only lists which lines change. Line 22 states that the "Export settings..." jump is gone; the code grep finds no menu item by that name.
- Line 85-87 wording is the rule as built (REVIEW-handtest F5).
- "Not reproduced" lines (card part 3): 31, 60, 45c, 82, 74, 75 are in part 3. 3.8 and 3.9 cover FP11 and FP13's "not checkable natively" stop lines.
- Not verified by me: no app or browser run; every expected result is from notes, CLAIMED at most. Wording for the first-launch line 0 follows the card.

## Opus review, 2026-12-07 (R4, agent-dc8e) -- APPROVED after reviewer corrections

Card step 3 asks the reviewer to follow five random lines in the browser preview and correct any that cannot be followed as written; I did that in `HANDTEST.md` only (ruling "Final polish ruling: FP4A reviewer corrects the hand-test sheet").
- Random draw (Python `random.sample` over all 82 line ids): 2b.12, 2b.11, old 22, 2.19, 2b.2; then a second sample from the same draw: old 46, 2.16, 2.18, 2.28, 2b.3, plus checks for 2b.9 and old 14. Followed through slot 2 with a throwaway spec in `node_modules/.cache/personal-word-beta/fp/T556-review-spec/`; logs `fp/T556-review*.log`, pictures `fp/T556-review-shots/`.
- Followed as written and held: 2b.11 (Font family has a System row; a Sans on-screen document draws in -apple-system), 2.19 (Setup / New projects rows; 60 letters whole; Caret and selection on Appearance; both typeface rows whole at 900), 2b.2 (Read view, floating, 1280 and 1600: footer text at the right, no overlap), old 46, 2.16 (caret selection kept, X does not move while the tab scrolls, Escape returns focus to Settings), 2.18 (line spacing and size change; Preview PDF opens "PDF preview"), 2.28, 2b.3 (peek at 1480, none at 1460 or 1300, docked).
- Corrected (could not be followed as written, or stated a wrong result): old 22 (the popover has no typeface or margins); 2b.12 (the toolbar Font family is always at the top and its list is 266 px, so the quirk cannot show there: now Settings > Appearance > Interface font); old 127 (no typeface in the Export popover); old 14 (`focus.dim` is app-wide, so the row has no mark); old 87 (mixed "tab" and "red window button": the window close is a quit, a tab close always backs up; checked against `BackupTimer.tsx` and `src/native/backup.ts:51-56`); 2.2 (What's new Highlights line 1 names the old product on purpose); 2.15 (no stock list reaches 320 px in the browser; the Interface font list does in the real app); 2.22 ("delete" -> "move to Recently deleted", Decision 7); 2b.4 (VoiceOver line had no trigger: the status line appears only after Load key set); 2b.14 (stale: the FP30 ruling "one heading in the Settings dialog" removed the double heading; browser shows headings Settings, Launch, My setup, Updates, Reset); 3.6 and 3.7 (FP15 reproduced and fixed 60 (Projects page) and 45c (key set line, not template); the notes' "not reproduced: 60, 45c" is wrong).
- Added (owner-look items from HANDOFF.md the sheet missed): 2b.5 now also names FP35's left-aligned headers and the date/choice cells without a boxed border; 2b.2 now names the floating footer band around "Settings".
- Acceptance: each part-1 number appears exactly once as `[old N]` (25/25); every card with SHOTS has a line (FP26 via old 65, FP40 via 2.1/2.2). FP44's VoiceOver line is 2b.4. 2b.9's "900 to 1280" holds (Prose check was in More at 900, 1100, 1280 and 1400).
- Note (not a defect): part 1 rewrites old 9 and 63 while part 4 says "do not retest" them; the card asks for both, and the two lines say different things (the removed choice vs. the new two-choice list).
