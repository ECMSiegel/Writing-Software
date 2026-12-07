# Hand-test results (run by the coordinator with computer use)

Owner answer (54), 2026-12-03: the coordinator runs HANDTEST.md in the new build
(src-tauri/target/release/bundle/macos/Personal Word.app, folio sha256 544f05c1...f819) on the owner's real library.
Limits: fresh test projects (titles start "HT ") for anything that deletes, trashes, replaces or imports; never edit real writing;
test projects to Trash at the end. No backup (owner's choice). Not done by the coordinator (owner's): Reduce Motion, Learn Spelling,
opening exports in Word, second monitor, log-out/shut-down, Dock-quit build lines.
Every PASS here is CLAIMED (computer use in the real app), not VERIFIED, until the owner confirms.

Format: `N. PASS | FAIL | PARTIAL | SKIP (reason) | OWNER -- what was seen` (screenshots: node_modules/.cache/personal-word-beta/HT-shots/)

## Results
### Start and windows

1. PASS -- In HT A / Second, HTmark1a remained after typing then Cmd+Q and reopening; HTmark1b remained after typing then Personal Word > Quit and reopening. Both markers were visible in the editor.
2. PASS -- Typed HTmark2a in HT A / Opening, pressed Cmd+W immediately, reopened the approved app and project, and saw HTmark2a in the section.
3. PARTIAL -- Plain open launched the approved app and the Projects window was visible. The available snapshot does not establish whether a transient resize, jump, doubled startup, or immediate foreground keyboard focus occurred during launch. [retest in FP44]
4. OWNER -- The available Mac app inventory does not expose window coordinates or dimensions, so the three-cycle size and position comparison cannot be established or reliably restored here.
5. PARTIAL -- Entered full screen, quit and reopened; the standard window controls returned, indicating a windowed launch. Exact earlier dimensions were unavailable to compare. Second-monitor disconnect remains OWNER. [retest in FP44]
6. SKIP (clearing saved window place touches app data) -- not attempted.
7. SKIP (optional broken-page test) -- not attempted.
8. OWNER -- Comparison requires the old build, which the plan prohibits opening against this library.
9. FAIL -- With Resume where I stopped selected, opened HT A / Second and quit; both the first try and a repeat reopened on Projects instead of that section. Reopen the last project and its tabs did reopen HT A, but at Opening rather than Second. The original Show the Projects page mode had opened Projects in earlier relaunches. [fixed by FP14]

### Settings

10. PARTIAL -- In HT A, all eight named tabs and settings search were visible; searching caret showed matching Writing controls, Every project scope labels, and per-row Reset buttons. General also showed reset-all controls. Not every setting was inspected for scope and reset. [retest in FP44]
11. PASS -- Saved HT-setup.pwsetup in the run folder, changed Theme from System to Light, and loaded that file. The app reported Setup loaded and Theme returned to System. A second Mac was not tested, as permitted by the sheet.
12. PASS -- Turned Page numbers off in HT A, chose its page/export setup for new projects, then created HT Defaults. Its Page setup showed Page numbers off. The original empty defaults must be cleared during put-back.
13. PASS -- Cmd+comma opened Settings from the Projects page and Project settings from HT Defaults.
14. PASS -- The opacity slider appeared as a thin line with a square accent thumb and no fill in app Light and Dark themes. With keyboard focus, Home set 0.10, End 0.60, and Left stepped to 0.55.
15. PASS -- Tabbing from settings search reached the slider; WebKit displayed a complete rectangular focus ring around the strip in both Light and Dark app themes.
16. PARTIAL -- Turned Blinking caret off and focused the empty HT Defaults editor. A caret was visible in two still screenshots; still images cannot establish whether it continued blinking over time. [retest in FP44]
17. PARTIAL -- Before choosing colours, the light-theme swatches showed dark grey caret and light blue selection; dark-theme swatches showed near-white caret and darker blue selection. Their exact match to the rendered editor colours was not measured. [retest in FP44]
18. FAIL -- Dragging the Page count label toward Word count was expected to reorder the footer. In two computer-use drag attempts, text became selected and the displayed order stayed unchanged; the cursor shape was not established. Ticking and unticking Character count kept focus on that checkbox and updated the footer. [fixed by FP21; owner 2026-12-06: dragging by hand works, not a bug]
19. PARTIAL -- Enabling Character count added it after Word count in the footer and it remained visible after quit and reopen. The other footer items and every possible ordering were not checked. [retest in FP44]
20. PARTIAL -- In HT A, On-screen began at As before and Exported was Sans. Setting On-screen to American Typewriter left Exported at Sans; choosing Times New Roman for Exported left On-screen at American Typewriter. Copy from on screen selected American Typewriter for export and displayed Word/PDF fallback guidance. Editor appearance and actual exported files were not checked for this line. [retest in FP44]
21. PASS -- In HT Screenplay, changed only the exported typeface from Courier New to Times New Roman. The editor font menu still selected Courier New, the screenplay-style menu remained available, and Tab changed the current style from Scene to Action.
22. PASS -- Export > Export settings opened Page settings scrolled to Export document and focused its first control, Export typeface.
23. OWNER -- Learn Spelling is a Mac spelling-menu check outside the approved agent steps.

