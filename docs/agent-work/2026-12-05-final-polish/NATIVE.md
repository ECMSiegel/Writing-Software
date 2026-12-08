# FP44 -- hand checks in the real app (Writing Software 0.5.0), 2026-12-07

Status: every result here is CLAIMED. Nothing is VERIFIED until the owner confirms it in real use.

Update, 2026-12-07 night: the six FAILs and the doubled look were fixed and re-checked in a second screen session. That session also did 3.1, 3.12 and the Read-view peek. See "Native fixes session" at the end.

- **Who and how:** coordinator agent-f2e0, from the main session, with computer use (full-screen control, approved by the owner at the Mac).
- **App:** `src-tauri/target/release/bundle/macos/Writing Software.app` (com.folio.writing, 0.5.0, built from 2fe9674). The window was about 1440 x 900, in the owner's dark System appearance unless a line says Light.
- **Pictures:** `node_modules/.cache/personal-word-beta/fp/FP44/NN-*.jpg` (git-ignored). Below they are named by number only.
- **Rule lifted for this run only** (owner, 2026-12-07: "Real app, rule lifted"). Safeguards followed:
  - backups were taken first: `fp/FP44/appdata-backup-20261207-1939/`, `webkit-backup-1940/`, `prefs-backup.plist`;
  - work was done only in new "HANDTEST" projects;
  - FP44 step 10 (Trash sweep) was not done: it needs a separate yes.

## Proof the owner's data was not touched (checked after quitting)
- **Projects:** all 35 `project.json` files in the owner's projects folder are byte-identical to the backup. `library.json` is identical too.
- **New folders:** only HANDTEST A, B and C (`b4d49eb3…`, `7efe8366…`, `d5a5e231…`).
- **HANDTEST D** was removed with "Delete now" (line old 50), so it is not in the folder.
- **Settings** (`folio.workspace.settings`): identical to the backup except one key, `"focus.dim": 0.35`. It is now written out but holds the same value as the default the owner had.
- **Other stored state changed by the run:** these are not settings, but the owner may see them:
  - Recent projects now lists HANDTEST A, C and B first;
  - the saved open tabs hold HANDTEST A (Launch is "Show the Projects page", so it does not open by itself);
  - the last project is HANDTEST A;
  - the Shortcuts "File" group is saved as open;
  - the command palette's recent list holds "Peek at note";
  - each HANDTEST project has a goal baseline for today.

## FP44 steps
1. **VOID for layers** (FP10 withdrawn), as the card says. The listed screens were still looked at, at normal size:
   - Projects page (02), a project (05), Settings (07-16), Export (26), a long right-click menu (32), the three checkbox lists (13, 14, 16);
   - a row dragged from its name and from its empty part: see 3.10.
   - Nothing looked broken beyond the FAILs below.
2. **Note peek:**
   - In the editor, the peek showed at 100% (58) and 75% (59). At 150% there is no peek because the margin is too narrow, and nothing broke (60).
   - The Read view peek works (64), checked at one zoom level only, not three. (Done later that night at Read Size 14, 18 and 24; see "Native fixes session" at the end.)
   - Window about 1440 wide with the sidebar docked: the peek still showed, although the docs say 1470 is needed.
3. **Name:**
   - The menu bar reads "Writing Software", and so do About (03) and the window title.
   - Not checked: the Dock icon (left for the owner).
4. **0.4.0 files: skipped.** No 0.4.0 project, setup file or link was prepared, and the card says to skip it rather than use the owner's real library.
5. **Print:** File > Print made a PDF with no chooser in between. Arc, the Mac's default PDF app, came to the front; Preview did not open. Picture 67 shows only Arc's menu bar, so that the PDF was what Arc showed is inferred, not pictured. Nothing was printed.
6. **Long section:**
   - Cmd+Down moves the caret to the end of the document (55).
   - Cmd+End does not move the caret (56).
7. **Fast quit:**
   - Cmd+Q right after typing: on reopening, the word was kept and no "Recovered pending edits" notice appeared (48).
   - Typing in A, then B, then quitting: both edits were kept (49).
   - After relaunch the Projects page opened (47).
