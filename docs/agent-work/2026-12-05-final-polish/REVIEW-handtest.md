# Review of the v0.4.0 hand-test report (2026-12-06)

Reviewer: independent read-only review, Opus. Inputs: AGENTS.md, `docs/agent-work/2026-12-01-make-it-yours/HANDTEST.md` (the sheet), `HANDTEST-RESULTS.md` (the results), and in this folder `RESEARCH.md`, `OWNER-DECISIONS.md`, `UI-BUGS.md`. I also read the run's own files in `node_modules/.cache/personal-word-beta/HT-run/` (setup files, folder snapshots, the test backups) and a few source files. I did not run the app, any test, any build, or open the owner's projects folder.

How to read references: "results:N" is a line of `HANDTEST-RESULTS.md`, "sheet:N" is a line of `HANDTEST.md`, "hand-test line N" is the numbered line on the sheet. Nothing here is VERIFIED; only the owner can do that.

## 1. Verdict

**CHANGES THE ROUND -- how it works, not what it fixes.** No result overturns an owner decision, and the counts add up. But six things change how the plan should handle its items. (1) The footer-drag failure (line 18) has the same evidence as the toolbar drag (line 33), and the owner says the toolbar drags fine by hand. So the hand test does not show a footer-only bug. The cause may be the computer-use drag, or a press on the name text that both lists share (inferred either way). The plan should get one two-position hand drag from the owner before it hunts a footer bug. (2) Line 47's fix must also stop the failed close backup from being recorded as a failure, or a project brought back by Undo gets no automatic backups for a day. (3) Line 58 is marked PASS, but it shows Cmd+Z right after Replace all, with focus in the Replace box, did not undo the replace. That is line 125's exact expectation, so it belongs beside 30 and 76 in group B, if the owner agrees. (4) The persistence PASSes (1, 2, 122) probably never tested the quit flush, because the app saves 250 ms after typing and computer-use steps are slower than that (inferred). (5) No quit backup ran in the whole session (inferred from the backup folders). That supports the owner's closing of 85/87, but the release notes and sheet still call it a lost-edit defect, and need rewording. (6) The group B items that may not be bugs (60, 45c, 82, plus line 31's Print) need a failing reproduction before anyone "fixes" them. Separately, the report's screenshot folder is empty, and 12 older trashed projects will move to the Mac's Trash on about 2027-01-03.

## 2. Findings

Order: the ones that change the plan come first (F1, F3, F4, F7, F8), then notes, most serious first (F2, F5, F12, F6, F9, F10, F11). The numbers are kept for reference.

**Coverage.** I read all 44 FAIL and PARTIAL lines against the sheet. I checked all 23 PASS lines. These hold as written: 11, 12, 13, 15, 21, 22, 24, 29, 37, 38, 49, 83, 89, 92. Line 83 matters most: it is a top-ten undo and persistence line, and the note covers each toggle, one burst of typing, and the values after relaunch (results:20 against sheet:135). Lines 1 and 2 hold as written but are weaker than they look (F2). Lines 14, 39, 58, 59, 80, 94 and 127 are weaker than PASS (F4, F9, F10). Among the PARTIALs, most are honest about what was not seen. The ones that hide a defect or an open question are 30, 76 (already group B), 31 (F8), 47 (F3) and 87 (F5).

**F1. Lines 18 and 33: the same symptom got FAIL in one and PARTIAL in the other.** Severity: should fix in 0.4.1 (changes the approach).
- Report: line 18 FAIL, "text became selected and the displayed order stayed unchanged" (results:43). Line 33 PARTIAL, "A computer-use drag attempt selected text rather than reordering Zoom; reordering remains unconfirmed" (results:60).
- Evidence: both lists use the same drag hook (`src/settings/FooterItemsList.tsx:67-73`, `src/toolbar/CustomiseToolbar.tsx:70-73`). The drag logic drops a press when a move arrives with no button held (`src/components/dragReorder.ts:99-105`), which a synthetic drag may trigger (inferred). OWNER-DECISIONS.md decision 5 says the toolbar "already drags well" by hand. So the test does not show that the footer differs from the toolbar. Both failed the same way under computer use.
- One real code difference (inferred, may not matter): the footer row wraps the checkbox and the name in one `<label>` (FooterItemsList.tsx:81-84), while the toolbar name is a plain `<span>` (CustomiseToolbar.tsx:90). The toolbar's press handler also ignores presses on any `label` (CustomiseToolbar.tsx:71). Decision 5's new layout, `[dots] [checkbox] [name]`, will put a label into the toolbar row. If the plan wraps the name in a `<label>`, the toolbar name stops being a drag handle.
- Plan: before coding, ask the owner to drag "Page count" by hand once from its name and once from the empty part of the row (RESEARCH.md:65 already suggests this). Then build both lists from one shared row with one rule for where a drag may start.