### Actions, keys and menu bar

24. PASS -- In HT A, single presses of Cmd+B, Cmd+I and Shift+Cmd+S each turned on the respective toolbar state; Option+Cmd+S opened one named-snapshot dialog, which was cancelled.
25. PARTIAL -- Opened each named native menu. Personal Word listed Services, Hide, Hide Others and Show All; Window listed Minimize, Zoom, Close Window and Toggle Full Screen. File, Edit, View, Insert, Format and Go exposed actions. Menu attachment and Help search were not established visually in this check. [retest in FP44]
26. OWNER -- The Help menu exposed no search field through computer-use accessibility, and its screenshot was unavailable. The attempted Bold input went into HT A instead; no real project was edited.
27. PARTIAL -- Rebound Bold to Option+Cmd+B; Settings displayed the new binding. Native menu accessibility exposed the Bold item but not its key equivalent, so immediate menu reflection could not be checked. Some rows are labelled Not editable, so the sheet's every-action claim was not established. [retest in FP44]
28. PARTIAL -- Assigned Bold Shift+Cmd+/; the named native menus still opened with their action lists, except Help remained inaccessible to the tool. HTmark28a survived immediate Cmd+Q and reopening. Full visual menu completeness could not be established. [retest in FP44]
29. PASS -- Insert menu listed Insert page break with the shift-return mark. Shift+Return in HT A inserted one Page break and raised the section to two pages; Shift+Return in the Settings search field left its text unchanged and did not add another break.
30. PARTIAL -- Deleted the HT A section Undo fixture, then chose Edit > Undo and pressed Cmd+Z. Neither restored that section in the observed sidebar. The deletion notice separately offered an Undo button, which was not tested in this comparison. [fixed by FP12]
31. PARTIAL -- Chose File > Print twice in HT A. Preview became running, but computer use exposed an Open chooser rather than a PDF document, so the generated PDF could not be confirmed. Preview was closed. With no project open, Print was disabled in the earlier File menu; rebound menu key equivalents were not exposed by accessibility. [retest in FP44]
32. PARTIAL -- Shift+Cmd+P opened the palette both inside HT A and on Projects. It displayed grouped actions and their keys, including the rebound Bold key in HT A. The complete action inventory was not exhaustively compared. [retest in FP44]
33. PARTIAL -- Hiding Zoom removed Editor zoom from HT A's formatting toolbar. Switching to Selection bar hid the full toolbar and selecting Test text showed Selection formatting. A computer-use drag attempt selected text rather than reordering Zoom; reordering remains unconfirmed. [fixed by FP16 and FP21]
34. PARTIAL -- Cmd+F opened Find in HT A and Option+Cmd+F revealed Replace. Cmd+G and Shift+Cmd+G left the single 1-of-1 hit visible, so advancing between multiple hits was not established. [retest in FP44]
35. PARTIAL -- Edit listed Find, Find next, Find previous, Find and replace, and Replace in project. Native menu accessibility did not expose key equivalents, so a duplicate Cmd+G assignment could not be ruled out from the menu. [retest in FP44]
36. PARTIAL -- Tab reached Match case in the find bar and displayed a focus outline. The available computer-use API does not expose hover, and the 25 percent icon growth was not measured. Reduce Motion remains OWNER. [retest in FP44]
37. PASS -- In HT A with the cursor in the text, zoom started at 75 %. Cmd+= once gave 100 %; Cmd+- once gave 75 %, again gave 50 %: one step per press (menu and editor did not both fire). Zoom restored to 75 % afterwards.
38. PASS -- Cmd+= with focus in the find bar went 50 % to 75 % then 100 % in one step each; with focus in the sidebar (Opening row clicked) it went 100 % to 125 %. The View menu shows Zoom in Cmd+= and Zoom out Cmd+-; on the Projects page both are dimmed (grey). Zoom put back to 75 %.