8. **Merged cells:** merging two cells and widening a column survived quit and reopen (50, 51, 52). The import half of line 123 (HANDTEST 3.1) was not done in this run (stopped for time); it was done in the second session that night (see "Native fixes session" at the end).
9. **"Not reproduced" lines:** line 31 (Print, step 5 / 3.4), line 82 (Cmd+End and Cmd+Down, step 6 / 3.5) and line 60 (sidebar picks, 3.6) were done. Lines 74 (citation after a block quote) and 75 (comments on identical passages), HANDTEST 3.12, were not tried in this run (stopped for time); they were tried in the second session that night (see "Native fixes session" at the end).
10. **Not done:** needs a separate yes from the owner.

## HANDTEST.md lines

| Line | Result | What was seen | Picture |
|---|---|---|---|
| 0 | left for owner | Projects, look, font and shortcuts were present at first launch. Only the owner can judge whether everything carried over from Personal Word | 01, 02 |
| old 9 | PASS | Launch has exactly two choices. Each was tried with a quit and reopen; set back to "Show the Projects page" | 23, 47 |
| old 10 | PASS (tabs, search, heading) | One popover with six tabs; search works. The row marks and "Reset all" were not checked | 07, 53 |
| old 14 | PASS | Flat line, square thumb. Arrows, Home and End move it once it has Tab focus (a click does not focus it in WebKit); no mark. Set back to 0.35 | 12 |
| old 17 | PASS | Caret and selection are in Appearance; the swatches show the colours in use (red, pink) | 10, 54 |
| old 20 | PASS (layout only) | Writing > This document > Type has separate on-screen and document typefaces. Whether each one changes only the editor or only the export was not checked | 15 |
| old 22 | PASS except one FAIL | The popover sits under Export and holds the listed controls. FAIL: Font size cannot be typed (FAIL 1) | 26, 27, 28 |
| old 27 | PASS | Bold given a new key; Format > Bold followed it at once and the key worked. Reset to ⌘B. Groups start folded | 19, 20, 21 |
| old 33 | not done | -- | -- |
| old 44 | PASS (stale text) | Caret and selection are in Appearance, as the line says. But "Tint the current line" is now in Appearance too, not Writing: the sheet's text is out of date | 10 |
| old 45 | left for owner | Needs file pickers and look files | -- |
| old 46 | PASS | "Moved to Recently deleted" with Undo; Undo brought the project back | 44 |
| old 47 | PASS | Notice stayed "Moved to Recently deleted", no backup error; the sentence was kept | 45 |
| old 48 | PASS (no picture) | Dialog shows title, date and words; Restore works and the count updates. No picture of the Recently deleted dialog was kept | -- |
| old 49 | PASS | Right-click reads "Move to Recently deleted" (43); "Delete now" is in the dialog (no picture of the dialog) | 43 |
| old 50 | partly done | "Delete now" removed HANDTEST D at once, with no question (FAIL 5). The Mac's Trash could not be listed (macOS privacy block), so the owner should look in Finder's Trash for `<id>.deleted` | -- |
| old 51 | PASS | Never, 7, 30 and 90 days; 30 chosen; not changed | 22 |
| old 52 | left for owner | Needs a test project older than the keep time | -- |
| old 63 | not done | -- | -- |
| old 64 | not done | -- | -- |
| old 65 | PASS (menu and icon only) | One Align dropdown; the icon follows the paragraph. The keys (arrows, Home, End, Tab, Escape) and the rows inside More were not tried | 30, 31 |
| old 85-87 | left for owner | Backups need an hour of waiting | -- |
| old 118 | differs from the sheet | Highlights were shown once and Return closes it. But the sheet expects a Close button with "Full change log" beside it, and focus starting on Close; the dialog has no Close button, only the X. Either the sheet is out of date (FP33 gave every dialog the X) or the button is missing: the owner decides. "Check for updates" was not tried | 01 |
| old 127 | PASS | "Sans (Arial in Word, Noto Sans in PDF)" is shown whole at about 1440 wide (900 and 1280 not tried) | 15 |
| 2.1 | PASS except the Dock | Logo and name are right; Dock icon not checked | 02, 03 |
| 2.2 | PASS | No "Personal Word" in the menus, About, window title or new-project dialog | 03, 04 |
| 2.3 | owner only | -- | -- |
| 2.4 | PASS | Delete, then Cmd+Z, brings the section back | 33, 34 |
| 2.5 | PASS | Replace all is undone alone; then the one letter is undone alone | 36, 37 |
| 2.6 | left for owner | Needs the file picker | -- |
| 2.7 | FAIL (no picture) | In the Mac app, Escape does not clear Projects-page picks after clicking rows or the header (FAIL 3) | -- |
| 2.8 | PASS | No Typing group; quotes and double hyphen still turn smart | 06 |
| 2.9 | left for owner | Needs look files | -- |
| 2.10 | left for owner | File pickers | -- |
| 2.11 | PASS (dots and click-to-toggle not tried) | The three lists line up. Footer drag works from the name and from the empty part. A drag from the name also leaves the row labels text-selected (blue) until the next click | 13, 14, 16 |
| 2.12 | left for owner | -- | -- |
| 2.13 | PASS | No bar in Settings, the palette or the lists; the writing page shows a bar | -- |
| 2.14 | left for owner | Needs a restart with Futura chosen | -- |
| 2.15 | PASS | Menus show whole. The Interface font list scrolls at its cap | 24, 25, 32 |
| 2.16 | left for owner | -- | -- |
| 2.17 | FAIL | The filter field is about 46 px tall, against the Search box's 30 px (FAIL 6). Headings fold and open | 17, 18 |
| 2.18 | PASS except one FAIL | Popover under the button; line spacing changes; Preview PDF opens a dialog. Font size typing fails (FAIL 1) | 26, 29 |
| 2.19 | left for owner | Ignored words with 60 letters not tried | -- |
| 2.20 | skipped | Adding a column changes the owner's library | -- |
| 2.21 | PASS | Version shown as pages, Back works, Restore is immediate, "Before restoring" snapshot appears | 39, 40, 41 |
| 2.22 | PASS (look note, no picture) | Columns line up; the "Words" heading is offset (see 2b.6). No picture of the dialog was kept | -- |
| 2.23 | left for owner | Floating mode | -- |
| 2.24 | PASS | All closed with previews; one opens at a time | 68, 69 |
| 2.25 | PASS (short list only) | Flat rows, "Dismiss once" at the right; a 40+ issue list was not tried | 70 |
| 2.26 | left for owner | Needs many sources | -- |
| 2.27 | PASS except one FAIL | The hover peek works in the editor and Read view. The palette route is broken: closing the palette scrolls the editor to the top (FAIL 4) | 57, 58, 61, 62, 63, 64 |
| 2.28 | not done | -- | -- |
| 2.29 | PASS | Writing ends with "This document" and its three headings | 15 |
| 2.30 | not checked | Order not read line by line | 01 |
| 2b.1, 2b.2, 2b.4, 2b.5, 2b.8-2b.11, 2b.13 | left for owner | Taste or VoiceOver (2b.4: could not do, needs ears) | -- |
| 2b.3 | noted | At about 1440 wide with the sidebar docked the peek still showed, although the docs say it needs 1470. A narrower window was not tried | 58 |
| 2b.6 | noted | The Words offset is visible | -- |
| 2b.7 | noted | The values look aligned at about 1440 | 26 |
| 2b.12 | noted | The Interface font list opened downward | 24 |
| 2b.14 | PASS | One heading, "Settings" | 07 |
| 3.1 | done later | Not in this run (stopped for time); done in the second session, with one step skipped: see "Native fixes session" | -- |
| 3.2 | PASS | See FP44 step 7 | 48, 49 |
| 3.3 | PASS | See step 8 | 50, 51, 52 |
| 3.4 | answer | No chooser; Preview did not open; Arc (the Mac's default PDF app) came to the front. That it showed the PDF is inferred: the picture shows only Arc's menu bar | 67 |
| 3.5 | answer | Cmd+Down goes to the end of the document; Cmd+End does not move the caret | 55, 56 |
| 3.6 | answer | Picks were made with Shift+Cmd-click (a plain Cmd-click opens the row in split view, as built). With the caret in the editor, Escape did NOT clear the picks. With the caret in "Find in project", Escape cleared them | 71, 72 |
| 3.7 | left for owner | File picker | -- |
| 3.8 | PASS | Three rounds; no error ever replaced the Undo notice | 46 |
| 3.9 | PASS | Cmd+Z right after Replace all undid it | 36 |
| 3.10 | PASS | Dragged from the name (moved, but the labels were left text-selected) and from the empty part (moved cleanly). The original order was put back | -- |
| 3.11 | PASS | "Before restoring" snapshot appears | 41 |
| 3.12 | done later | Not in this run (stopped for time); PASS in the second session: see "Native fixes session" | -- |

## FAILs (most serious first)
1. **Export popover, Font size cannot be typed.** `src/export/ExportMenu.tsx:197` clamps on every keystroke, so typing "1" gives 8 and "13" gives 36 (27, 28). Seen at the same time: changing the export font size also changed the editor and toolbar size.
2. **Find/Replace bar draws over the sidebar's project title** (35).
3. **2.7: Escape does not clear Projects-page picks in the Mac app.** The handler is on `<main>` (`src/components/ProjectLibrary.tsx:915`). Likely cause (inferred, not proven): WebKit does not move focus on a click, so the key never reaches `<main>`. The FP15 fix was proven in Chromium only.
4. **Closing the command palette scrolls the editor to the top** (62). "Peek at note" from the palette then shows a peek off screen.
5. **"Delete now" in Recently deleted acts at once, with no question.** The rows then slide up under the pointer, so a second click hits the next project. (This is a judgement: no line says it must ask. No picture was kept.)
6. **2.17: the Shortcuts filter field is tall**, about 46 px against 30 px (17, 18).

## Other things seen (not judged as failures)
- **Menus and windows:**
  - two "Copy Link" items in the File menu (66);
  - the About window opened partly off screen;
  - the Start menu covers its own button (42).
- **Editor:**
  - after File > New section, the caret is not in the editor, so typing goes nowhere (38);
  - the Writing tab once opened at an old scroll position (11);
  - the version compare flagged an unedited "Opening" passage.
- **Sidebar:**
  - right-click on a sidebar row selects the row name's text;
  - in 3.6, Escape from the editor leaves sidebar picks. That may be by design, but the sheet asks.
- **Look:**
  - in light mode, the chosen segment of a segmented control is bold black rather than accent;
  - the notes title in Read view is not italic.
- **Lists and controls:**
  - Recently deleted listed C, D, B (not newest first);
  - the Interface font list opens about 1 s late;
  - the Dimmed opacity slider gets no focus from a click in WebKit; Tab works.
- **Sheet:** old 44's text is out of date (the tint is in Appearance now).

## Left for the owner
- 0 and the Dock icon (2.1);
- file-picker lines: 2.6, 2.9, 2.10, 3.7, old 45;
- old 52;
- old 85-87 (an hour of waiting);
- old 33, old 63, old 64;
- 2.3, 2.12, 2.14, 2.16, 2.19, 2.20, 2.23, 2.26, 2.28, 2.30;
- the 2b look lines (2b.4 needs ears);
- old 118: Close button or X (sheet out of date?); "Check for updates";
- old 50: look in Finder's Trash for HANDTEST D's `<id>.deleted` folder;
- FP44 step 4 (skipped) and step 10 (needs a yes).

## Settings changed, and their restored values
| Setting | Owner's value | Changed to | Restored |
|---|---|---|---|
| General > Launch | Show the Projects page | Open tabs (then back) | yes |
| Shortcuts > Bold | ⌘B | another key | yes (reset) |
| Writing > Dimmed text opacity | 0.35 (default) | moved by keys | yes (0.35, now stored explicitly) |
| Appearance > Appearance | System | Light | yes |
| Writing > Footer items order | Page count first | moved 4th, then back | yes |

The stored settings were compared with the backup after quitting (see the top section).

## HANDTEST projects made
- **HANDTEST A, B and C:** still in the library. The owner can move them to Recently deleted; they are tests only.
- **HANDTEST D:** handed to the Mac's Trash by "Delete now".

## Native fixes session (2026-12-07, night)
The owner asked for the six FAILs to be fixed, plus the doubled "Default" look ("Do the session, fix all six"), then gave the go for a second screen session. The plan and its record are in `docs/agent-work/2026-12-07-native-fixes/PLAN.md`. Every result below is CLAIMED.

- **App:** the same path, rebuilt from the working tree (uncommitted fixes on top of 31d936b). The checks ran on the second build, and the Delete-now Escape repair was checked on the third (21:56).
- **Pictures:** `node_modules/.cache/personal-word-beta/fp/FP44b/NN-*.jpg` (git-ignored).
- **Backups first:** `fp/FP44b/appdata-backup-2150/` and `fp/FP44b/webkit-backup-2150/`. The settings file as it was at the end of the session, before three values were put back, is in `fp/FP44b/webkit-after-session/`.

### The seven fixes in the real app
| Fix | Result | Pictures |
|---|---|---|
| FAIL 1: export Font size can be typed | PASS. Typing "1" then "4" gives 14, with no jump to 8 or 36. "5" becomes 8 when you leave the field. The size was put back to 13 afterwards. | 12, 13, 14 |
| FAIL 2: floating sidebar stays below the Find bar | PASS with Find, and with Find and Replace open: the sidebar's project title starts below the bar. The pictures do not show whether Floating mode was on; that rests on the session notes | 10, 11 |
| FAIL 3: Escape clears Projects-page picks | PASS. Two rows picked, click on the page, Escape: the picks clear. | 01, 02 |
| FAIL 4: closing the command palette keeps the scroll | PASS. The editor stays at the end of the document. "Peek at note" from the palette shows the peek on screen. | 20, 21, 22, 23 |
| FAIL 5: "Delete now" asks first | PASS on the third build. A double-click on "Delete now" only asks (Cancel / Delete). Escape puts the row back and the dialog stays open (31); a second Escape closes the dialog (seen, no picture). The confirming "Delete" was not pressed in the real app (HANDTEST E is still in Recently deleted), so that it acts rests on the browser test. See the repair below. | 07, 08, 30, 31 |
| FAIL 6: the Shortcuts filter is one control tall | PASS. It is the same height as the Settings search box. | 03 |
| Two "Default" looks | PASS. The stray look read as "Default 2" and was deleted with the owner's yes ("I delete it"). The Look list now has one Default, and the look in use is Default. | 04, 05, 06 |

**Found and repaired during the session:** on the second build, Escape after a double-click on "Delete now" closed the whole Recently deleted dialog (09). The likely cause (inferred: where the focus was was not recorded) is that WebKit left the focus on the page body or on the dialog box rather than on the row's button, so the dialog's own Escape listener ran first. The fix is a capture-phase Escape listener on the window while a row is asking (`src/library/Trash.tsx`). A browser test blurs the focus first and then presses Escape. That test was shown to fail with the fix taken out and to pass with it back in. After the app was rebuilt, it was checked in the real app (30, 31).

### The three checks FP44 left undone
- **3.1, the import half: PASS for the text, with one step skipped and the image not shown.**
  - Inputs: HANDTEST A, an export of it (`HT-run/HANDTEST A.json`) and a picture (`HT-run/ht-image.jpg`), both in `node_modules/.cache/personal-word-beta/HT-run/`.
  - Skipped: the sheet's first step, "Duplicate a test project". No duplicate was made; the export was imported while the original HANDTEST A still existed.
  - Text: in tabs and in split view, the imported copy ("HANDTEST A (recovered)") kept its own edits, REC1 and REC2. The original kept its own edit, ORIG1, and was not changed by the import (15-19).
  - The late image: its file landed (a 24,406-byte jpg in the copy's attachments, same size as `ht-image.jpg`). But in the editor (17, 19) and in Read view (32) it draws as an empty frame with the image's proportions, with no picture inside. See "Other things seen".
- **3.12 line 74, a citation after a block quote: PASS.** A one-line block quote was made, with the caret at its end, and then Research > Enter manually > Cite here. The note mark went inside the quote, right after the last word, with no extra paragraph, and the note appeared below (27).
- **3.12 line 75, a comment on identical passages: PASS.** The line "TWIN PHRASE and then TWIN PHRASE again." was typed, the second "TWIN PHRASE" was selected, and a comment was added. Comments lists it with the text "TWIN PHRASE" (28). "Go to passage" selects the second phrase, not the first (29). No picture shows the comment's own mark in the text.
- **The Read-view note peek at more sizes: PASS at Read Size 14, 18 and 24** (24, 25, 26). The peek shows when the pointer is on the note number (24-26). At size 24 it went away when the pointer left (seen, no picture). Read view has no zoom (View > Zoom In and Zoom Out are greyed out there), so the Read Size setting was used in place of zoom levels. The editor's zoom levels were checked in FP44 (58-60). The Read Size was put back to 18.

### Other things seen (not judged as failures)
- While a row asks "Send … to the Mac's Trash?", the question wraps onto two lines. That row gets taller, so the rows below move down by about one line. Nothing acts without the second press, so this is a look question.
- After clicking the Replace toggle in the Find bar, Escape does not close the bar. The cause is probably the same WebKit focus behaviour as above (inferred). It was there before this round, and it is not fixed.
- The export Font size is also the editor's text size (one setting). This is not changed and is left for the owner.
- **Possible defect, not judged: an image added late shows as an empty frame** (3.1; 17, 19, and Read view 32). The file is stored, and the frame has the image's shape, but no picture is drawn. A possible cause (inferred from the code, not tested): `src/editor/media.ts` keeps one shared image loader, which every editor pane sets on open and clears to nothing on close (`src/Writer.tsx:416-431`, `src/App.tsx:499-520`). So after tabs or split panes close, a pane that is still open may have no loader. This needs a look by the owner and a fix decision.
- At about 1440 px wide with the sidebar docked, the editor's note peek still showed, although the docs say it needs 1470 (2b.3; 58).
- The code reviewer noted two small points about the Delete-now repair: while a row is asking, its Escape listener runs before any other overlay (for example Settings opened over the list), and quick repeat clicks on Delete are ignored until the user pauses. No spec presses Enter or Space on Delete; that the keyboard confirm works is inferred from how browsers report keyboard clicks.
- The Notes list (in the editor and in Read view) shows a book title upright, while the peek and the Bibliography show it in italics (25, 27). This is inferred from pictures only; Chicago notes italicise book titles. Not checked further.

### Data and settings after quitting
- **Projects:** compared with `appdata-backup-2150`. The owner's projects and `library.json` are unchanged.
  - The changes are in HANDTEST A, the new HANDTEST A (recovered), and HANDTEST E (in Recently deleted).
  - The backup copy of "Codex native checks 2026-11-11" holds two SQLite side files: an empty WAL and its index. They were in the live folder when the backup was taken (21:50) and were gone after the session (the folder's time stamp is 22:01). The cause is unknown; probably SQLite tidying up on close (inferred). Its data files are byte-identical to the backup.
- **Settings:** `folio.workspace.settings` is identical to the backup. Opening test projects had changed three navigation values: the open tabs (Hello Angela, Muchacho Watch Himself, Word Software), the recent-projects list and the last project. With the app closed, they were copied back byte for byte from the backup.
- **What still differs from the backup:**
  - the look list, without the stray "Default 2" (owner-approved);
  - two daily-goal starting counts, for HANDTEST A (recovered) and HANDTEST E.

### HANDTEST projects made in this session
- **HANDTEST A (recovered):** in the library. It holds the quote line, the twin-phrase line, one comment, and a new source, "Quoter -- Quote Test Book".
- **HANDTEST E:** in Recently deleted. It was never handed to the Mac's Trash.