**F2. Lines 1, 2, 28, 47 and 122: "at once" probably did not beat the autosave.** Severity: note (risk to saved writing; no code change).
- Report: line 1 PASS (results:15), line 2 PASS (results:19), line 122 PARTIAL (results:16). The sheet asks to type and press Cmd+Q "at once" so that the quit has to save the last word (sheet:32, 33, 186).
- Evidence: the save queue writes 250 ms after the last change (`src/save-queue.ts:224-226`). Each computer-use step takes well over a quarter of a second (inferred), and line 1 does not even say "immediately". The recovery journal is also written at once on every change (`src/save-queue.ts:213`), so even an edit the quit missed would show up as "Recovered pending edits", not vanish. So these lines most likely show that normal autosave works, not that the quit or switch path saves an edit that was still waiting.
- Plan: no polish item. Ask the owner to repeat lines 1 and 122 by hand, pressing Cmd+Q within a blink of the last key. Until then, treat the quit-flush path as checked only in browser and unit tests.

**F3. Line 47: the failed close backup switches off backups for the restored project.** Severity: should fix in 0.4.1 (adds to the group B fix).
- Report: "Automatic backup of HT D failed: That did not work." replaced the Moved to Trash notice (results:73).
- Evidence: RESEARCH.md:57-59 found the cause, and it is confirmed in code. When the close backup fails, `recordFailure` stores the failure (`src/app/overlays/BackupTimer.tsx:70`). After that, both the close backup (`:63`) and the hourly check (`:128`) skip that project for 24 hours (`:19-27`). So a project brought back with Undo or Restore gets no automatic backup for the rest of that day, unless the app is restarted (the store lives in memory only).
- Plan: the line-47 fix should skip the close backup for a project being trashed, so no failure is recorded. The fail-first test should also check that a backup still runs for the project after Undo.

**F4. Line 58 is a PASS, but it contains a failure of line 125.** Severity: should fix in 0.4.1 if the owner agrees (scope question).
- Report: "Cmd+Z with the cursor in the Replace box only undid the box's own text; Cmd+Z with the cursor in the editor put all three back" (results:76). "Single Replace was not tried separately." Line 125 is marked "not reached" (results:139).
- Evidence: the sheet asks for "Cmd+Z right after Replace all: only the replace is undone" (sheet:104) and line 125 repeats it (sheet:189). Read literally, Cmd+Z pressed with the cursor in the Replace box after Replace all did not undo the replace. That is where the cursor is likely to be right after Replace all (inferred; the note does not say where focus went after the click). Line 58 is really PARTIAL (single Replace untried), and line 125 really has a result.
- Plan: ask the owner whether Cmd+Z in the find bar, right after Replace all, should undo the replace. If yes, put it in group B beside 30 and 76; all three are about which undo wins (`src/actions/defs/undo.ts:13-26`).

**F5. Lines 85 and 87: no quit backup ran during the whole session.** Severity: note (supports owner decision 3; the documents need correcting).
- Report: line 85 FAIL, "backup on quit omits the last edit" (results:23, results:151). Line 87 PARTIAL says HT D's backup was made "when its tab was closed by Move to Trash" (results:82).
- Evidence: each test project has exactly one dated backup folder (`HT-run/backups/*/`). HT A and HT Trash 1 share one time stamp (06:29:11Z in `.personal-word-backup.json`), and HT B's is 48 seconds later. That fits the timer that backs up open projects when the folder is first set (`BackupTimer.tsx:119-137`), not a quit. Every later quit fell within the hour rule (`src/native/backup.ts:51-56`), so no quit backup ever started. Line 87 also contradicts itself: the same close backup that "made" the 02:17 folder is the one whose failure notice it reports. The 02:17 folder is most likely the backup made when HT D was opened (inferred).
- What this means: decision 3 holds, since the writing was saved and the sheet is wrong. But the quit backup itself (`backupOpenProjectsOnQuit`) has never run in the real app, nor has its 3-second limit with a missing drive (line 88).
- Plan: (a) the 0.4.1 changelog must not say "backup on quit missing the last edit" was fixed. `docs/changelog.md:7` should say it was not a defect: the one-hour rule skipped the quit backup. (b) Rewrite sheet lines 85-87 to the rule as built: a backup when a project opens (none yet, or the newest is a day old), on tab close, and on quit only if the newest is over an hour old and the project changed since it (`src/native/backup.ts:51-56`).