### Looks

39. PASS -- Settings > Appearance > Look: Default, Paper, Sepia, Night and High contrast each changed the settings page and the Projects page behind it (Paper white, Sepia cream, Night dark blue-grey, High contrast black with white outlines); text stayed readable in all four. Changed back to Default.
40. PARTIAL -- Paper: title bar light while the Mac is dark (seen). Night with Appearance Light: whole window and title bar light; Night with System: dark (the Mac is dark); Night with Dark: dark. Back on Default look the Appearance row (System/Light/Dark) works again. Not checked: the Mac set to light (Mac setting, owner). Appearance is back on System. [retest in FP44]
41. PARTIAL -- Settings > Appearance > Page colour > Custom opened a colour swatch but the Mac's native colour panel did not appear on any screen the tools could capture, so no dark page colour could be chosen; page text on a dark sheet in a light app, Read and Bibliography were not checked. Page colour was set back to Default with its Reset link. [retest in FP44]
42. PARTIAL -- Settings > Appearance > Accent colour offers Default, System and Custom. Choosing System was accepted (a Reset link appeared) but looked the same blue as Default, so whether it follows the Mac accent was not shown (the Mac's accent colour is probably blue). Custom opens the Mac's native colour panel, which no screen capture showed, so the panel from the header menu and from Settings was not checked. Accent set back to Default. [retest in FP44]
43. PARTIAL -- Interface text size Largest made all interface text visibly bigger; density Roomy gave the Projects rows more space (about 24 px between rows against 23); nothing overlapped, in light theme. Page colour and desk colour use the native colour panel, so they were not changed (see 41). Text size, density and Appearance put back to Default, Regular and System. [retest in FP44]
44. PARTIAL -- Settings > Writing > Caret and selection: ticking Tint the current line showed a slightly lighter bar behind the line with the cursor in HT A. Caret and selection colours open the Mac's native colour panel, which no screen capture showed, so those two were not changed. (Tint left on; the coordinator's setup load puts it back.) [retest in FP44]
45. PARTIAL -- (a) Look: "Save this look..." opened the Mac's Save sheet; saved HT-look-default.pwlook (valid JSON, 150 bytes) and the note said "Saved the Default look.". After switching to Paper, "Load a look..." opened the file chooser; choosing that file gave "Loaded the Default look and switched to it." and the look went back to Default. PASS. (c) Key set: "Save key set..." saved HT-keys.pwkeys (holds Bold = Shift+Cmd+/); "Load key set..." accepted the file but no "Loaded n shortcuts" note showed in the capture taken 2 seconds later, so not confirmed. (b) Template save/load was not tried. [fixed by FP15]

### Projects page and Trash

