# FIN-3a (T1064) -- the hand-test sheet, everything except the scrolling view
Agent w3-sonnet-b (Sonnet 5.5). CLAIMED, never VERIFIED. A document card: no browser tests, nothing run in the Mac app.

## What was written
- `HANDTEST.md`: Part A, 133 numbered lines in groups (set-up, A the 2560 x 1440 window first, B owner questions, C small windows, D split view, E typing/undo/damaged files, F keyboard, G Research/PDF, H Projects, I Read/exports/Word, J Settings/History/Comments, K looks, L menus, M decisions about process, N scrolling view). Part B: evidence (build record, ledger sheet rows, decisions 6 to 30 with the decision 30 table at 390 / 577 / 720, scenes CS-1 to CS-9 with variant ids, before sources, after takers, INTEGRATION.md rows copied, V1 to V8, open rows).
- `NATIVE.md`: throwaway home with both `HOME=` and `CFFIXED_USER_HOME=`, backup, Save-panel keys (FX-y), running order mapped to HANDTEST lines, Results table (all "not run").
- `tools/handtestcheck.py` (`--final` option).
- Added as asked: Undo with a menu open (line 29, MAC-1), notice over More / word count (line 17), "Start new project" dark Default contrast (line 18); scroll-bar drag first, wheel notch and trackpad after a sidebar click, fling then click / scroll-bar drag / PageUp / flicker, non-decaying momentum, as OPEN lines 120 to 123.

## Checks (CLAIMED)
- `python3 docs/agent-work/2026-12-13-0.7.0/tools/handtestcheck.py` -> PASS; reports OPEN lines 119 to 133, scene variants CS-9.a to CS-9.d, and SC-12 (a note that appeared after the sheet was written, not yet in it).
- Fail-first on a scratch copy (scratchpad `scr/`): deleting the "Words about Word" line -> FAIL (numbering, FX-v, FX-w missing); renaming V5's row and the CS-3.d30-577 variant -> FAIL naming both. `--final` fails on 23 OPEN rows, 9 OPEN (FIN-4/5) marks and the unfilled NATIVE.md results.

## Left for T1030
- Rewrite lines 119 to 133 (group N, plus the D18 line 119) with real steps once the switch (SC-18) exists; fill CS-9.a to CS-9.d (before source is W0-B `editor-sidebar`; browser and Mac cells are marked OPEN).
- Add any SC card notes written since (SC-12 now) to those lines; the checker names them.
- Part B B7 lists the open lines; run the checker with `--final` at the end.
- INTEGRATION.md has no rows for Wave 2 cards T999 to T1013 and T1042 to T1052: those scenes stay "unknown" until run; the checker warns if rows are added after this copy.

## Differences and choices
- The Mac "before" pictures for CS-1, CS-2 are 0.6.0 library rows (L142, L143-p1), not the same size or data; said on each row.
- Decision 8, 9, 24, 29 lines are "read, nothing to do" (group M).
- The "No hand check" list: FX-13, KB-2, SC-1, SC-4, SC-5, SC-PURE.
- Needs the owner's real projects: none. Sample projects only.

## T1030 -- the scrolling view's lines, CS-9 and the first group (w3-sonnet-d, Sonnet 5.5). CLAIMED, never VERIFIED
Written in a scratch copy (scratchpad/T1030, untouched base in T1030-base) because T1064's paths were held in review; to be copied into the project when the coordinator says. No browser, no Mac app, no code, no tests.
- HANDTEST.md: lines 119 to 143 rewritten from the SC notes' "Mac-only check" lines and the code (the switch is Settings > Writing > Page, View menu, command palette; no key; per project; paused by two writing panes). New: page number at zoom 50 and 150 (125), View menu tick both ways (126), on/off with the caret mid-section and typing at once (127), arrow keys between sections (128), Undo after changing section (131), memory feel (140), reopening (142). A short first group "Start here" (20 lines, words first, then the scrolling view, then Waves 1 and 2 visible changes) sits before Set-up; Part C lists 16 rulings the owner may overrule.
- CS-9: browser a, b, d "pass from specs" (sc-targets, sc-follow, sc-reveal; no picture), c unknown (no spec runs Focus, a PDF and the keyboard together); Mac cells unknown. INTEGRATION.md has no CS-9 row; the evidence rows say so. Nearly-identical names: unknown (no spec uses them).
- NATIVE.md step 13 now lines 119-143; CS-9 in step 13.
- tools/handtestcheck.py: skips REVIEW-* note stems (REVIEW-SC-24 made the old copy fail), checks the Start-here group (15 to 25 lines, all real, none open), twelve scrolling-view topics, and Part C.
- Checks: checker PASS; `--final` fails only on FIN-4/FIN-5 work (after pictures, browser and Mac results, NATIVE results, 8 OPEN FIN-4/5 marks). Fail-first on a scratch copy: deleting line 121 failed (numbering, Start here, "wheel notch" topic missing, NATIVE range); naming a nonexistent line in Start here failed.
- Not done, for the owner: Part C item 13 and 15 come from cards' notes, not from a RULING line.
- T1030

## T1030 second part (after T1064's approval and notes/REVIEW-FIN.md). CLAIMED
- Copied the scratch work in after checking the four files equalled the base. Fixed REVIEW-FIN "For T1030" 1 to 10: the start box and lines 2 and 3 (the throwaway home is the only way, now only through tools/ht-session.sh backup / start / check, each in a code block); NATIVE.md steps 0 to 5, 2a, S0/S2 wording, four places in the backup; lines 52 to 55 and 59 (sample used, who prepares damaged copies: the outside agent or coordinator, in the throwaway home, else "unknown: needs a prepared copy"); line 55 "Snapshots & history"; the checker skips REVIEW-* notes. Taken from BRIEF-T1032: Save/Open panels (Cmd+Shift+G, never Replace), no personalword:// links, no Reopen buttons, Trash, Show in Finder, who does what, sittings. Start here is the first pass after S0 and S1 in NATIVE.md; each step names outside agent or owner.
- CS-9 evidence row corrected from v7/MERGE-logs/MERGE9-webkit.log (all sc specs in WebKit: sc-targets 16, sc-follow 11, sc-reveal 11, sc-focus 5, sc-panes 6, sc-arrows 27 passed; 230 passed, 57 skipped).
- Checker new safety checks (start box, script commands, 2a); fail-first on a scratch copy with the script commands cut: FAIL naming them; with the old "safer way" line: FAIL.

Plain run:
```
lines 143; sheet rows 14; cards with a Mac check 249; decisions 6-30; scenes CS-1..CS-9; V1..V8
OPEN (OPEN: waits for T1030): lines []; scene variants []; SC cards not yet in sheet none
OPEN count: 0; pending FIN-4/FIN-5 cells: 67; other OPEN (FIN-4/5) marks: 8
PASS
```
--final (fails only on FIN-4/FIN-5 work: after pictures, browser and Mac results, NATIVE results, 8 OPEN marks), summary:
```
lines 143; sheet rows 14; cards with a Mac check 249; decisions 6-30; scenes CS-1..CS-9; V1..V8
OPEN (OPEN: waits for T1030): lines []; scene variants []; SC cards not yet in sheet none
OPEN count: 0; pending FIN-4/FIN-5 cells: 67; other OPEN (FIN-4/5) marks: 8
FAIL
 - 8 OPEN (FIN-4/5) mark(s) remain
```