**F6. The report's screenshot evidence does not exist.** Severity: note.
- Report: "screenshots: node_modules/.cache/personal-word-beta/HT-shots/" (results:10).
- Evidence: that folder is empty (made 2026-12-03 20:47; 0 files). So every visual verdict (39-44, 60, 14, 15 and others) rests on the written note alone.
- Plan: the next hand test should save its captures, or say plainly that none are kept.

**F7. Lines 9, 77, 85: the 0.4.0 release notes and the plan's starting list are out of date.** Severity: should fix in 0.4.1 (documents only).
- Evidence: `docs/changelog.md:7` lists four open defects. After OWNER-DECISIONS.md: 9 is removed (decision 2), 77 is scrapped (decision 4), 85 is closed as not a bug (decision 3), and 18 is reframed (decision 5). RESEARCH.md:120 item D(d), "0.4.1 should carry the FAIL fixes", no longer holds.
- Plan: the 0.4.1 notes should say what happened to each of the four. For 77, the plan needs one owner answer before writing anything (see section 4).

**F8. Group B items that may not be bugs.** Severity: should fix in 0.4.1 (method).
- Line 60: "Escape pressed right after did not clear the picks in this try (the cursor may have been in the project search box)" (results:83).
- Line 45c: the note was "not confirmed" in a capture taken 2 seconds later (results:72); a short-lived notice may simply have gone (inferred).
- Line 31 (results:58, not in RESEARCH.md's group B): Print brought Preview up with an Open chooser, not the PDF. The code writes a temp PDF and runs `/usr/bin/open` on it (`src/actions/defs/print.ts:14-19`, `src-tauri/src/shell.rs:85-104`). Whether the PDF was never written or Preview simply showed its own open panel first is unknown. Ask the owner to try File > Print once.
- Line 82: Cmd+End is not a Mac text key (RESEARCH.md:25) (inferred).
- Plan: decision 6 says to fix all that can be fixed. For these three, write the failing test first. If it does not fail, record "not reproduced" and change nothing.

**F9. Line 94 (top ten) PASS does not show the race was hit.** Severity: note.
- Report: "Started the public DOI lookup ... and immediately switched to HT B" (results:18).
- Evidence: a DOI lookup can answer in under a second, and nothing in the note shows it was still waiting at the switch. The browser test that delays the answer does cover it (`tests/my-research.spec.ts:291`). Line 93 was skipped because it "needs live web lookup" (results:95), yet line 94 did a live lookup.
- Plan: call line 94 PARTIAL. No code change.

**F10. Other PASSes that are really PARTIAL.** Severity: note.
- Line 39 (results:66): checked only on the Settings and Projects pages. The sheet asks that "each changes the page" (sheet:79), meaning a document page; no project was open.
- Line 59 (results:78): only two results, so "scroll inside it" (sheet:105) was not tried.
- Line 80 (results:101): the second half, "Already-open three-pane splits still open" (sheet:129), was not tried.
- Line 127 (results:104): the list was not opened, and the box cut off its text. RESEARCH.md:118 puts this same line in group B as a defect, which a PASS contradicts.
- Line 14 (results:39): Left, Home and End were tried; the other arrow keys were not. This is minor.
- With these, the honest count is about PASS 17, PARTIAL 46 (my judgement, not a recount the owner asked for).

**F11. Housekeeping errors in the report.** Severity: note.
- Lines 119-121 are marked OWNER "(needs real Word or a real .docx)" (results:145-147). They are the Dock-quit build lines, which "skip with this build" (sheet:180-182).
- The real-library list (results:155) names 12 projects. `HT-run/start-state.md` lists 13, including "Comments" (a218cbdf). The folder diff shows it unchanged (`before.tsv` and `after.tsv` match), so this is only an omission.
- "The 11 HT projects now sit in .deleted folders" (results:155): the diff shows 10 new `.deleted` folders. HT Delete now went to the Mac's Trash. 12 + 10 matches the final "Trash count 22" (results:158).
- Every older `.deleted` folder grew by exactly 32,788 bytes and shares one mtime. A 20-byte `deleted-at.txt` does not explain that. Possibly SQLite's 32 KB `-shm` file from the read-only open in `src-tauri/src/trash.rs:154-162` (inferred; I did not open the app data folder). Harmless if so, but it is unexplained in the report.
- Results:150 credits "Codex" with lines 1-36 and "the Sonnet main session" with 37-127, while results:1 says "the coordinator". Two testers worked at different depths. Lines 1-36 are the more careful about saying what was not seen.

**F12. Twelve older trashed projects will leave the app's Trash on about 2027-01-03.** Severity: note for the owner.
- Evidence: the first launch stamped every older set-aside project with 2026-12-04 (results:74, 80; `trash.rs:249-259`). The keep time is 30 days (`src/settings/defs/trash.ts:9`). The sweep moves anything older to the Mac's Trash at launch (`trash.rs:263-269`), and it has never run in the real app (line 52 SKIP, results:81).
- Plan: tell the owner the date. From then on, the Mac's Trash is the only copy of those 12 projects, so emptying it erases them.

## 3. SKIP / OWNER lines worth testing (ranked)

1. **123, unchecked half (import while the original exists; split view; late image).** The old build lost writing here, and it has never been tried in the real app. An agent can do it with test projects.
2. **1, 2, 122 again, by hand (see F2).** These are not SKIPs, but the quit flush is still untested natively. Owner, two minutes.
3. **70 (merged table cells, quit and reopen).** This is a new node type through native save and the Rust allowlist, and old builds cannot open it. Agent, test project only.
4. **116 (link opened with unsaved typing).** This saves on a code path that no other line covers. Agent or owner.
5. **52 and 50's recovery half (Trash sweep, drag back from the Mac's Trash).** These are tied to F12; the sweep acts on real projects in about four weeks. Owner, or an agent with "7 days" on a test-only Trash.
6. **90 (History "Restore this" makes a "Before restoring" snapshot)** and the History halves of 46 and 48 (results:21, 74). Restoring is where a missing snapshot costs writing. Agent.
7. **88 and 86 (missing backup drive, backup rules).** The quit backup has never run (F5), so its 3-second limit is unknown. This needs the one-hour wait. Owner.
8. **76, other half (split and merge as one undo step)** and **84 (ruler undo).** Undo lines, related to group B's 30 and 76. Agent.
9. **111, 117 (trashed project in Open Recent; bad links "nothing recreated").** Could a bad link recreate a trashed project? Agent.
10. **100, 104-106, 108 (PDF halves).** An agent can check these PDFs without Word (pdftotext and pdftoppm are installed); 106 is the long footnote. For the .docx halves (99, 101-103, 109), an agent can at least read the document XML; only the final look needs the owner in Word.
11. **79, 81 (three panes at a wide window, dividers).** Owner (needs a wide screen).
12. **4, 5 (window size and second screen).** Owner.
13. **41, 42, 44, 43's colour half (native colour panel).** The Mac's colour panel never showed in any capture (results:68, 69, 71), so no colour was ever picked in the real app. Item 12 reworks these rows; the owner should open the panel once after that change.
14. **Visual-only lines (54-57, 62, 64-69, 71, 73-75, 78, 113-115, 118, 23, 26).** Test 56, 64, 65 and 118 after the items that change them (11, 26, 17, 28).