46. PARTIAL -- Moved HT Trash 1 to Trash; the Moved to Trash notice offered Undo. Undo restored the row, 10 words and both sections, and the first section reopened with its text. History preservation was not compared against a known pre-existing snapshot. [retest in FP44]
47. PARTIAL -- Opened HT D, typed HTmark47a at once, clicked Projects and used Move to Trash on HT D: the tab disappeared and the row left the list. The notice that appeared was "Automatic backup of HT D failed: That did not work." (see 85-87), not the Moved to Trash notice with Undo, so the Undo button was not seen here. Restoring HT D from the Trash window and reopening it showed "Test text one two three. HTmark47a" (6 words): the sentence was saved. [fixed by FP11]
48. PARTIAL -- Opened Trash (13) from the Projects page: ONE Trash window with title, date and words for each row. Restore on HT D took it out of the list, the Projects page count went from Trash (13) to Trash (12), and HT D came back with its text. History inside the restored project was not compared. Every older trashed project shows 12/4/2026 as its date (expected: the first launch stamps projects that had no date). [retest in FP44]
49. PASS -- Right-click on HT C: Pin to top, Move up, Move down, Move to folder..., Duplicate, Copy Link, Move to Trash. There is no Delete.
50. PARTIAL -- Delete now removed HT Delete now from the app Trash. Finder showed ~/.Trash/ff9c185a-6227-4e75-87a1-2fd27d5330e8.deleted containing project.sqlite3, project.json, manuscript.txt, snapshots, attachments, and deleted-at.txt. Recovery by dragging it back was deliberately not attempted, as the approved plan requires. [retest in FP44]
51. PARTIAL -- Looked only. The Trash window shows a date for each project (all older ones show 12/4/2026, the first-launch stamp). Settings > Storage > Trash, "Keep in Trash for" lists Never, 7 days, 30 days (current) and 90 days. The value was not changed (the Trash holds 12 real projects). The wait for the real move to the Mac's Trash was not tested. [retest in FP44]
52. SKIP (no suitable test project; the Trash holds real projects)
53. OWNER -- (not done) Clicking a row on the Projects page opens the project, and Shift-click and Tab did not select a row without opening it under computer control, so Peek (Space) could not be reached.
54. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
55. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
56. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
57. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)

### Writing

58. PASS -- HT Trash 1: typed " HTmark58a text text"; Cmd+F with "text" showed 1 of 3 and highlighted hits; Alt+Cmd+F opened Replace; Replace all with WORD changed all three. Cmd+Z with the cursor in the Replace box only undid the box's own text; Cmd+Z with the cursor in the editor put all three "text" words back and left the typed words. Single Replace was not tried separately. [fixed by FP13]
59. PASS -- HT Trash 1: Find in project for "text" listed Opening (3 hits) and Second (1 hit) in the sidebar with snippets and a Replace in project link, without covering the bottom rows. Replace in project (text to BOX, 4 matches) changed both sections; one Cmd+Z with the cursor in the editor put all four back (Opening 3 and Second 1 listed again). Snippets starting mid-word were not seen with this text.
60. PARTIAL -- HT Trash 1 sidebar: click Opening then Shift-click Second selected both rows; both showed in the accent colour (red in Color palette) with no fill, dark theme. Escape pressed right after did not clear the picks in this try (the cursor may have been in the project search box). Shift+Cmd-click removal, Cmd-click open-beside, Plain palette and light theme were not tried. [fixed by FP15]
61. PARTIAL -- With both sections picked, right-click gave a menu with "Delete 2 sections". It deleted both (the editor showed "A little room to begin") and a notice "Deleted 2 sections. Undo is available until the next project change." appeared; one click on Undo brought both sections back with their text. The "Before deleting 2 sections" snapshot, drag-moving a block and Move to header were not checked. [retest in FP44]
62. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
63. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
64. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
65. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
66. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
67. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
68. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
69. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
70. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
71. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
72. PARTIAL -- HT A copy: typed a line (HTmark72a quote line), clicked the Block quote toolbar button (a quote bar appeared at the left of the line), then Cmd+Z took the quote bar off and left the typed words: block quote is its own undo step. Heading 1/2 by shortcut was not tried. [retest in FP44]
73. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
74. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
75. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
76. PARTIAL -- Right-click Opening > Duplicate made 'Opening copy' below it. Cmd+Z straight after (focus in the editor) took back one typed character instead of the duplicate; split and merge not tried. Undo of the duplicate not shown. [fixed by FP12]
77. FAIL -- Settings > Writing > Typing: Smart quotes and dashes was unticked (checked again in Settings: box empty). Typing a straight quote in HT A copy still produced curly quotes: "z" and "y" came out as the same slanted pair as the "q" typed while it was on (two tries, zoomed). Possible cause (inferred, not checked): the Mac's own smart-quote substitution in the web view is not switched off by the app's setting. The setting is app-wide and is put back to ticked by the setup load. [closed by the owner 2026-12-06]
78. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)

