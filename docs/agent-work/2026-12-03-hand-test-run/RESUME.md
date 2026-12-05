# Resume point for the hand-test run (written 2026-12-04 by the coordinator)

Codex (GPT-6.1 Terra) ran T1-T4 and T5 lines 4-36, then ran out of usage. State:
- RESULTS has lines 1, 2, 3, 46, 50, 83, 85, 94, 122, 123 and 4-36. FAILs so far: 85 (backup on quit misses the last edit), 9 (start where you stopped opens Projects), 18 (footer drag).
- RUN = node_modules/.cache/personal-word-beta/HT-run/ holds before.tsv, ht-ids.txt (11 HT projects incl. "HT A copy", "HT Defaults"), owner-setup-before.pwsetup, start-state.md (marked incomplete: window place not exposed).
- Settings changed by Codex and not yet put back (T6 does it): Bold key = Shift+Cmd+/ ; footer Character count on; toolbar Zoom hidden + Selection bar mode; Blinking caret off; new-project defaults set (were empty); typefaces in HT A / HT Screenplay (per project, fine); Theme may differ.
- HT Delete now is in the Mac's Trash (line 50). HT Trash 1 is back from the app Trash.

Next: T5 from line 37 (skipping lines already in RESULTS), then T6, then T7.
Batch plan (Sonnet, one at a time): batch A = lines 37-82; batch B = lines 84-127 except done; batch C = T6 + T7.
Progress (update as batches finish):
- batch A: Sonnet stopped at 38 (37 SKIP, 38 PARTIAL). Claude background tools cannot click or type inside the app page (WebKit view counts as a canvas); only app_menu works. Needs full-screen control from line 39.
- batch A (Claude, full-screen attempt): no lines done. Every computer_batch call (screenshot, cursor_position, wait) aborted at once with 'user interrupt' (6 tries over about a minute) although request_full_control said control was already granted. App was running; nothing in it was touched. Next line to do is still 37 (redo), then 38, 39+.
- 2026-12-04: subagents cannot use computer_batch (user interrupt abort). Owner switched the main session to Sonnet; the coordinator now drives lines 37-127 itself, writing each result to RESULTS at once.
- 2026-12-04 main session (Sonnet) progress: done 37-45, 47-49, 53 (OWNER), 58. Next: 59 onward (skip 50-52,54-57 UI unless time). Remember settings changed and to restore via setup load: Tint current line on, Footer Character count on, Blinking caret off, Bold key Shift+Cmd+/, Zoom hidden toolbar, Resume where I stopped, dimmed opacity 0.55.
- 2026-12-04 FINISHED: lines 1-127 all recorded; settings restored via setup load; HT projects trashed; app quit; snapshot diff clean. Remaining: Opus review of report, file FAILs 9/18/77/85 as board tasks, update HANDOFF.