Do not test: **63** (card view is being removed, item 21), the Selection-bar half of **33** (decision 8), **9** (decision 2), **119-121** (need a special build), and **124** (an instruction to the owner, not a test).

## 4. Conflicts with owner decisions

No line is marked PASS for a feature the owner has removed. These results touch decided or open owner calls, so the plan should neither redo nor undo them:

- **9 FAIL**: the option is being removed (decision 2). Remove or rewrite sheet line 9 (sheet:40).
- **77 FAIL**: scrapped (decision 4). One question for the owner, not an argument: does the "Smart quotes and dashes" checkbox stay, even though it does not stop curly quotes in the Mac app? Whichever answer, `docs/limitations.md` should say so (it has no smart-quotes entry today).
- **85/87**: closed (decision 3). The report and `docs/changelog.md:7` still call it a lost-edit defect (F5, F7).
- **18**: reframed (decision 5). Line 33 bears on its "find out why" (F1).
- **33**: the Selection bar part tested a feature being removed (decision 8).
- **45a**: decision 9 stops a loaded look from taking a name already in use. Loading the saved Default look back will then give a different note than "Loaded the Default look and switched to it." (sheet:85), so update the sheet.
- **63**: card view is being removed (item 21).
- **Lines whose expected text an open owner decision will change**: 10 and 14 ("Every project" mark, item 14); 17 and 44 (caret and selection rows moving to Appearance, item 12); 20, 22 and 127 (export and Page tab, items 13 and 23); 46-52 and 49 ("Trash" renamed, item 20; if the owner picks "Delete" as the verb, line 49's "there is no Delete" turns around); 27 ("every action's key can be changed" against item 8 hiding some); 64 (item 26); 65 (align dropdown, item 17); 118 (What's new, item 28).

## 5. Count check and missing headings

**Count check.** I re-counted every numbered result line (results:15-147): PASS 23, FAIL 4, PARTIAL 40, SKIP 47, OWNER 13, total 127. Each of the lines 1-127 appears once: none is missing and none is repeated. This matches the summary (results:150). The "Not reached" list (results:152) matches the 35 lines marked "not reached". The other 12 SKIPs (6, 7, 52, 79, 81, 93, 95-98, 107, 111) have their own reasons. **No arithmetic mismatch.** The verdicts behind the counts are another matter (F4, F10).

**Missing headings.** The results file has headings only up to "Actions, keys and menu bar" (results:50). Ten of the sheet's sections have none. Each is listed with the result-file line where its first result appears:

| Sheet section (HANDTEST.md name) | Goes before results line | Hand-test lines found there |
|---|---|---|
| Looks | 66 | 39-45 |
| Projects page and Trash | 73 | 47, 48, 49 |
| Writing | 76 | 58 |
| Undo and safety | 79 | 92 |
| Added at the gate review | 85 | 126 |
| Mac: Dock, links, updates | 86 | 110, 112, 111 |
| Exports (open the .docx in Word, the PDF in Preview) | 91 | 108, 107 |
| Research and citations | 95 | 93, 95-98 |
| Panes and split | 100 | 79-82 |
| Things fixed since your installed build | 138 | 124, 125 |

Adding headings alone will not fix the file. From results:76 on, the sections are interleaved, so a heading would sit over lines from other sections. Projects page and Trash comes back at 77, 80 and 105. Writing comes back at 78, 83, 89, 94 and 109. Undo and safety comes back at 82, 93 and 123. Added at the gate review comes back at 104. Mac comes back at 132 and 145. Exports comes back at 128 and 140. To tidy the file, sort the result lines into the sheet's order and then add the ten headings. ("Not hand tests", sheet lines 128-130, has no result lines, which is correct.)

## 6. What I did not check

- I ran nothing: no app, no tests, no builds. Every code statement above is from reading the files, and is CLAIMED at most.
- I did not open the owner's projects folder or app data. The 32,788-byte growth (F11) and the real projects' safety rest only on the run's own `before.tsv` and `after.tsv`.
- I did not see any screenshot, because none were kept (F6). I could not check visual verdicts beyond their wording.
- I did not read the PDF the run exported (`HT-run/HT A copy.pdf`) or the test backups' text, beyond their metadata and folder names.
- I did not check that the hand-tested app (sha 544f05c1) is the released 0.4.0 app. Between the wave-4 commit 750bc12 and the release commit 979e992, git shows only version-number changes in `package.json`, `Cargo.toml`, `Cargo.lock` and `tauri.conf.json`. The build's own commit is not recorded, so "same code" is (inferred).
- I did not re-check the RESEARCH.md root causes beyond what the findings cite, and I did not review UI-BUGS.md items 1-29 against the code.
- I did not check `team/` board state or `HANDOFF.md`.