### Panes and split

79. SKIP (window is about 1,000 px wide, three panes not possible here; needs the owner's wide window)
80. PASS -- Open beside twice in HT A copy at the narrow window: two panes open, the third attempt shows the notice 'A third pane needs at least 420 px for each pane' and no third pane.
81. SKIP (dividers not dragged: time)
82. PARTIAL -- Opened two panes of HT A copy, typed in the right pane (HTmark82R kept) and clicked into the left; closing the left pane left the right with its text intact. Cmd+End did not jump to the end, so typed text landed mid-line; toolbar following focus not checked. [retest in FP44]

### Undo and safety

83. PASS -- In HT A, Cmd+Z restored Page numbers on, Different first page off, Position Bottom right, and cleared one burst of Page header text. After quit and relaunch, all four undone values remained.
84. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
85. FAIL -- Expected the dated backup made on quit to include the saved edit. First try: edited HT A, waited for Saved, then Cmd+Q; HT A (736bac2e)/2026-12-04 0129/manuscript.txt contained the earlier text and omitted the displayed edit. Second try: opened HT B, typed HTmark85b, saw the complete marker and Saved, then Cmd+Q; HT B (c6933a4d)/2026-12-04 0129/manuscript.txt omitted HTmark85b. Both dated folders contained readable manuscript.txt files. The exact time at which each folder was created relative to the edit was not observed. [closed by the owner 2026-12-06]
86. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
87. PARTIAL -- Backup folder is HT-run/backups (set by the earlier run). Backups appeared for HT D (02:17, when its tab was closed by Move to Trash) and HT C (02:18, when its tab was left), each with a readable manuscript.txt. But the HT D backup's manuscript.txt reads "Test text one two three." and omits HTmark47a, typed about two seconds before and shown saved in the project: the same last-edit-missing problem as the FAIL on line 85. Moving HT D to the Trash also raised "Automatic backup of HT D failed: That did not work." Red-button close and the one-hour wait were not tested. [closed by the owner 2026-12-06]
88. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
89. PASS -- Clicking Saved opened a popover: Last saved time, Storage check Passed, Safety copy from the last session (None yet), Readable copy Up to date, Last backup time, Show in Finder. Plain information.
90. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
91. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
92. PASS -- HT Trash 1: right-click Second section > Delete showed no confirm box; a notice "Deleted Second. Undo is available until the next project change." with an Undo button appeared. Undo brought the section back with its text ("Test text four five six.").

### Research and citations

93. SKIP (needs live web lookup; skipped to protect real data/time)
94. PASS -- Started the public DOI lookup 10.1038/nature12373 in HT A and immediately switched to HT B. HT B showed no source and its Notes tab said no notes; returning to HT A showed the looked-up Kucsko source in its research list.
95. SKIP (research panel not exercised in this session: time)
96. SKIP (needs a real .ris/.enw file; none available)
97. SKIP (needs a PDF attachment; not exercised)
98. SKIP (research panel/folder sources not exercised: time)

### Exports (open the .docx in Word, the PDF in Preview)

99. OWNER (needs real Word or a real .docx; not tried)
100. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
101. OWNER (needs real Word or a real .docx; not tried)
102. OWNER (needs real Word or a real .docx; not tried)
103. OWNER (needs real Word or a real .docx; not tried)
104. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
105. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
106. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
107. SKIP (fonts export panel not exercised: time; Word needed to open .docx)
108. PARTIAL -- HT A copy exported to PDF (saved in RUN folder): 1 page, text correct and in order, size per pdfinfo; margins not changed or measured, .docx not exported (Word-dependent -- owner) [retest in FP44]
109. OWNER (needs real Word or a real .docx; not tried)

### Mac: Dock, links, updates

110. PARTIAL -- File > Open Recent listed the eight HT projects I had opened, newest first (HT Trash 1, HT C, HT D, HT A, HT Screenplay, HT Defaults, HT B, HT A copy) with Clear Menu at the bottom. Clicking the oldest (HT A copy) opened it and moved it to the top. Rename showing the new title was not tried. [retest in FP44]
111. SKIP (not reached: needs a listed project trashed and reopened; the coordinator's run moved on)
112. PARTIAL -- Clear Menu emptied the list: it then shows "No Recent Projects" and Clear Menu is dimmed, and every project is still on the Projects page. A project titled Tom & Jerry was not tried. (This also puts Open Recent back to its starting state, empty.) [retest in FP44]
113. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
114. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
115. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
116. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
117. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
118. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
119. OWNER (needs real Word or a real .docx; not tried)
120. OWNER (needs real Word or a real .docx; not tried)
121. OWNER (needs real Word or a real .docx; not tried)

### Things fixed since your installed build

122. PARTIAL -- Typed HTmark122a in HT A / Second, immediately switched to HT B and typed HTmark122b, then quit and reopened. Both markers appeared in their respective sections, with no recovery notice observed. A persistent save failure was not induced, so the waiting behavior for that case was not checked. [retest in FP44]
123. PARTIAL -- Duplicated HT A as HT A copy. In matching Opening sections, HTmark123b appeared only in the copy and HTmark123a only in the original after switching tabs. Split view, late image insertion, and import were not checked. [retest in FP44]
124. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)
125. SKIP (not reached: the run stopped here for time; nothing tested, nothing assumed)

### Added at the gate review

126. PARTIAL -- HT Trash 1 section: Cmd+A then Cmd+X emptied the section (0 words) and Cmd+V put the whole text back (8 words); Cmd+A, Cmd+C, End, Cmd+V left the text as it was (8 words, 44 characters), so copy is not proven apart from cut. The Projects-page search box was not tried. [retest in FP44]
127. PASS -- Project settings > Page: the On screen list reads 'Sans (the interface font)'; the Exported document box shows 'Sans (Arial in Word, Noto Sans in …' (cut off by the box width; full text of the list entry not read). [fixed by FP34]

## Summary (2026-12-04, all CLAIMED, none VERIFIED)
127 lines: PASS 23, FAIL 4, PARTIAL 40, SKIP 47, OWNER 13 (total 127 -- here counted from the numbered lines). Codex did lines 1-36, the Sonnet main session did 37-127.
FAILs: 9 (start where you stopped lands on Projects / wrong section), 18 (footer drag does not reorder), 77 (Smart quotes off still gives curly quotes), 85 (backup on quit omits the last edit). Related PARTIAL defects: 47 ("Automatic backup failed" when trashing; hides Undo), 87 (backup on close omits the last edit).
Not reached (SKIP, not tested): lines 54-57, 62-71, 73-75, 78, 84, 86, 88, 90, 91, 100, 104-106, 113-118, 124, 125, plus others marked SKIP above. Word-dependent lines are OWNER.

## Real-library check
Real projects (compared by 8-char id prefix and word count on the Projects page against start-state.md): Hello Angela 13, Codex native checks 2,117, MUSGIHDB 0, Muchacho Watch Himself 0, Essay 0, screenP 4, Ugua 0, Hola Mi Hermana 0, Muchacho 24, Blank Example 0, Blank Ex 4, Story 0: all unchanged. Folder snapshot diff (before.tsv vs after.tsv): the only non-.deleted changes are library.json and library.backup.json. The 11 HT projects now sit in .deleted folders; older .deleted folders show a new mtime/size because the startup Trash sweep wrote deleted-at.txt into them (expected).

## Put back
App-wide settings restored by loading owner-setup-before.pwsetup (focus dim 0.35, Smart quotes on, launch to Projects, caret blink, footer, toolbar all verified from the file/screen). All HT projects moved to the app's Trash (Trash count 22 at the end); the PDF written during the run is in node_modules/.cache/personal-word-beta/HT-run/. App quit. Not re-checked by eye after load: Smart quotes tick, Bold key, toolbar order (they are in the loaded file).
